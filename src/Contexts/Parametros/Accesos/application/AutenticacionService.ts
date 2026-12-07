import { and, eq, isNull, lt } from "drizzle-orm";
import type { Actor } from "../../../Shared/domain/Actor";
import {
  DemasiadosIntentos,
  DomainError,
  NoAutenticado,
  Prohibido,
  ReglaIncumplida,
} from "../../../Shared/domain/errors";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { roles, tokensRefresco, usuarioRoles, usuarios } from "../../Shared/infrastructure/schema";
import { hashFalso, verificarClave } from "../domain/Clave";
import {
  ahoraS,
  firmarAcceso,
  leerAcceso,
  sha256,
  tokenAleatorio,
  VIDA_ACCESO_S,
  VIDA_REFRESCO_S,
} from "../domain/Tokens";
import type { AccesosService } from "./AccesosService";
import { LimiteDeIntentos } from "./LimiteDeIntentos";

/** Respuesta del endpoint de tokens de OAuth 2.0 (RFC 6749, sección 5.1). */
export type RespuestaToken = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

const REFRESCO_INVALIDO = () =>
  new NoAutenticado("La sesión venció o ya no es válida; inicie sesión de nuevo", "REFRESCO_INVALIDO");

/**
 * Servidor de autorización de OAuth 2.0 del módulo: concede tokens con los grants `password`
 * (correo y contraseña) y `refresh_token`, y los revoca. El acceso es un JWT de 15 minutos; el
 * refresco, un token opaco que rota en cada uso.
 */
export class AutenticacionService {
  private readonly limite: LimiteDeIntentos;
  private readonly secreto: string;

  constructor(
    private readonly db: Db,
    private readonly accesos: AccesosService,
    opciones: { secreto: string; limite?: LimiteDeIntentos },
  ) {
    this.secreto = opciones.secreto;
    this.limite = opciones.limite ?? new LimiteDeIntentos();
  }

  /** Quién es el dueño del token de acceso, o null si no sirve. */
  leerAcceso(token: string): Promise<Actor | null> {
    return leerAcceso(this.secreto, token);
  }

  /** Emite un token de acceso firmado; lo usan las pruebas y las herramientas internas. */
  firmarAcceso(actor: { usuarioId: number; rol: string }, ttlS?: number) {
    return firmarAcceso(this.secreto, actor, ttlS);
  }

  /** grant_type=password. Un usuario con varios roles elige uno con `rol`. */
  async iniciarSesion(correo: string, clave: string, rol?: string): Promise<RespuestaToken> {
    const llave = correo.trim().toLowerCase();
    const espera = this.limite.espera(llave);
    if (espera > 0) {
      throw new DemasiadosIntentos(
        `Demasiados intentos fallidos. Intente de nuevo en ${Math.ceil(espera / 60)} min`,
        "DEMASIADOS_INTENTOS",
        { reintentarEnS: espera },
      );
    }
    const [u] = await this.db.select().from(usuarios).where(eq(usuarios.correo, llave));
    // Siempre se verifica un hash, aunque el correo no exista, para no revelar cuáles existen.
    const correcta = await verificarClave(clave, u?.claveHash ?? (await hashFalso()));
    if (!u?.claveHash || !correcta) {
      this.limite.fallo(llave);
      throw new NoAutenticado("Correo o contraseña incorrectos", "CREDENCIALES_INVALIDAS");
    }
    this.limite.acierto(llave);
    if (!u.activo) throw new Prohibido("El usuario está desactivado", "USUARIO_INACTIVO");

    const suyos = await this.db
      .select({ codigo: roles.codigo, nombre: roles.nombre })
      .from(usuarioRoles)
      .innerJoin(roles, eq(roles.id, usuarioRoles.rolId))
      .where(eq(usuarioRoles.usuarioId, u.id))
      .orderBy(roles.id);
    if (!suyos.length) throw new Prohibido("El usuario no tiene roles asignados", "SIN_ROLES");
    let elegido = rol;
    if (elegido) {
      if (!suyos.some((r) => r.codigo === elegido)) {
        throw new Prohibido(`El usuario no tiene el rol ${elegido}`, "ROL_NO_ASIGNADO");
      }
    } else if (suyos.length === 1) {
      elegido = suyos[0]?.codigo;
    } else {
      throw new ReglaIncumplida("Elija el rol con el que entra", "ROL_REQUERIDO", { roles: suyos });
    }
    if (!elegido) throw new Prohibido("El usuario no tiene roles asignados", "SIN_ROLES");

    await this.accesos.registrarIngreso(u.id, elegido);
    await this.limpiar();
    return this.emitir(u.id, elegido, crypto.randomUUID());
  }

  /** grant_type=refresh_token: consume el token y entrega un par nuevo de la misma familia. */
  async renovar(refresco: string): Promise<RespuestaToken> {
    const [f] = await this.db
      .select()
      .from(tokensRefresco)
      .where(eq(tokensRefresco.hash, sha256(refresco)));
    if (!f || f.revocadoEn) throw REFRESCO_INVALIDO();
    // Un token ya usado que vuelve a aparecer: alguien más lo tiene. Se cierra toda la familia.
    if (f.usadoEn) {
      await this.revocarFamilia(f.familia);
      throw REFRESCO_INVALIDO();
    }
    if (f.expiraEn <= ahoraS()) throw REFRESCO_INVALIDO();
    const consumido = await this.db
      .update(tokensRefresco)
      .set({ usadoEn: ahoraS() })
      .where(and(eq(tokensRefresco.id, f.id), isNull(tokensRefresco.usadoEn)))
      .returning({ id: tokensRefresco.id });
    if (!consumido.length) {
      await this.revocarFamilia(f.familia);
      throw REFRESCO_INVALIDO();
    }
    try {
      await this.accesos.contexto(f.usuarioId, f.rol);
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      await this.revocarFamilia(f.familia);
      throw REFRESCO_INVALIDO();
    }
    return this.emitir(f.usuarioId, f.rol, f.familia);
  }

  /** RFC 7009: cerrar sesión. Revoca la familia del token; si no existe, no dice nada. */
  async revocar(refresco: string) {
    const [f] = await this.db
      .select({ familia: tokensRefresco.familia })
      .from(tokensRefresco)
      .where(eq(tokensRefresco.hash, sha256(refresco)));
    if (f) await this.revocarFamilia(f.familia);
  }

  private async emitir(usuarioId: number, rol: string, familia: string): Promise<RespuestaToken> {
    const refresco = tokenAleatorio();
    const t = ahoraS();
    await this.db.insert(tokensRefresco).values({
      hash: sha256(refresco),
      familia,
      usuarioId,
      rol,
      creadoEn: t,
      expiraEn: t + VIDA_REFRESCO_S,
    });
    return {
      access_token: await firmarAcceso(this.secreto, { usuarioId, rol }),
      token_type: "Bearer",
      expires_in: VIDA_ACCESO_S,
      refresh_token: refresco,
      scope: `rol:${rol}`,
    };
  }

  private async revocarFamilia(familia: string) {
    await this.db
      .update(tokensRefresco)
      .set({ revocadoEn: ahoraS() })
      .where(and(eq(tokensRefresco.familia, familia), isNull(tokensRefresco.revocadoEn)));
  }

  /** Tokens vencidos desde hace más de un día. */
  private async limpiar() {
    await this.db.delete(tokensRefresco).where(lt(tokensRefresco.expiraEn, ahoraS() - 86_400));
  }
}
