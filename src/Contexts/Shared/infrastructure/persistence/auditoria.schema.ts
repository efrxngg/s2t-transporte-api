import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Tabla de auditoría de un dominio: cada bounded context tiene la suya (par_auditoria,
 * exp_auditoria) con las mismas columnas. antes y despues guardan el registro en JSON
 * tal como estaba y como quedó; en un alta antes es null.
 */
export function tablaAuditoria<N extends string>(nombre: N) {
  return sqliteTable(
    nombre,
    {
      id: integer("id").primaryKey({ autoIncrement: true }),
      usuarioId: integer("usuario_id").notNull(),
      rol: text("rol"),
      accion: text("accion").notNull(),
      entidad: text("entidad").notNull(),
      entidadId: text("entidad_id").notNull(),
      antes: text("antes", { mode: "json" }),
      despues: text("despues", { mode: "json" }),
      fecha: text("fecha").notNull(),
    },
    (t) => [
      index(`${nombre}_fecha`).on(t.fecha),
      index(`${nombre}_usuario`).on(t.usuarioId),
      index(`${nombre}_entidad`).on(t.entidad, t.entidadId),
    ],
  );
}

export type TablaAuditoria = ReturnType<typeof tablaAuditoria>;
