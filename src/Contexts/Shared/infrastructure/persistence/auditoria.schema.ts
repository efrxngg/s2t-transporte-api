import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const auditoria = sqliteTable(
  "aud_auditoria",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    usuarioId: integer("usuario_id").notNull(),
    rol: text("rol"),
    accion: text("accion").notNull(),
    entidad: text("entidad").notNull(),
    entidadId: text("entidad_id").notNull(),
    valorAnterior: text("valor_anterior", { mode: "json" }),
    valorNuevo: text("valor_nuevo", { mode: "json" }),
    fecha: text("fecha").notNull(),
  },
  (t) => [index("aud_fecha").on(t.fecha), index("aud_usuario").on(t.usuarioId)],
);
