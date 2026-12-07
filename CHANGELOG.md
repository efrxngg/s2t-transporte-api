# Changelog

Formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/).

## [0.17.0] - 2026-12-06

### Añadido

- Inicio de sesión con OAuth 2.0: la API es el servidor de autorización. `POST /oauth/token` (grants `password` y `refresh_token`, JSON o formulario) y `POST /oauth/revoke` (RFC 7009).
- Acceso con JWT de 15 min (`Authorization: Bearer`) y refresco opaco de 8 h que rota en cada uso; reusar un refresco ya usado revoca toda la familia. Desactivar a un usuario o restablecer su contraseña cierra sus sesiones.
- Contraseñas con Argon2id (8 a 100 caracteres, con letra y número) y bloqueo de 15 min tras 5 fallos por correo.
- Un usuario con varios roles elige uno con `scope=rol:CODIGO`; sin él responde `ROL_REQUERIDO` con los roles disponibles.
- `PUT /accesos/usuarios/:id/clave` para restablecer la contraseña y `scripts/clave.ts` para cambiarla desde la consola; la creación de usuarios pide una contraseña inicial.
- Migración `0015_autenticacion`: `par_usuarios.clave_hash` y `par_tokens_refresco`.
- `AUTH_SECRET` es obligatorio con `NODE_ENV=production`.

### Cambiado

- El actor sale del token de acceso; se eliminan `X-User` / `X-Role` y las rutas `/accesos/ingreso` y `/accesos/ingreso/usuarios`.
- La semilla da a los usuarios la contraseña de demostración (`SEED_CLAVE`) y el usuario de Gerencia pasa a `gerencia@transbolivariana.test`.
- El contrato OpenAPI declara `bearerAuth` y las rutas públicas de `/oauth`.

## [0.16.0] - 2026-12-05

### Añadido

- Validaciones lógicas de las entradas (`Shared/domain/Validaciones.ts`): cédula ecuatoriana con dígito verificador, RUC (estructura) e identificación tributaria que admite extranjeros, teléfono de 7 a 15 dígitos, nombres sin números, fechas que existen en el calendario (ya no pasa el 31 de febrero), placa según el país, año del vehículo, VIN y número de contenedor.
- Choferes: edad entre 18 y 80 años, experiencia que cuadra con la edad y licencia profesional C a E1.
- Solicitud: origen y destino distintos; la fecha de cargue no puede estar en el pasado ni a más de un año (al crear o al cambiarla, `FECHA_CARGUE_PASADA`).

### Cambiado

- Rangos en cantidades, capacidades, distancias, días y porcentajes; los motivos de rechazo y desactivación piden al menos 5 caracteres con letras.
- `DATOS_INVALIDOS` devuelve todos los campos con error a la vez.
- La semilla usa cédulas válidas.

## [0.15.1] - 2026-11-02

### Cambiado

- La forma de pago es obligatoria para enviar la cotización (`FORMA_PAGO_OBLIGATORIA`); el borrador se puede guardar sin ella y el cálculo avisa que falta.

## [0.15.0] - 2026-11-02

### Añadido

- Catálogo de condiciones de pago (`/condiciones-pago`, Gerencia): nombre, días de crédito, recargo financiero opcional y código del SRI para la factura. Arranca con Contado, Crédito 15 días, Crédito 30 días y 50 % anticipo.
- Vigencia de las ofertas (`/ofertas/vigencia`): sugerida (15 días) y máxima (30 días).
- Crédito autorizado por cliente (`PUT /clientes/:id/condiciones-pago`): las condiciones sin crédito valen para todos; las de crédito, solo si se autorizan. Los clientes que ya existían quedan con el crédito del catálogo.
- Formas de pago admitidas por ruta (`condicionesPagoIds`; vacía = todas), también en el recorrido que propone Operaciones.
- Migración `0014_condiciones_comerciales`.

### Cambiado

- La cotización elige la condición de pago del catálogo (`condicionPagoId`); una fuera de lo autorizado al cliente o de lo que admite la ruta pasa por la aprobación de Gerencia (`excepcionPago`). Su recargo financiero se suma al subtotal. El cálculo devuelve las opciones permitidas.
- La vigencia de la oferta no supera el máximo de Gerencia ni el vencimiento de la ruta o de la tarifa (`VIGENCIA_EXCEDIDA`); se avisa si la fecha de cargue cae después de ese vencimiento.
- El tránsito ya no lo escribe Comercial: sale de la ruta o del recorrido propuesto por Operaciones.

## [0.14.0] - 2026-11-02

### Añadido

- Etiquetas libres en las localidades (`etiquetas`: «Hotel», «Gasolinera»…): se guardan sin repetir (sin importar tildes ni mayúsculas), con mayúscula inicial, hasta 12 de hasta 30 caracteres. Al editar sin enviarlas se conservan; los cambios quedan en la auditoría.
- `GET /localidades/etiquetas`: etiquetas en uso con cuántas localidades las tienen, las más usadas primero.
- `GET /localidades/buscar?etiqueta=`: filtro por etiqueta; el texto de búsqueda también encuentra etiquetas.
- Migración `0013_etiquetas_localidades`.

## [0.13.0] - 2026-11-02

### Cambiado

- Ruta especial con separación de funciones: Operaciones propone el recorrido, el equipo y el flete (`PUT /expedientes/:id/cotizacion/recorrido`, permiso `param.rutas.editar`) y esos valores pasan a la cotización (tipo de vehículo, flete, tránsito y totales). Comercial ya no escribe el flete ni el equipo de una ruta especial: lo que envíe se ignora.
- Gerencia aprueba con la vigencia (`vigencia` en `POST /expedientes/:id/cotizacion/valor-manual`: `UNICO`, `VIGENCIA` o `PERMANENTE`) o devuelve el recorrido a Operaciones con el motivo (`POST /expedientes/:id/cotizacion/recorrido/devolucion`). Quien propuso el recorrido no lo aprueba (`SEPARACION_FUNCIONES`); sin propuesta o con una devuelta no se aprueba (`RECORRIDO_PENDIENTE`, `RECORRIDO_DEVUELTO`).
- Si Comercial cambia el origen o el destino de la ruta especial, la propuesta se descarta.
- Tablero: `atencion.recorridosPorDefinir` (para Operaciones) y `valoresManuales` solo con lo que Gerencia ya puede decidir; cada fila dice el estado del recorrido.
- Migración `0012_recorrido_propuesto`.

## [0.12.0] - 2026-11-02

### Añadido

- Una ruta especial se aprueba con su recorrido (`recorrido` en `POST /expedientes/:id/cotizacion/valor-manual`): origen, destino y paradas del catálogo, tránsito y cuánto tiempo vale. Sin recorrido no se aprueba (`RECORRIDO_OBLIGATORIO`) y debe ser del servicio de la cotización.
  - `UNICO`: recorrido de un solo uso, solo para ese expediente; no se lista ni se sugiere a otros.
  - `VIGENCIA`: entra al catálogo con fechas y con la tarifa aprobada para el tipo de vehículo; deja de ofrecerse al vencer.
  - `PERMANENTE`: ruta autorizada sin vencimiento, con su tarifa.
  La cotización pasa a usar el recorrido (y su tránsito si no tenía) y la aprobación queda en la auditoría con el recorrido.
- Rutas con vigencia (`vigenciaDesde`, `vigenciaHasta`): fuera de ella no se cotiza ni se sugiere. `GET /rutas?activas=true` devuelve las que se cotizan hoy; con `expedienteId` suma el recorrido de ese expediente.
- Migración `0011_vigencia_rutas`.

### Cambiado

- Elegir una ruta vencida o de otro expediente en la cotización da `RUTA_NO_VIGENTE` o `RUTA_DE_OTRO_EXPEDIENTE`; la cotización que ya la tenía la conserva.

## [0.11.0] - 2026-11-02

### Añadido

- La solicitud guarda la ubicación de origen y destino (`origenLatitud`, `origenLongitud`, `destinoLatitud`, `destinoLongitud`): la de la localidad del catálogo o, para una ciudad no catalogada, el punto elegido en el mapa. Es una copia: si luego se mueve la localidad, la solicitud conserva lo que se usó.
- La ruta cotizada guarda `puntos`: cada tramo con sus coordenadas al cotizar. En la ruta autorizada salen del catálogo; en la ruta especial, del punto que llega, de la localidad con ese nombre o de lo guardado con la solicitud.
- La ruta especial acepta `origenLatitud`, `origenLongitud`, `destinoLatitud` y `destinoLongitud`.
- Migración `0010_coordenadas_solicitud`: las solicitudes con localidades del catálogo toman sus coordenadas actuales.

## [0.10.0] - 2026-11-02

### Añadido

- Varias rutas entre el mismo origen y destino: una es la preferida (la que se sugiere en la solicitud y la cotización). La primera queda como preferida; `POST /rutas/:id/preferida` la cambia y, si se desactiva, otra activa toma su lugar. Cada cambio queda en la auditoría.
- Cuando hay más de una ruta entre las mismas ciudades, el nombre dice por dónde va: «Manta → Cali vía Rumichaca» (paso de frontera, si no alcanza las paradas, o «(directa)»).
- `GET /rutas/alternativas?origenId=&destinoId=&tipoVehiculoId=`: rutas activas entre dos localidades, la preferida primero, con la tarifa vigente del tipo de vehículo.
- Migración `0009_ruta_preferida`: la ruta activa más antigua de cada origen y destino queda como preferida.

### Corregido

- El servicio nacional o internacional sale de los países también cuando una ciudad no está en el catálogo pero viene como «Ciudad, País» (así queda al elegirla en el mapa): una solicitud de Ecuador a Ecuador ya no queda como internacional.
- En la ruta especial de la cotización, los países de origen y destino mandan sobre el servicio que llega; si no coincide con la solicitud, el error lo dice y pide corregir la solicitud.

## [0.9.0] - 2026-11-02

### Añadido

- `GET /clientes/:id/ultimas-condiciones?excluir=`: vigencia, forma de pago y tránsito de la última cotización al cliente (prefiere una ya enviada), para sugerirlas en la siguiente.

## [0.8.0] - 2026-11-02

### Añadido

- `GET /localidades/buscar`: página del catálogo con filtros de texto (sin tildes, en nombre, provincia o país), tipo, país, estado y ubicación; tamaño de 10 por defecto y hasta 100; devuelve total, páginas y los países para el filtro.

## [0.7.0] - 2026-11-02

### Añadido

- Una tabla de auditoría por dominio con las mismas columnas y el registro `antes` y `despues` en JSON: `par_auditoria` (accesos, localidades, rutas, tarifas, flota) y `exp_auditoria` (clientes, solicitudes, cotizaciones, verificación, aprobación) (R22).
- `GET /auditoria` junta los dos dominios o filtra uno (`dominio`, `entidad`, `entidadId`); `GET /parametros/auditoria` da la de parametrización sin usuarios, roles ni permisos.
- Clases de carga administrables: alta (código derivado del nombre), cambio de nombre y desactivación con motivo; una inactiva no se elige en solicitudes nuevas (R26).

### Cambiado

- La migración 0007 reparte la auditoría existente por dominio y la 0008 elimina `aud_auditoria`; la respuesta usa `antes` y `despues` en lugar de `valorAnterior` y `valorNuevo`.
- GERENCIA trae `param.operacion.editar`: administra toda la parametrización (semilla y migración 0007).
- PRD v1.6.

## [0.6.0] - 2026-11-02

### Añadido

- Latitud y longitud opcionales en las localidades (WGS 84, las de OpenStreetMap): van juntas, dentro de rango y se guardan con seis decimales. La migración 0005 ubica el catálogo base (R32).
- La ruta sugerida del expediente trae `origenId`, `intermedioIds` y `destinoId` para dibujarla en el mapa.

## [0.5.0] - 2026-11-02

### Añadido

- Catálogo de permisos administrable: `POST /accesos/permisos` agrega permisos propios (código módulo.acción), `PUT /accesos/permisos/:codigo` edita módulo, acción y descripción, y `POST /accesos/permisos/:codigo/estado` los activa o desactiva con motivo. Todo queda en la auditoría (R16).
- Al arrancar, la API agrega los permisos del sistema que falten en una base ya sembrada.

### Cambiado

- Un permiso desactivado deja de contar en los roles que lo tienen; un rol lo conserva, pero no se agrega a otro. `seguridad.usuarios` y `seguridad.roles` no se desactivan.
- Migración 0004: los permisos existentes quedan marcados como del sistema.

## [0.4.0] - 2026-11-02

### Añadido

- Tipo de localidad: ciudad o paso de frontera. La migración 0003 carga Rumichaca, San Miguel, Huaquillas – Aguas Verdes y Macará – La Tina (R32).

### Cambiado

- Las rutas reciben sus paradas intermedias como ids de localidad (`intermedioIds`) en lugar de texto; los tramos se arman con sus nombres y la frontera sale de las paradas que son paso de frontera. Las rutas existentes quedan enlazadas por nombre (R13).
- Una ruta internacional sin paso de frontera entre sus paradas no se guarda, y una parada no se repite ni coincide con el origen o el destino.

### Corregido

- El contrato OpenAPI lleva la versión publicada (en 0.3.0 quedó con la anterior y fallaba su prueba).

## [0.3.0] - 2026-11-01

### Añadido

- Catálogo de localidades (ciudad, provincia, país) con alta, edición y desactivación; la migración 0002 carga las principales ciudades de Ecuador, Colombia y Perú y enlaza las rutas y solicitudes existentes (R32).
- La solicitud guarda la localidad de origen y destino (o la ciudad escrita si no está en el catálogo), deduce el servicio de los países, agrega dirección de entrega y el detalle del expediente trae la ruta autorizada sugerida (R03).
- `GET /rutas/sugerida` y `GET /clientes/:id/rutas-recientes`.

### Cambiado

- Las rutas se arman con localidades de origen y destino; el servicio sale de los países (R13).

## [0.2.1] - 2026-10-31

### Corregido

- El panel «Requiere atención» considera el conductor auxiliar: una solicitud pasa a «por aprobar» solo con la verificación completa (R28).

## [0.2.0] - 2026-10-31

### Añadido

- PRD v1.1: requisitos R27–R31 a partir de los formatos de la empresa.
- Registro completo del conductor (tipo de documento, fecha de nacimiento, dirección, teléfono, correo y país emisor de la licencia) y conductor auxiliar en la asignación, obligatorio cuando el tránsito supera las horas de la regla (R28).
- Registro completo de la unidad: tracto (modelo, color, VIN, país de matrícula), remolque (marca, tipo, año, país, habilitación) y contenedor (R29).
- Clientes: ficha, alta como prospecto, edición, 9 documentos con vencimiento y archivo, y paso a Registrado solo con los documentos completos; sus documentos por vencer llegan al tablero (R30).
- Archivo PDF o imagen en cada documento de unidad, chofer, transportista o cliente, y fotos de la unidad (R31).
- Nombre y cargo de los usuarios en el detalle del expediente, para el «Elaborado por» de la cotización.

### Cambiado

- El almacén de archivos y su validación pasan al núcleo compartido.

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
