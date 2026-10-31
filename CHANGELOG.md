# Changelog

Formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/).

## [0.1.1] - 2026-10-30

### Corregido

- La verificación muestra fechas DD/MM/AAAA y cantidades con formato de Ecuador, e indica la fecha de los documentos vencidos.
- La auditoría filtra desde y hasta por días en hora de Ecuador.
- No se puede dejar el sistema sin un usuario activo que administre usuarios (al cambiar roles, permisos de un rol o desactivar).

## [0.1.0] - 2026-10-30

### Añadido

- Módulo **Parámetros**: rutas autorizadas (R13), tarifas por ruta y tipo de vehículo con vigencia e historial (R14, R24), IVA por tipo de servicio, tipos de vehículo con capacidad, volumen y clases de carga (R25), transportistas propios y terceros con calificación (R23), unidades, choferes, tipos de documento con días de alerta (R15) y reglas de calificación del chofer (R26).
- Accesos: usuarios, roles, catálogo de 20 permisos, asignación usuario · rol y permisos efectivos con su rol de origen (R16). Desactivar sin borrar.
- Módulo **Expedientes**: solicitud con número EXP-AAAA-NNNN (R03), cliente registrado o prospecto (R04), canal y adjunto PDF/.eml (R05), cotización COT-TBAAAA-NNN que hereda la solicitud con tarifa precargada, ajuste con permiso, recargos manuales, ruta especial y valor manual con aprobación de Gerencia (R06–R08, R24), envío y aceptación del cliente (R20).
- Verificación de transportista por unidad y chofer: Cumple, Por confirmar o No cumple (R09, R10, R23, R26), con disponibilidad por fechas.
- Aprobación y rechazo con motivo, unidad Cumple y chofer Apto, y separación de funciones (R11, R12).
- Tablero con conteo por estado, búsqueda y panel «Requiere atención» con documentos por vencer (R01, R02).
- Auditoría consultable de tarifas, roles, usuarios y aprobaciones (R22).
- Seguridad simulada con cabeceras `X-User` y `X-Role`.
- Contrato OpenAPI generado desde Valibot en `contract/openapi.yaml`, probado con ajv.
- Semilla con los valores iniciales del modelo flexible del PRD.
