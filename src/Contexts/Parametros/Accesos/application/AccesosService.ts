import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Conflicto, NoEncontrado, Prohibido, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db, Tx } from "../../../Shared/infrastructure/persistence/db";
import {
  permisos,
  roles,
  rolPermisos,
  tokensRefresco,
  usuarioRoles,
  usuarios,
} from "../../Shared/infrastructure/schema";
import { hashClave } from "../domain/Clave";
import {
  CATALOGO_PERMISOS,
  FORMATO_CODIGO_PERMISO,
  PERMISOS_PROTEGIDOS,
  tieneConflictoDeFunciones,
} from "../domain/Permisos";
import { ahoraS } from "../domain/Tokens";

export type DatosPermiso = { modulo: string; accion: string; descripcion: string };
export type DatosUsuario = { nombre: string; cedula: string; correo: string; cargo: string };
export type DatosRol = { codigo?: string; nombre: string; descripcion: string; permisos: string[] };

export class AccesosService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  /**
   * Agrega los permisos del sistema que falten en una base ya sembrada (los que trae una versión
   * nueva) y marca como del sistema los que el código exige. No toca los creados en la consola.
   */
  async sincronizarCatalogo() {
    const existentes = await this.db.select({ codigo: permisos.codigo, sistema: permisos.sistema }).from(permisos);
    if (!existentes.length) return { agregados: [] as string[] };
    const [{ ultimo } = { ultimo: 0 }] = await this.db.select({ ultimo: max(permisos.orden) }).from(permisos);
    let orden = ultimo ?? 0;
    const agregados: string[] = [];
    for (const [codigo, modulo, accion, descripcion] of CATALOGO_PERMISOS) {
      const fila = existentes.find((p) => p.codigo === codigo);
      if (!fila) {
        await this.db.insert(permisos).values({ codigo, modulo, accion, descripcion, orden: ++orden, sistema: true });
        agregados.push(codigo);
      } else if (!fila.sistema) {
        await this.db.update(permisos).set({ sistema: true }).where(eq(permisos.codigo, codigo));
      }
    }
    return { agregados };
  }

  async crearPermiso(actor: Actor, codigo: string, datos: DatosPermiso) {
    const limpio = codigo.trim().toLowerCase();
    if (!FORMATO_CODIGO_PERMISO.test(limpio)) {
      throw new ReglaIncumplida(
        "El código va en minúsculas con módulo y acción separados por punto, por ejemplo flota.exportar",
        "CODIGO_INVALIDO",
      );
    }
    const [repetido] = await this.db
      .select({ codigo: permisos.codigo })
      .from(permisos)
      .where(eq(permisos.codigo, limpio));
    if (repetido) throw new Conflicto(`Ya existe el permiso ${limpio}`, "PERMISO_DUPLICADO");
    const [{ ultimo } = { ultimo: 0 }] = await this.db.select({ ultimo: max(permisos.orden) }).from(permisos);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .insert(permisos)
        .values({
          codigo: limpio,
          ...datos,
          orden: (ultimo ?? 0) + 1,
          sistema: false,
          actualizadoPor: actor.usuarioId,
          actualizadoEn: ahora(),
        })
        .returning();
      await this.auditoria.registrar(tx, actor, "permiso.crear", "permiso", limpio, null, { codigo: limpio, ...datos });
      return fila;
    });
  }

  /** El código no cambia: los roles y el código del sistema lo usan como llave. */
  async editarPermiso(actor: Actor, codigo: string, datos: DatosPermiso) {
    const anterior = await this.permiso(codigo);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(permisos)
        .set({ ...datos, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(permisos.codigo, codigo))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        "permiso.editar",
        "permiso",
        codigo,
        { modulo: anterior.modulo, accion: anterior.accion, descripcion: anterior.descripcion },
        datos,
      );
      return fila;
    });
  }

  /**
   * Un permiso desactivado deja de contar en los roles que lo tienen: nadie puede hacer esa
   * acción hasta reactivarlo. Los permisos de seguridad no se desactivan.
   */
  async cambiarEstadoPermiso(actor: Actor, codigo: string, activo: boolean, motivo: string) {
    const anterior = await this.permiso(codigo);
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    if (!activo && PERMISOS_PROTEGIDOS.includes(codigo)) {
      throw new ReglaIncumplida(
        `El permiso ${codigo} no se desactiva: sin él nadie podría administrar usuarios y roles`,
        "PERMISO_PROTEGIDO",
      );
    }
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(permisos)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(permisos.codigo, codigo))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "permiso.activar" : "permiso.desactivar",
        "permiso",
        codigo,
        { activo: anterior.activo },
        { activo, motivo },
      );
      return fila;
    });
  }

  async catalogo() {
    const lista = await this.db.select().from(permisos).orderBy(asc(permisos.orden));
    const asignados = await this.db
      .select({ permiso: rolPermisos.permiso, rol: roles.nombre })
      .from(rolPermisos)
      .innerJoin(roles, eq(roles.id, rolPermisos.rolId));
    return lista.map((p) => ({ ...p, roles: asignados.filter((a) => a.permiso === p.codigo).map((a) => a.rol) }));
  }

  async listarRoles() {
    const lista = await this.db.select().from(roles).orderBy(asc(roles.id));
    const rp = await this.db.select().from(rolPermisos);
    const ur = await this.db
      .select({ rolId: usuarioRoles.rolId, usuarioId: usuarioRoles.usuarioId, nombre: usuarios.nombre })
      .from(usuarioRoles)
      .innerJoin(usuarios, eq(usuarios.id, usuarioRoles.usuarioId));
    return lista.map((r) => ({
      ...r,
      permisos: rp.filter((x) => x.rolId === r.id).map((x) => x.permiso),
      usuarios: ur.filter((x) => x.rolId === r.id).map((x) => ({ id: x.usuarioId, nombre: x.nombre })),
    }));
  }

  async crearRol(actor: Actor, datos: DatosRol) {
    const codigo = (datos.codigo ?? datos.nombre)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_");
    const existe = await this.db.select({ id: roles.id }).from(roles).where(eq(roles.codigo, codigo));
    if (existe.length) throw new Conflicto(`Ya existe el rol ${codigo}`);
    await this.validarPermisos(datos.permisos, []);
    return this.db.transaction(async (tx) => {
      const [rol] = await tx
        .insert(roles)
        .values({
          codigo,
          nombre: datos.nombre,
          descripcion: datos.descripcion,
          actualizadoPor: actor.usuarioId,
          actualizadoEn: ahora(),
        })
        .returning();
      if (!rol) throw new Error("No se creó el rol");
      if (datos.permisos.length) {
        await tx.insert(rolPermisos).values(datos.permisos.map((p) => ({ rolId: rol.id, permiso: p })));
      }
      await this.auditoria.registrar(tx, actor, "rol.crear", "rol", rol.id, null, { ...rol, permisos: datos.permisos });
      return rol;
    });
  }

  async editarRol(actor: Actor, id: number, datos: DatosRol) {
    const [rol] = await this.db.select().from(roles).where(eq(roles.id, id));
    if (!rol) throw new NoEncontrado("Rol", id);
    const anteriores = (await this.db.select().from(rolPermisos).where(eq(rolPermisos.rolId, id))).map(
      (x) => x.permiso,
    );
    await this.validarPermisos(datos.permisos, anteriores);
    await this.db.transaction(async (tx) => {
      await tx
        .update(roles)
        .set({
          nombre: datos.nombre,
          descripcion: datos.descripcion,
          actualizadoPor: actor.usuarioId,
          actualizadoEn: ahora(),
        })
        .where(eq(roles.id, id));
      await tx.delete(rolPermisos).where(eq(rolPermisos.rolId, id));
      if (datos.permisos.length) {
        await tx.insert(rolPermisos).values(datos.permisos.map((p) => ({ rolId: id, permiso: p })));
      }
      await this.asegurarAdministrador(tx);
      await this.auditoria.registrar(
        tx,
        actor,
        "rol.editar",
        "rol",
        id,
        { nombre: rol.nombre, descripcion: rol.descripcion, permisos: anteriores },
        { nombre: datos.nombre, descripcion: datos.descripcion, permisos: datos.permisos },
      );
    });
    return (await this.listarRoles()).find((r) => r.id === id);
  }

  /** Usuarios con sus roles y permisos efectivos (suma de sus roles, con el rol de origen). */
  async listarUsuarios() {
    const filas = await this.db.select().from(usuarios).orderBy(asc(usuarios.nombre));
    // El hash de la contraseña no sale nunca de aquí; solo si el usuario ya tiene una.
    const lista = filas.map(({ claveHash, ...u }) => ({ ...u, tieneClave: claveHash != null }));
    const rolesList = await this.listarRoles();
    const ur = await this.db.select().from(usuarioRoles);
    // Un permiso desactivado no cuenta aunque el rol lo tenga marcado.
    const catalogo = await this.db
      .select()
      .from(permisos)
      .where(eq(permisos.activo, true))
      .orderBy(asc(permisos.orden));
    return lista.map((u) => {
      const susRoles = rolesList.filter((r) => ur.some((x) => x.usuarioId === u.id && x.rolId === r.id));
      const efectivos = catalogo
        .filter((p) => susRoles.some((r) => r.permisos.includes(p.codigo)))
        .map((p) => ({
          codigo: p.codigo,
          modulo: p.modulo,
          accion: p.accion,
          origen: susRoles.filter((r) => r.permisos.includes(p.codigo)).map((r) => r.nombre),
        }));
      return {
        ...u,
        roles: susRoles.map((r) => ({ id: r.id, codigo: r.codigo, nombre: r.nombre })),
        permisosEfectivos: efectivos,
        conflictoFunciones: tieneConflictoDeFunciones(efectivos.map((e) => e.codigo)),
      };
    });
  }

  /** Lo que el BFF necesita en cada llamada: el usuario activo y los permisos del rol con que entró. */
  async contexto(usuarioId: number, rolCodigo: string) {
    const [usuario] = await this.db.select().from(usuarios).where(eq(usuarios.id, usuarioId));
    if (!usuario) throw new NoEncontrado("Usuario", usuarioId);
    if (!usuario.activo) throw new Prohibido("El usuario está desactivado", "USUARIO_INACTIVO");
    const [rol] = await this.db
      .select({ id: roles.id, codigo: roles.codigo, nombre: roles.nombre })
      .from(usuarioRoles)
      .innerJoin(roles, eq(roles.id, usuarioRoles.rolId))
      .where(eq(usuarioRoles.usuarioId, usuarioId))
      .then((filas) => filas.filter((r) => r.codigo === rolCodigo));
    if (!rol) throw new Prohibido(`El usuario no tiene el rol ${rolCodigo}`, "ROL_NO_ASIGNADO");
    const lista = await this.db
      .select({ permiso: rolPermisos.permiso })
      .from(rolPermisos)
      .innerJoin(permisos, eq(permisos.codigo, rolPermisos.permiso))
      .where(and(eq(rolPermisos.rolId, rol.id), eq(permisos.activo, true)));
    return {
      usuario: { id: usuario.id, nombre: usuario.nombre, cargo: usuario.cargo, correo: usuario.correo },
      rol,
      permisos: lista.map((p) => p.permiso),
    };
  }

  async registrarIngreso(usuarioId: number, rolCodigo: string) {
    const ctx = await this.contexto(usuarioId, rolCodigo);
    await this.db.update(usuarios).set({ ultimoAcceso: ahora() }).where(eq(usuarios.id, usuarioId));
    return ctx;
  }

  async crearUsuario(actor: Actor, datos: DatosUsuario, rolIds: number[], clave: string) {
    await this.validarCorreoLibre(datos.correo);
    await this.validarRoles(rolIds);
    const claveHash = await hashClave(clave);
    const id = await this.db.transaction(async (tx) => {
      const [u] = await tx
        .insert(usuarios)
        .values({ ...datos, claveHash, creadoEn: ahora(), actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .returning();
      if (!u) throw new Error("No se creó el usuario");
      if (rolIds.length) await tx.insert(usuarioRoles).values(rolIds.map((rolId) => ({ usuarioId: u.id, rolId })));
      await this.auditoria.registrar(tx, actor, "usuario.crear", "usuario", u.id, null, { ...datos, roles: rolIds });
      return u.id;
    });
    return this.usuario(id);
  }

  async editarUsuario(actor: Actor, id: number, datos: DatosUsuario) {
    const anterior = await this.buscar(id);
    if (datos.correo !== anterior.correo) await this.validarCorreoLibre(datos.correo);
    await this.db.transaction(async (tx) => {
      await tx
        .update(usuarios)
        .set({ ...datos, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(usuarios.id, id));
      await this.auditoria.registrar(
        tx,
        actor,
        "usuario.editar",
        "usuario",
        id,
        { nombre: anterior.nombre, cedula: anterior.cedula, correo: anterior.correo, cargo: anterior.cargo },
        datos,
      );
    });
    return this.usuario(id);
  }

  /** Un administrador fija una contraseña nueva; las sesiones abiertas del usuario se cierran. */
  async restablecerClave(actor: Actor, id: number, clave: string) {
    await this.buscar(id);
    const claveHash = await hashClave(clave);
    await this.db.transaction(async (tx) => {
      await tx
        .update(usuarios)
        .set({ claveHash, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(usuarios.id, id));
      await this.cerrarSesiones(tx, id);
      await this.auditoria.registrar(tx, actor, "usuario.clave", "usuario", id, null, { clave: "restablecida" });
    });
    return this.usuario(id);
  }

  /** Fija la contraseña sin pasar por la API: para el primer administrador o una base migrada. */
  async fijarClave(correo: string, clave: string) {
    const [u] = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.correo, correo.trim().toLowerCase()));
    if (!u) throw new NoEncontrado("Usuario", correo);
    await this.db
      .update(usuarios)
      .set({ claveHash: await hashClave(clave) })
      .where(eq(usuarios.id, u.id));
    await this.cerrarSesiones(this.db, u.id);
  }

  private async cerrarSesiones(db: Db | Tx, usuarioId: number) {
    await db
      .update(tokensRefresco)
      .set({ revocadoEn: ahoraS() })
      .where(and(eq(tokensRefresco.usuarioId, usuarioId), isNull(tokensRefresco.revocadoEn)));
  }

  async cambiarEstadoUsuario(actor: Actor, id: number, activo: boolean, motivo: string) {
    const anterior = await this.buscar(id);
    if (!activo && id === actor.usuarioId) throw new ReglaIncumplida("No puede desactivar su propio usuario");
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    await this.db.transaction(async (tx) => {
      await tx
        .update(usuarios)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(usuarios.id, id));
      if (!activo) await this.cerrarSesiones(tx, id);
      await this.asegurarAdministrador(tx);
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "usuario.activar" : "usuario.desactivar",
        "usuario",
        id,
        { activo: anterior.activo },
        { activo, motivo },
      );
    });
    return this.usuario(id);
  }

  async asignarRoles(actor: Actor, id: number, rolIds: number[]) {
    await this.buscar(id);
    await this.validarRoles(rolIds);
    const anteriores = (await this.db.select().from(usuarioRoles).where(eq(usuarioRoles.usuarioId, id))).map(
      (r) => r.rolId,
    );
    await this.db.transaction(async (tx) => {
      await tx.delete(usuarioRoles).where(eq(usuarioRoles.usuarioId, id));
      if (rolIds.length) await tx.insert(usuarioRoles).values(rolIds.map((rolId) => ({ usuarioId: id, rolId })));
      await this.asegurarAdministrador(tx);
      await this.auditoria.registrar(
        tx,
        actor,
        "usuario.roles",
        "usuario",
        id,
        { roles: anteriores },
        { roles: rolIds },
      );
    });
    return this.usuario(id);
  }

  /** Nombre y cargo, para firmas como el «Elaborado por» de la cotización. */
  async resumenUsuarios(ids: number[]): Promise<Map<number, { nombre: string; cargo: string }>> {
    const unicos = [...new Set(ids.filter((x) => Number.isInteger(x)))];
    if (!unicos.length) return new Map();
    const filas = await this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre, cargo: usuarios.cargo })
      .from(usuarios)
      .where(inArray(usuarios.id, unicos));
    return new Map(filas.map((f) => [f.id, { nombre: f.nombre, cargo: f.cargo }]));
  }

  async nombres(ids: number[]): Promise<Map<number, string>> {
    const unicos = [...new Set(ids.filter((x) => Number.isInteger(x)))];
    if (!unicos.length) return new Map();
    const filas = await this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre })
      .from(usuarios)
      .where(inArray(usuarios.id, unicos));
    return new Map(filas.map((f) => [f.id, f.nombre]));
  }

  /** Siempre debe quedar un usuario activo que administre usuarios; si no, nadie podría corregirlo. */
  private async asegurarAdministrador(tx: Tx) {
    const [fila] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .innerJoin(usuarioRoles, eq(usuarioRoles.usuarioId, usuarios.id))
      .innerJoin(rolPermisos, eq(rolPermisos.rolId, usuarioRoles.rolId))
      .where(and(eq(usuarios.activo, true), eq(rolPermisos.permiso, "seguridad.usuarios")))
      .limit(1);
    if (!fila) {
      throw new ReglaIncumplida(
        "Debe quedar al menos un usuario activo con el permiso seguridad.usuarios",
        "SIN_ADMINISTRADOR",
      );
    }
  }

  private async usuario(id: number) {
    const u = (await this.listarUsuarios()).find((x) => x.id === id);
    if (!u) throw new NoEncontrado("Usuario", id);
    return u;
  }

  private async buscar(id: number) {
    const [u] = await this.db.select().from(usuarios).where(eq(usuarios.id, id));
    if (!u) throw new NoEncontrado("Usuario", id);
    return u;
  }

  private async validarCorreoLibre(correo: string) {
    const existe = await this.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.correo, correo));
    if (existe.length) throw new Conflicto(`Ya existe un usuario con el correo ${correo}`, "CORREO_DUPLICADO");
  }

  private async validarRoles(rolIds: number[]) {
    if (!rolIds.length) return;
    const existentes = await this.db.select({ id: roles.id }).from(roles).where(inArray(roles.id, rolIds));
    if (existentes.length !== new Set(rolIds).size) throw new ReglaIncumplida("Hay roles que no existen");
  }

  /** Un rol conserva un permiso que luego se desactivó; agregarlo de nuevo, no. */
  private async validarPermisos(codigos: string[], anteriores: string[]) {
    if (!codigos.length) return;
    const existentes = await this.db
      .select({ codigo: permisos.codigo, activo: permisos.activo })
      .from(permisos)
      .where(inArray(permisos.codigo, codigos));
    if (existentes.length !== new Set(codigos).size)
      throw new ReglaIncumplida("Hay permisos que no existen en el catálogo");
    const inactivos = existentes.filter((p) => !p.activo && !anteriores.includes(p.codigo)).map((p) => p.codigo);
    if (inactivos.length) {
      throw new ReglaIncumplida(`Permisos desactivados: ${inactivos.join(", ")}`, "PERMISO_INACTIVO");
    }
  }

  private async permiso(codigo: string) {
    const [fila] = await this.db.select().from(permisos).where(eq(permisos.codigo, codigo));
    if (!fila) throw new NoEncontrado("Permiso", codigo);
    return fila;
  }
}
