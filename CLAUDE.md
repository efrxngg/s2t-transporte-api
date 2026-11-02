# s2t-transporte-api

API (Bun + Hono + Drizzle/libsql) del MVP del Módulo de Transporte SCRUM2TRANS. El PRD está en `docs/prd-mvp.md`.

- Bounded contexts al estilo Codely: `src/Contexts/{Expedientes,Parametros}/<Módulo>/{domain,application}`; la app HTTP en `src/apps/transporte/backend`.
- Expedientes usa Parámetros solo a través de `Parametros/Shared/application/ParametrosFacade.ts`. Nunca importar tablas `par_*` desde Expedientes.
- Seguridad simulada: el actor sale de las cabeceras `X-User` y `X-Role` (ver `controllers/http.ts`). No agregar JWT ni sesiones.
- Montos como texto con dos decimales y cálculo con `decimal.js` (`Shared/domain/Dinero.ts`); fechas `AAAA-MM-DD` en hora de Ecuador (`Shared/domain/Fecha.ts`).
- Nada se borra: se desactiva con motivo, usuario y fecha. Todo cambio relevante pasa por `Auditoria.registrar` con el registro antes y después.
- Una tabla de auditoría por dominio (`par_auditoria`, `exp_auditoria`, misma forma: `tablaAuditoria` en `Shared/infrastructure/persistence/auditoria.schema.ts`, `antes` y `despues` en JSON). Los servicios de Parámetros reciben la de parámetros; los de Expedientes, la suya.
- Al tocar `schemas.ts` o las rutas, correr `bun run contract` y `bun test`.
- Al cambiar un `schema.ts` de tablas, correr `bun run db:generate` y versionar la migración.
- Commits con Conventional Commits; versión en `package.json` y etiqueta `vX.Y.Z`.
- El PRD v1.1 agrega R27–R31 a partir de los formatos de la empresa (originales en `s2t-consola-web/docs/formatos/`).
- No incluir la línea `Co-Authored-By` de Claude ni ninguna otra atribución en commits ni PR: los mensajes llevan solo el Conventional Commit.
