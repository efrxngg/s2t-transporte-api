import { and, desc, eq, gte, like, lte, type SQL } from "drizzle-orm";
import type { Actor } from "../domain/Actor";
import { ahora, sumarDias } from "../domain/Fecha";
import { auditoria } from "../infrastructure/persistence/auditoria.schema";
import type { DbOTx } from "../infrastructure/persistence/db";

export type FiltroAuditoria = {
  usuarioId?: number;
  entidad?: string;
  accion?: string;
  desde?: string;
  hasta?: string;
};

/** Registro de quién y cuándo crea, aprueba, rechaza o cambia tarifas, roles y permisos. */
export class Auditoria {
  constructor(private readonly db: DbOTx) {}

  async registrar(
    db: DbOTx,
    actor: Actor,
    accion: string,
    entidad: string,
    entidadId: string | number,
    valorAnterior: unknown,
    valorNuevo: unknown,
  ): Promise<void> {
    await db.insert(auditoria).values({
      usuarioId: actor.usuarioId,
      rol: actor.rol,
      accion,
      entidad,
      entidadId: String(entidadId),
      valorAnterior: valorAnterior ?? null,
      valorNuevo: valorNuevo ?? null,
      fecha: ahora(),
    });
  }

  async consultar(filtro: FiltroAuditoria, limite = 500) {
    const condiciones: SQL[] = [];
    if (filtro.usuarioId) condiciones.push(eq(auditoria.usuarioId, filtro.usuarioId));
    if (filtro.entidad) condiciones.push(eq(auditoria.entidad, filtro.entidad));
    if (filtro.accion) condiciones.push(like(auditoria.accion, `${filtro.accion}%`));
    // Los filtros son días de Ecuador (UTC-5); la fecha se guarda en UTC.
    if (filtro.desde) condiciones.push(gte(auditoria.fecha, `${filtro.desde}T05:00:00.000Z`));
    if (filtro.hasta) condiciones.push(lte(auditoria.fecha, `${sumarDias(filtro.hasta, 1)}T04:59:59.999Z`));
    return this.db
      .select()
      .from(auditoria)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(auditoria.id))
      .limit(limite);
  }
}
