# s2t-transporte-api

API del Módulo de Transporte SCRUM2TRANS (MVP). Agrupa el negocio en dos módulos dentro de un mismo servicio:

- **Expedientes**: solicitudes, cotizaciones, verificación de transportista, aprobación y tablero.
- **Parámetros**: rutas, tarifas e IVA, tipos de vehículo, unidades, choferes, transportistas, documentos, reglas de calificación, usuarios, roles y permisos.

Solo la llama `s2t-consola-bff`. El PRD está en [docs/prd-mvp.md](docs/prd-mvp.md).

## Arrancar

```bash
bun install
cp .env.example .env
bun run db:seed      # crea data/transporte.db con los valores iniciales del PRD
bun run dev          # http://localhost:3002
```

Las migraciones de `drizzle/` se aplican solas al arrancar. `bun run db:seed -- --sin-ejemplo` siembra sin el expediente de ejemplo.

## Autenticación (OAuth 2.0)

La API es el servidor de autorización del módulo y también el servidor de recursos.

| Endpoint | Qué hace |
| --- | --- |
| `POST /oauth/token` con `grant_type=password`, `username` (correo), `password` y, si el usuario tiene varios roles, `scope=rol:CODIGO` | Devuelve `access_token` (JWT HS256, 15 min), `refresh_token` (opaco, 8 h), `token_type`, `expires_in` y `scope`. Acepta JSON o `application/x-www-form-urlencoded`. |
| `POST /oauth/token` con `grant_type=refresh_token` y `refresh_token` | Entrega un par nuevo y consume el anterior. Presentar uno ya usado revoca toda la sesión. |
| `POST /oauth/revoke` con `token` | Cierra la sesión (RFC 7009). |

Todo lo demás pide `Authorization: Bearer <access_token>`; el actor (usuario y rol) sale del token y sirve para la auditoría, la separación de funciones (R12: nadie aprueba lo que creó) y el permiso `cotizacion.ajustar` (R08). Los permisos por pantalla los valida el BFF.

- Las contraseñas se guardan con Argon2id; el hash no sale por ninguna ruta. Tienen de 8 a 100 caracteres, con una letra y un número.
- Cinco fallos seguidos bloquean el correo 15 minutos (en memoria: se reinicia con el servicio).
- Un administrador pone la contraseña al crear el usuario y la restablece con `PUT /accesos/usuarios/:id/clave`, que cierra las sesiones abiertas del usuario. Desactivar un usuario también las cierra.
- `AUTH_SECRET` firma los tokens y es obligatorio con `NODE_ENV=production`; en desarrollo se usa uno fijo con un aviso.
- La semilla deja a los cuatro usuarios con la contraseña `Transporte2026` (`SEED_CLAVE` la cambia): solo para desarrollo. En una base ya creada: `bun scripts/clave.ts <correo> <contraseña>`.

## Estructura

```
src/
  Contexts/
    Expedientes/{Clientes,Solicitudes,Cotizaciones,Verificacion,Aprobacion,Tablero}/{domain,application}
    Expedientes/Shared/infrastructure      tablas exp_*, numeración y adjuntos
    Parametros/{Accesos,Rutas,Tarifas,Flota}/{domain,application}
    Parametros/Shared/application/ParametrosFacade.ts   única puerta de Expedientes hacia Parámetros
    Parametros/Shared/infrastructure       tablas par_*
    Shared/                                errores, fechas de Ecuador, dinero (decimal.js), auditoría, base
  apps/transporte/backend/{controllers,routes}  app HTTP con Hono
```

Cada módulo es dueño de sus tablas (`exp_*`, `par_*`, `aud_*`); Expedientes no lee tablas de parámetros.

## Scripts

| Script | Qué hace |
| --- | --- |
| `bun run dev` | API con recarga |
| `bun test` | Pruebas unitarias, de integración y de contrato |
| `bun run test:contract` | Solo el contrato OpenAPI con ajv |
| `bun run contract` | Regenera `contract/openapi.yaml` desde los esquemas Valibot |
| `bun run db:generate` | Nueva migración tras cambiar un `schema.ts` |
| `bun run db:studio` | Drizzle Studio |
| `bun run lint` · `bun run typecheck` | Biome y `tsc --noEmit` |

## Versionado

SemVer con etiquetas `vX.Y.Z` y Conventional Commits. Ver [CHANGELOG.md](CHANGELOG.md).
