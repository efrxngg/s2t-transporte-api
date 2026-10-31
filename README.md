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

## Seguridad simulada

El MVP no tiene contraseñas ni sesiones. Cada llamada trae dos cabeceras que pone el BFF:

| Cabecera | Valor |
| --- | --- |
| `X-User` | id del usuario elegido en la consola |
| `X-Role` | código del rol con que entró (`COMERCIAL`, `OPERACIONES`, `GERENCIA`) |

La API las usa para la auditoría, para la separación de funciones (R12: nadie aprueba lo que creó) y para el permiso `cotizacion.ajustar` (R08). Los permisos por pantalla los valida el BFF.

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
