import { and, desc, eq, gte, inArray, like, lte, not, type SQL } from "drizzle-orm";
import type { Actor } from "../domain/Actor";
import { ahora, sumarDias } from "../domain/Fecha";
import type { TablaAuditoria } from "../infrastructure/persistence/auditoria.schema";
import type { DbOTx } from "../infrastructure/persistence/db";

export type FiltroAuditoria = {
  usuarioId?: number;
  entidad?: string;
  entidadId?: string;
  accion?: string;
  desde?: string;
  hasta?: string;
  /** Entidades que no se listan (p. ej. usuarios y roles en la auditoría de parametrización). */
  excluirEntidades?: string[];
};

/**
 * Auditoría de un dominio: quién y cuándo cambió qué, con el registro antes y después en JSON.
 * Cada bounded context escribe en su propia tabla (par_auditoria, exp_auditoria).
 */
export class Auditoria {
  constructor(
    private readonly db: DbOTx,
    private readonly tabla: TablaAuditoria,
    readonly dominio: "PARAMETROS" | "EXPEDIENTES",
  ) {}

  async registrar(
    db: DbOTx,
    actor: Actor,
    accion: string,
    entidad: string,
    entidadId: string | number,
    antes: unknown,
    despues: unknown,
  ): Promise<void> {
    await db.insert(this.tabla).values({
      usuarioId: actor.usuarioId,
      rol: actor.rol,
      accion,
      entidad,
      entidadId: String(entidadId),
      antes: antes ?? null,
      despues: despues ?? null,
      fecha: ahora(),
    });
  }

  async consultar(filtro: FiltroAuditoria, limite = 500) {
    const t = this.tabla;
    const condiciones: SQL[] = [];
    if (filtro.usuarioId) condiciones.push(eq(t.usuarioId, filtro.usuarioId));
    if (filtro.entidad) condiciones.push(eq(t.entidad, filtro.entidad));
    if (filtro.entidadId) condiciones.push(eq(t.entidadId, filtro.entidadId));
    if (filtro.accion) condiciones.push(like(t.accion, `${filtro.accion}%`));
    if (filtro.excluirEntidades?.length) condiciones.push(not(inArray(t.entidad, filtro.excluirEntidades)));
    // Los filtros son días de Ecuador (UTC-5); la fecha se guarda en UTC.
    if (filtro.desde) condiciones.push(gte(t.fecha, `${filtro.desde}T05:00:00.000Z`));
    if (filtro.hasta) condiciones.push(lte(t.fecha, `${sumarDias(filtro.hasta, 1)}T04:59:59.999Z`));
    const filas = await this.db
      .select()
      .from(t)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(desc(t.id))
      .limit(limite);
    return filas.map((f) => ({ ...f, dominio: this.dominio }));
  }
}
