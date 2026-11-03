import { asc, eq, sql } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { dec } from "../../../Shared/domain/Dinero";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { ajustes, condicionesPago } from "../../Shared/infrastructure/schema";

/**
 * Condición de pago del catálogo: el plazo que se ofrece al cliente (contado, crédito a 30
 * días…), el recargo financiero que suma a la cotización y el código del SRI para facturar.
 */
export type DatosCondicionPago = {
  nombre: string;
  dias: number;
  recargoPorcentaje: string | null;
  codigoSri: string | null;
};

/** Vigencia de las ofertas: la sugerida y la máxima, en días calendario. */
export type AjustesOferta = { vigenciaPorDefecto: number; vigenciaMaxima: number };

const CLAVE_DEFECTO = "oferta.vigencia_por_defecto";
const CLAVE_MAXIMA = "oferta.vigencia_maxima";

/** Condiciones comerciales que fija Gerencia: formas de pago y vigencia de las ofertas. */
export class ComercialService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  condicionesPago(soloActivas = false) {
    return this.db
      .select()
      .from(condicionesPago)
      .where(soloActivas ? eq(condicionesPago.activo, true) : undefined)
      .orderBy(asc(condicionesPago.dias), asc(condicionesPago.id));
  }

  async condicionPago(id: number) {
    const [fila] = await this.db.select().from(condicionesPago).where(eq(condicionesPago.id, id));
    if (!fila) throw new NoEncontrado("Condición de pago", id);
    return fila;
  }

  async crearCondicionPago(actor: Actor, datos: DatosCondicionPago) {
    const valores = this.normalizar(datos);
    await this.asegurarUnica(valores.nombre, null);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .insert(condicionesPago)
        .values({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .returning();
      if (!fila) throw new Error("No se creó la condición de pago");
      await this.auditoria.registrar(tx, actor, "condicion_pago.crear", "condicion_pago", fila.id, null, valores);
      return fila;
    });
  }

  async editarCondicionPago(actor: Actor, id: number, datos: DatosCondicionPago) {
    const anterior = await this.condicionPago(id);
    const valores = this.normalizar(datos);
    await this.asegurarUnica(valores.nombre, id);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(condicionesPago)
        .set({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(condicionesPago.id, id))
        .returning();
      await this.auditoria.registrar(tx, actor, "condicion_pago.editar", "condicion_pago", id, anterior, valores);
      return fila;
    });
  }

  /** Una condición inactiva deja de ofrecerse; las cotizaciones que ya la usan la conservan. */
  async cambiarEstadoCondicionPago(actor: Actor, id: number, activo: boolean, motivo: string) {
    const anterior = await this.condicionPago(id);
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(condicionesPago)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(condicionesPago.id, id))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "condicion_pago.activar" : "condicion_pago.desactivar",
        "condicion_pago",
        id,
        { activo: anterior.activo },
        { activo, motivo },
      );
      return fila;
    });
  }

  async ajustesOferta(): Promise<AjustesOferta> {
    const filas = await this.db.select().from(ajustes);
    const valor = (clave: string, porDefecto: number) =>
      Number(filas.find((f) => f.clave === clave)?.valor ?? porDefecto);
    return { vigenciaPorDefecto: valor(CLAVE_DEFECTO, 15), vigenciaMaxima: valor(CLAVE_MAXIMA, 30) };
  }

  async guardarAjustesOferta(actor: Actor, datos: AjustesOferta) {
    if (datos.vigenciaPorDefecto < 1 || datos.vigenciaMaxima < 1) {
      throw new ReglaIncumplida("La vigencia es de al menos un día", "VIGENCIA_INVALIDA");
    }
    if (datos.vigenciaPorDefecto > datos.vigenciaMaxima) {
      throw new ReglaIncumplida("La vigencia sugerida no puede superar la máxima", "VIGENCIA_INVALIDA");
    }
    const anterior = await this.ajustesOferta();
    await this.db.transaction(async (tx) => {
      for (const [clave, valor] of [
        [CLAVE_DEFECTO, datos.vigenciaPorDefecto],
        [CLAVE_MAXIMA, datos.vigenciaMaxima],
      ] as const) {
        await tx
          .insert(ajustes)
          .values({ clave, valor: String(valor), actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
          .onConflictDoUpdate({
            target: ajustes.clave,
            set: { valor: String(valor), actualizadoPor: actor.usuarioId, actualizadoEn: ahora() },
          });
      }
      await this.auditoria.registrar(tx, actor, "oferta.vigencia", "ajuste", "oferta", anterior, datos);
    });
    return this.ajustesOferta();
  }

  private normalizar(datos: DatosCondicionPago) {
    const nombre = datos.nombre.trim().replace(/\s+/g, " ");
    if (!nombre) throw new ReglaIncumplida("Escriba el nombre de la condición de pago", "NOMBRE_OBLIGATORIO");
    if (!Number.isInteger(datos.dias) || datos.dias < 0) {
      throw new ReglaIncumplida("Los días de plazo son un número entero desde 0", "DIAS_INVALIDOS");
    }
    const recargo = datos.recargoPorcentaje?.trim() || null;
    if (recargo != null && (dec(recargo).isNegative() || dec(recargo).greaterThan(100))) {
      throw new ReglaIncumplida("El recargo es un porcentaje entre 0 y 100", "RECARGO_INVALIDO");
    }
    return {
      nombre,
      dias: datos.dias,
      recargoPorcentaje: recargo && !dec(recargo).isZero() ? dec(recargo).toFixed(2) : null,
      codigoSri: datos.codigoSri?.trim() || null,
    };
  }

  private async asegurarUnica(nombre: string, id: number | null) {
    const [repetida] = await this.db
      .select({ id: condicionesPago.id })
      .from(condicionesPago)
      .where(sql`lower(${condicionesPago.nombre}) = lower(${nombre})`);
    if (repetida && repetida.id !== id) {
      throw new Conflicto(`Ya existe la condición de pago ${nombre}`, "CONDICION_DUPLICADA");
    }
  }
}
