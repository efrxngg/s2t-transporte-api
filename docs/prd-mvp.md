# PRD – MVP Módulo de Transporte SCRUM2TRANS

Oct 30, 2026 · @Efren · v1.6 del 02/11/2026

> **Cambios en la v1.6.** Toda la parametrización tiene alta, edición y desactivación con motivo (incluidas las clases de carga y los tipos de documento de cliente) y su propia auditoría. La auditoría se guarda en una tabla por dominio (parámetros y expedientes) con el registro antes y después en JSON. Gerencia administra toda la parametrización y cada sección avisa qué permiso falta cuando un rol solo puede consultarla (R15, R22, R26).
>
> **Cambios en la v1.5.** Cada localidad guarda sus coordenadas: al crearla se busca por nombre en OpenStreetMap, se marca con un clic en el mapa o se escriben. En la solicitud, «Ver en el mapa» muestra el origen, el destino y las paradas de la ruta autorizada (R32).
>
> **Cambios en la v1.4.** El catálogo de permisos se administra desde la consola y la API: se agregan permisos propios, se editan sus textos y se desactivan con motivo. Los del sistema conservan su código y los de seguridad no se desactivan (R16).
>
> **Cambios en la v1.3.** Las paradas intermedias de una ruta dejan de escribirse separadas por coma: se eligen en orden del catálogo de localidades, que ahora distingue ciudades y pasos de frontera. La frontera de la ruta sale de sus paradas y una localidad que falta se agrega desde el mismo buscador (R13, R32).
>
> **Cambios en la v1.2.** Origen y destino dejan de ser texto libre: se eligen de un catálogo de localidades (ciudad, provincia y país) y la pareja origen → destino propone la ruta autorizada, como las *lanes* de los TMS. El servicio se deduce de los países, la solicitud suma la dirección de entrega y una ciudad que no está en el catálogo se acepta y se cotiza como ruta especial (R03, R13, R32).
>
> **Cambios en la v1.1.** Se revisaron los formatos de la empresa (`docs/formatos/`) y se agregan cinco requisitos P0: cotización impresa según el formato 2 (R27), registro completo del conductor y su auxiliar (R28), registro completo de la unidad con tracto, remolque y contenedor (R29), registro de clientes con sus 9 documentos (R30) y archivo PDF o foto en cada documento (R31).

## Resumen

El MVP del Módulo de Transporte SCRUM2TRANS digitaliza la entrada de cada viaje: desde la solicitud de cotización del cliente hasta su aprobación, con un único expediente por viaje. Cubre cuatro módulos: **tablero de viajes**, **solicitud de cotización** (solicitud, cotización, verificación de transportista y aprobación), **parametrización** (rutas, tarifas, vehículos y choferes) y **usuarios, roles y permisos**.

El cliente es Bolivariana de Transportes de Carga Transbolivariana C.A. (Tulcán, Ecuador), que mueve carga nacional e internacional por carretera entre Ecuador y Colombia. El MVP lo usan tres roles internos: Comercial, Operaciones y Gerencia.

La referencia visual son los mockups del canvas «SCRUM2TRANS – Módulo de Transporte». Los datos de ejemplo salen de los formatos reales de la empresa (orden de cargue TRS-TB 2026-1305, CPIC 026746, liquidación CPI 026705, factura 001-002-000000834). Los formatos originales están en `docs/formatos/`: 2. Modelo cotización, 4. Registro cliente, 5. Registro conductor, 5. Registro de vehículo y 6. Orden de cargue son la referencia de campos del MVP; el resto (check lists, CPIC, MCI, guía, liquidación, factura, retención) es referencia de fases siguientes.

## Problema

Hoy la cotización, los registros, los check lists, la CPIC, el MCI y la liquidación se llevan en Word y Excel, sin vínculo entre sí, y los datos se reescriben de un documento a otro. El análisis de los formatos de la empresa muestra el costo de esto:

- **Datos que no cuadran en un mismo viaje.** La orden de cargue 1305 dice 150 cajas, 4.500 kg y USD 120.000; la liquidación y la factura dicen 138 cajas, 2.743,39 kg y USD 49.905,14. También difieren la fecha de cargue (13/05 vs 15/05) y el tipo de vehículo.
- **Sin llave común.** La orden se identifica por su número, la liquidación y la factura por el CPI, y el campo «CPI No.» de la orden está vacío.
- **Errores de cálculo invisibles.** La liquidación en Excel mezcla cuentas por pagar y costos totales y muestra una utilidad de USD 422,23 cuando con un criterio uniforme es USD 404,23.
- **Sin control previo.** No hay registro de si se tenía vehículo y chofer adecuados antes de comprometer la cotización, ni de quién aprobó el servicio.

Si no se resuelve, cada viaje sigue dependiendo de que alguien copie bien los datos, y los errores aparecen recién en la factura.

## Objetivos

El MVP tiene éxito si, durante el piloto, toda solicitud nace y se aprueba dentro del sistema con datos escritos una sola vez.

1. **Un expediente por solicitud:** el 100 % de las solicitudes del piloto se registran en el sistema y reciben su número de expediente al guardarse.
2. **Datos escritos una vez:** la cotización hereda el 100 % de los datos de la solicitud (cliente, carga, peso, volumen, fecha) sin volver a digitarlos.
3. **Ninguna aprobación sin verificación:** 0 solicitudes aprobadas sin un vehículo y un chofer verificados contra el tonelaje y el tipo de carga.
4. **Separación de funciones:** 0 solicitudes aprobadas por el mismo usuario que las creó.
5. **Cotizar más rápido:** bajar el tiempo entre la solicitud y la cotización enviada frente a la línea base que se mida en la fase de levantamiento (meta por definir con la empresa).

## Fuera de alcance

El MVP termina cuando la solicitud queda aprobada; todo lo que pasa después se construye en fases siguientes.

| Fuera del MVP | Por qué |
| --- | --- |
| Generación de documentos: orden de cargue, guía de remisión, CPIC, MCI, hoja de ruta, DTAI | Es la fase siguiente; el MVP solo deja la solicitud aprobada y los datos listos para reutilizarse |
| Check lists de vehículo y conductor, y app móvil del conductor | Requieren el canal web móvil y el rol de inspector |
| Liquidación, factura, retención, cobranza | Ya existen módulos de facturación y retenciones en SCRUM2TRANS; se integran después |
| Portal del cliente y del transportista tercero | Acceso externo agrega seguridad y soporte que no son necesarios para validar el flujo |
| Anticipos de viaje, monitoreo GPS y novedades | Dependen de la programación del viaje y de un proveedor de GPS aún sin definir |
| Transmisión a ECUAPASS o DIAN | Excluida también en la propuesta comercial |

La parametrización de paradas (alimentación, descanso y combustible) también queda fuera: se construye junto con la hoja de ruta.

## Usuarios y roles

El MVP maneja tres roles internos; un usuario puede tener más de uno y sus permisos son la suma de los de sus roles.

| Rol | Quién | Responsabilidad en el MVP |
| --- | --- | --- |
| Comercial | Personal de ventas | Registra solicitudes, arma y envía cotizaciones, registra la aceptación del cliente |
| Operaciones | Coordinador logístico y jefe de operaciones | Verifica si se tiene transportista, aprueba o rechaza solicitudes, mantiene rutas, paradas, vehículos y choferes |
| Gerencia | Subgerencia (Ing. Johann Benítez) | Aprueba tarifas, ve todo el tablero, administra usuarios, roles y permisos |

**Matriz de permisos**

| Función | Comercial | Operaciones | Gerencia |
| --- | --- | --- | --- |
| Tablero | Ver lo propio | Ver todo | Ver todo |
| Solicitud | Crear y editar | Ver | Ver |
| Cotización | Crear, ajustar valor, enviar | Ver | Ver |
| Verificar transportista | Ver | Ejecutar | Ver |
| Aprobar o rechazar solicitud | — | Sí | Sí |
| Rutas | Ver | Editar | Editar |
| Tarifas | Ver | Ver | Editar |
| Paradas, vehículos y choferes | Ver | Editar | Ver |
| Usuarios, roles y permisos | — | — | Editar |

Los permisos se definen por acción (por ejemplo `solicitud.aprobar`, `param.tarifas.editar`); el catálogo inicial tiene 20. El registro de clientes (R30) usa los permisos de la solicitud: `solicitud.ver` para consultarlo y `solicitud.crear` o `solicitud.editar` para mantenerlo; los archivos y fotos de la flota (R31) usan `param.operacion.ver` y `param.operacion.editar`. Los roles de inspector, conductor, contabilidad, tesorería y cliente se agregan cuando entren sus módulos.

## Alcance funcional y flujo

El flujo del MVP sigue el diagrama acordado con el equipo: la solicitud del cliente se cotiza, se verifica si la empresa tiene vehículo y chofer para esa carga, y solo entonces se aprueba.

&#91;embedded content: flujo del MVP · 5 pasos, 1 decisión\]

La parametrización alimenta dos pasos: rutas y tarifas llenan la cotización, y los vehículos y choferes con sus características deciden la verificación. Si la verificación no cumple o queda por confirmar (por ejemplo, una unidad de tercero sin datos), Operaciones pide confirmación o rechaza con motivo. Usuarios, roles y permisos definen quién puede hacer cada paso.

| Módulo | Qué incluye en el MVP |
| --- | --- |
| Tablero | Solicitudes por estado, búsqueda, panel de lo que requiere atención y documentos por vencer |
| Solicitud | Solicitud de cotización, cotización con ruta autorizada y tipo de vehículo, verificación de transportista, aprobación o rechazo |
| Parametrización | Rutas autorizadas, tarifas por ruta y tipo de vehículo, tipos de vehículo, unidades, choferes y documentos obligatorios |
| Usuarios, roles y permisos | Usuarios, roles, catálogo de permisos, asignación usuario · rol y permisos efectivos |

## Historias de usuario

**Comercial**

1. Como comercial, quiero registrar una solicitud de cotización con cliente, carga, tonelaje, volumen y fecha, para que el viaje tenga expediente desde el primer contacto.
2. Como comercial, quiero elegir un cliente ya registrado o registrar uno nuevo como prospecto, para no volver a digitar sus datos.
3. Como comercial, quiero elegir una ruta de las autorizadas, para no cotizar rutas que la empresa no cubre.
4. Como comercial, quiero elegir el tipo de vehículo y que la tarifa se llene sola según la ruta, para cotizar rápido y con el precio autorizado.
5. Como comercial, quiero ajustar el valor de una cotización puntual sin cambiar la tarifa autorizada, para negociar caso por caso.
6. Como comercial, quiero adjuntar el correo del cliente a la solicitud, para tener respaldo de lo que pidió.

**Operaciones**

7. Como coordinador de operaciones, quiero ver qué vehículos y choferes cumplen el tonelaje, el volumen, la carrocería y la habilitación que pide la carga, para saber si se tiene transportista antes de comprometer el servicio.
8. Como coordinador, quiero que una unidad o un chofer con datos sin confirmar no permita aprobar, para no aprobar un viaje que no se puede atender.
9. Como coordinador, quiero aprobar o rechazar la solicitud con un motivo, para dejar registro de la decisión.
10. Como jefe de operaciones, quiero mantener rutas, tipos de vehículo, unidades y choferes con sus documentos y vencimientos, para que la verificación use datos al día.

**Gerencia**

11. Como gerente, quiero ver en el tablero todas las solicitudes por estado y lo que requiere atención, para seguir la operación sin pedir reportes.
12. Como gerente, quiero ser el único que cambia las tarifas autorizadas, para controlar el precio de venta.
13. Como gerente, quiero crear usuarios, asignarles roles y ver sus permisos efectivos, para que cada persona haga solo lo que le corresponde.
14. Como gerente, quiero que el sistema avise cuando un usuario puede crear y aprobar solicitudes, para mantener la separación de funciones.

## Requisitos

Son 26 requisitos imprescindibles (P0), 4 deseables (P1) y 10 futuros (P2) que condicionan el diseño desde ahora.

**P0 · sin estos no se libera el MVP**

| ID | Módulo | Requisito | Criterio de aceptación |
| --- | --- | --- | --- |
| R01 | Tablero | Lista de solicitudes con conteo por estado (Solicitado, Cotizado, Aprobado, Rechazado), búsqueda por expediente, cliente o ruta | Dado un Comercial, cuando abre el tablero, entonces ve solo sus solicitudes; Operaciones y Gerencia ven todas |
| R02 | Tablero | Panel «Requiere atención» con solicitudes por verificar y documentos de unidades o choferes por vencer | Cuando un documento entra en su ventana de alerta, entonces aparece en el panel con unidad o chofer y fecha |
| R03 | Solicitud | Registro con cliente, origen y destino del catálogo de localidades, tipo de servicio, direcciones de cargue y entrega, exportador, fecha, tipo de carga, tonelaje, volumen, bultos, valor y condiciones | No se guarda sin tipo de carga, tonelaje, volumen, origen, destino y fecha; con origen y destino del catálogo el servicio se deduce de los países y se muestra la ruta autorizada que los une (o el aviso de ruta especial); al guardar recibe número de expediente y estado Solicitado |
| R04 | Solicitud | Elegir cliente registrado o crear uno nuevo como prospecto | El cliente registrado trae sus datos sin digitarlos; el nuevo pide razón social, identificación, contacto, teléfono y correo |
| R05 | Solicitud | Canal de origen (correo, teléfono, WhatsApp, portal) y adjunto de respaldo en PDF o .eml | El adjunto queda en el expediente y se puede descargar |
| R06 | Cotización | La cotización hereda los datos de la solicitud; se elige una ruta autorizada activa y un tipo de vehículo | Solo aparecen rutas activas; al cambiar ruta o tipo se recalculan tarifa, IVA, total y tiempo de tránsito |
| R07 | Cotización | Tarifa precargada desde la tabla ruta × tipo de vehículo | Sin tarifa para la combinación, el valor queda vacío y obligatorio antes de enviar |
| R08 | Cotización | Ajuste puntual del valor con el permiso `cotizacion.ajustar` | Se guarda el valor propuesto y el ajustado; la tarifa autorizada no cambia |
| R09 | Verificación | Evaluar cada unidad contra la carga: capacidad, volumen, carrocería permitida, habilitación CAN si la ruta es internacional, documentos obligatorios vigentes | Cada unidad muestra Cumple, Por confirmar o No cumple; una unidad sin habilitación no aparece elegible en ruta internacional |
| R10 | Verificación | Evaluar cada chofer: categoría de licencia según tipo de unidad, vigencia, capacitación BASC y disponibilidad en la fecha | Cada chofer muestra Apto o Por confirmar con el dato que falta |
| R11 | Aprobación | Aprobar o rechazar la solicitud | Solo se aprueba con unidad Cumple y chofer Apto; el rechazo exige motivo; se registra usuario y fecha |
| R12 | Aprobación | Separación de funciones | Dado un usuario que creó la solicitud, cuando intenta aprobarla, entonces el sistema lo bloquea aunque tenga el permiso |
| R13 | Parametrización | Rutas autorizadas: origen, paradas intermedias en orden y destino del catálogo de localidades, distancia, tránsito, estado; el servicio sale de los países y la frontera, de las paradas que son paso de frontera | Una ruta internacional no se guarda sin un paso de frontera entre sus paradas; una parada no se repite; una ruta inactiva deja de aparecer en cotizaciones nuevas y sigue visible en las existentes; la cotización nueva parte de la ruta que une el origen y el destino de la solicitud |
| R14 | Parametrización | Tarifas por ruta y tipo de vehículo | Solo Gerencia edita; cada cambio guarda valor anterior, usuario y fecha; aplica a cotizaciones nuevas |
| R15 | Parametrización | Tipos de vehículo, unidades y choferes con documentos obligatorios configurables (obligatorio, solo internacional, días de alerta) | Un documento obligatorio vencido deja la unidad o el chofer como No cumple en la verificación |
| R16 | Usuarios y roles | Usuarios (crear, editar, desactivar), roles, catálogo de permisos (agregar propios, editar textos, desactivar con motivo) y asignación usuario · rol | Un usuario desactivado no entra y no se borra; sus permisos efectivos = suma de sus roles, con el rol de origen visible; un permiso desactivado no cuenta en ningún rol; los permisos del sistema conservan su código y los de seguridad no se desactivan |
| R17 | Usuarios y roles | Control de acceso en cada pantalla y acción | Cada acción se valida en el servidor; sin permiso, el botón no aparece y la llamada directa es rechazada |
| R23 | Verificación | Transportistas terceros con estado de calificación (en calificación, aprobado, suspendido); sus unidades y choferes pasan por la misma verificación | Las unidades de un tercero que no está Aprobado no aparecen como elegibles |
| R24 | Cotización | Tarifa por ruta y tipo de equipo con vigencia; recargos como líneas manuales en la cotización; ruta especial y valor manual con aprobación de Gerencia | Sin tarifa vigente, la cotización pide valor manual y no se envía hasta que Gerencia lo apruebe |
| R25 | Parametrización | Tipos de equipo con capacidad, volumen y clases de carga permitidas; la unidad guarda su capacidad real | Una unidad sin capacidad cargada queda Por confirmar en la verificación |
| R26 | Verificación | Reglas de calificación del chofer por tipo de equipo y clase de carga (licencia mínima, documentos, capacitaciones) | Un chofer con licencia inferior a la mínima de la regla queda No cumple |
| R27 | Cotización | Impresión de la cotización según el formato 2: datos del cliente (razón social, RUC, dirección, contacto, teléfono, correo), descripción del servicio (origen, destino, carga, peso, volumen, fecha, tipo de servicio, vehículo, condiciones), detalle económico con cargue y descargue, custodia y otros servicios, condiciones comerciales, bloque de aceptación del cliente y «Elaborado por» con nombre y cargo | La impresión trae todos los campos del formato y los rubros sugeridos aparecen al armar una cotización nueva |
| R28 | Parametrización | Registro del conductor según el formato 5: tipo y número de documento, nacionalidad, fecha de nacimiento, dirección, teléfono, correo, y licencia con número, categoría, país emisor y vencimiento. El conductor auxiliar se asigna en la verificación y es obligatorio cuando el tránsito supera las horas de la regla | Sin auxiliar Apto, una ruta que lo exige no se aprueba |
| R29 | Parametrización | Registro de la unidad según el formato 5: tracto (placa, marca, modelo, año, color, VIN, país de matrícula), remolque (placa, marca, tipo, año, país, habilitación) y contenedor si aplica (número, tipo, tara, capacidad, sello) | Cada parte se guarda por separado y la verificación sigue usando la capacidad real de la unidad |
| R30 | Clientes | Registro del cliente según el formato 4 con sus 9 documentos (RUC, cédula del representante, certificaciones OEA/ISO/BASC, certificación bancaria, IESS, servicio básico, nombramiento, nómina de accionistas, formulario de calificación), con vencimiento y alerta | Un prospecto pasa a Registrado solo con los 9 documentos cargados y vigentes |
| R31 | Documentos | Cada documento de unidad, chofer o cliente guarda su archivo (PDF o imagen) y la unidad guarda sus fotos | El archivo se descarga desde la ficha; solo se aceptan PDF, JPG o PNG de hasta 10 MB |
| R32 | Parametrización | Catálogo de localidades (nombre, provincia o departamento, país, tipo ciudad o paso de frontera, coordenadas en el mapa de OpenStreetMap) con alta, edición y desactivación, también desde el buscador al armar una ruta; búsqueda sin tildes al elegir; rutas recientes del cliente para elegir de un clic; mapa de la ruta desde la solicitud | No se repite una localidad; la ubicación lleva latitud y longitud juntas; una inactiva deja de ofrecerse y las solicitudes y rutas que ya la usan la conservan; una ciudad fuera del catálogo se acepta en la solicitud y se cotiza como ruta especial |

**P1 · deseables dentro del MVP**

| ID | Requisito | Criterio de aceptación |
| --- | --- | --- |
| R19 | Envío de la cotización en PDF por correo desde el sistema | El PDF sigue el formato de R27 con logo y número COT-TB; el envío queda en el expediente |
| R20 | Registro de la aceptación del cliente con su correo o firma adjunta | La solicitud pasa a Cotizado aceptada y el adjunto queda en el expediente |
| R21 | Exportar el tablero a Excel | El archivo trae las mismas columnas y filtros que se ven en pantalla |
| R22 | Auditoría consultable de cambios, una tabla por dominio (parámetros y expedientes) con el registro antes y después | Gerencia filtra por dominio, registro, usuario y fecha y ve campo por campo qué cambió; quien consulta la parametrización ve su historial sin usuarios, roles ni permisos |

**P2 · futuros, a tener en cuenta en el diseño**

- Generar orden de cargue, guía de remisión, CPIC y MCI desde la solicitud aprobada, reutilizando sus datos.
- Hoja de ruta que proponga paradas, con su parametrización de alimentación, descanso y combustible.
- Anticipos de viaje con doble aprobación, calculados con esos parámetros.
- Portal web para conductor, cliente y transportista tercero con acceso solo a lo suyo (aquí sí tiene sentido una PWA).
- Integración con la facturación, retenciones y cartera que ya existen en SCRUM2TRANS.
- Tarifas por cliente, por unidad de cobro (tonelada, m³) con mínimos, y recargos por nivel con reglas de precedencia.
- Secuencias de numeración configurables por documento.
- Excepciones a las reglas de verificación autorizadas por Gerencia, con vencimiento.
- Separar s2t-transporte-api en un servicio de expedientes y otro de parámetros, si el volumen o el equipo lo justifican.
- Validación de permisos también dentro de la API, si deja de ser accesible solo desde el BFF.

## Reglas de negocio y requisitos no funcionales

**Reglas de negocio**

1. Cada solicitud recibe un número de expediente al guardarse (formato propuesto EXP-AAAA-NNNN); la cotización y los documentos futuros se asocian a ese número.
2. Solo se cotiza sobre rutas autorizadas activas.
3. La tarifa se toma de la tabla ruta × tipo de vehículo; solo Gerencia la cambia y el cambio aplica a cotizaciones nuevas.
4. El transporte internacional se cotiza con IVA 0 %; la tarifa de IVA es un parámetro por tipo de servicio que fija Contabilidad.
5. Una solicitud solo se aprueba con una unidad que cumpla capacidad, volumen, clase de carga y habilitación, de la flota propia o de un tercero aprobado, y con un chofer apto.
6. Un documento obligatorio vencido deja a la unidad o al chofer fuera de la verificación.
7. Nadie aprueba una solicitud que creó.
8. Nada se borra físicamente: usuarios, rutas, unidades y choferes se desactivan con motivo, usuario y fecha.
9. Los cambios de parámetros aplican a solicitudes nuevas; las existentes conservan los valores con que se cotizaron.

**Requisitos no funcionales**

| Tema | Requisito |
| --- | --- |
| Plataforma | Personal interno en s2t-consola-web desde el navegador; base de datos SQLite (libsql) con Drizzle (ver anexos de arquitectura y stack) |
| Seguridad | Acceso con usuario y contraseña propios; invitación por correo para crear la contraseña; permisos validados en el servidor |
| Auditoría | Registro de quién y cuándo crea, aprueba, rechaza, cambia tarifas, roles o permisos |
| Idioma y formato | Español; montos en USD con dos decimales; fechas DD/MM/AAAA; hora de Ecuador |
| Rendimiento | Tablero y verificación de transportista responden en menos de \[segundos\] con \[n.º\] solicitudes, a confirmar con la empresa |
| Respaldo | Respaldo diario de la base de datos, a cargo de la infraestructura de la empresa |

## Entidades de datos

El expediente es el centro: una solicitud abre un expediente, tiene una cotización y, si se aprueba, una asignación de unidad y chofer.

| Entidad | Datos principales | Se relaciona con |
| --- | --- | --- |
| Expediente | Número, estado, fecha de apertura | Solicitud (1), Cotización (1), Asignación (0..1) |
| Localidad | Nombre, provincia o departamento, país, tipo (ciudad o paso de frontera), latitud y longitud, estado | Solicitudes (origen y destino), Rutas |
| Solicitud | Canal, origen y destino (localidad o ciudad escrita), dirección de cargue y de entrega, exportador, tipo de carga, tonelaje, volumen, bultos, valor, fecha, condiciones, adjuntos | Cliente, Expediente, Usuario creador |
| Cliente | Razón social, identificación, dirección, contacto, teléfono, correo, estado (prospecto o registrado) | Solicitudes, Documentos de cliente |
| Cotización | Número COT-TB, ruta, tipo de vehículo, rubros, valor propuesto y ajustado, IVA, total, vigencia, forma de pago, tránsito, estado | Expediente, Ruta, Tipo de vehículo |
| Ruta | Nombre, origen, paradas intermedias en orden y destino (localidades), servicio, frontera (de las paradas), distancia, tránsito, estado | Localidades, Tarifas, Cotizaciones |
| Tarifa | Ruta, tipo de equipo, valor, vigencia desde y hasta, usuario | Ruta, Tipo de vehículo |
| Tipo de vehículo | Carrocería, capacidad, volumen, cargas permitidas, habilitado internacional | Unidades, Requisitos de chofer |
| Unidad | Tracto (placa, marca, modelo, año, color, VIN, país de matrícula), remolque (placa, marca, tipo, año, país, habilitación), contenedor (número, tipo, tara, capacidad, sello), flota, capacidad real, habilitación CAN, GPS | Tipo de vehículo, Transportista, Documentos, Fotos |
| Foto de unidad | Archivo, usuario, fecha | Unidad |
| Chofer | Nombre, tipo y número de documento, nacionalidad, fecha de nacimiento, dirección, teléfono, correo, licencia (número, categoría, país emisor), flota | Documentos, Asignación (como chofer o auxiliar) |
| Documento | Tipo, número, vencimiento, archivo (PDF o imagen) | Unidad, Chofer, Transportista o Cliente, Tipo de documento |
| Tipo de documento | Nombre, aplica a (unidad, chofer, transportista o cliente), obligatorio, solo internacional, días de alerta | Documentos |
| Asignación | Unidad, chofer, auxiliar si la regla lo exige, resultado de la verificación, aprobado o rechazado, motivo, usuario, fecha | Expediente |
| Usuario | Nombre, cédula, correo, cargo, estado | Roles |
| Rol | Nombre, descripción | Permisos, Usuarios |
| Permiso | Código, módulo, acción, descripción | Roles |
| Auditoría (una por dominio: parámetros y expedientes) | Usuario, rol, acción, entidad e id, registro antes y después en JSON, fecha | Todas las de su dominio |
| Transportista | Propio o tercero, RUC, permiso de operación, póliza, estado de calificación | Unidades, Choferes, Documentos |
| Clase de carga | Nombre (general, frágil, paletizada, granel, refrigerada, peligrosa) | Tipos de equipo, Reglas de calificación, Solicitudes |
| Recargo | Concepto y valor, como línea manual de la cotización | Tarifas, Cotizaciones |
| Regla de calificación | Tipo de equipo, clase de carga, licencia mínima, documentos, capacitaciones, experiencia | Choferes, Asignación |

## Métricas de éxito

Se miden a las 4 y a las 12 semanas de la salida a producción, con los registros del propio sistema.

| Métrica | Tipo | Meta | Cómo se mide |
| --- | --- | --- | --- |
| Solicitudes registradas en el sistema | Adopción | 100 % de las solicitudes del piloto | Solicitudes en el sistema frente a las que reporta Comercial |
| Cotizaciones con tarifa precargada sin ajuste | Adopción | \[meta\] % | Cotizaciones donde valor ajustado = valor propuesto |
| Aprobaciones con verificación completa | Control | 100 % | Asignaciones aprobadas con unidad Cumple y chofer Apto |
| Aprobaciones por el mismo creador | Control | 0 | Auditoría de aprobaciones |
| Tiempo de solicitud a cotización enviada | Eficiencia | \[meta\] frente a la línea base | Diferencia entre fecha de solicitud y fecha de envío |
| Unidades y choferes con documentos al día | Calidad de datos | \[meta\] % | Documentos obligatorios vigentes sobre el total |
| Diferencias entre solicitud y documentos posteriores | Resultado (12 semanas) | 0 casos como el de la orden 1305 | Revisión de expedientes cuando entre la fase de documentos |

## Modelo flexible (referencia para la implementación)

El sistema no espera a que la empresa defina cada regla: como en los TMS comerciales, las reglas son datos configurables con un valor inicial, y lo que falta se carga sin tocar código. Así, las preguntas que el ZIP no responde dejan de bloquear el desarrollo y pasan a ser datos de configuración.

| Problema | Cómo lo resuelven sistemas similares | Modelo propuesto | Valor inicial |
| --- | --- | --- | --- |
| Rutas no definidas | Los TMS trabajan con rutas origen–destino (lanes) entre localidades de un catálogo y con los equipos disponibles para cada una; la dirección exacta va aparte | Localidad = ciudad o paso de frontera, con provincia y país. Ruta = localidad de origen, paradas ordenadas del mismo catálogo, localidad de destino, servicio (nacional o internacional), frontera, operación (propia, subcontratada o mixta). Una «ruta especial» permite cotizar fuera del catálogo con aprobación de Gerencia | Manta → Cali y Tulcán → Guayaquil, que están documentadas. Quito → Ipiales no se carga: es un modelo de formato de Provizcaino |
| Tarifas incompletas | Cada tarifa define su unidad de cobro y sus condiciones (cliente, mercancía, lugar, equipo); el sistema descarta las que no coinciden y aplica la mejor. Los recargos se definen aparte y gana el nivel más específico | En el MVP, tarifa = ruta + tipo de equipo + valor + vigencia; sin tarifa vigente, valor manual con aprobación. Recargos como líneas manuales en la cotización. Tarifas por cliente, unidad de cobro, mínimos y recargos por nivel quedan para una fase siguiente | Manta → Cali, furgón cerrado, por viaje, USD 1.830 |
| Capacidad de vehículos desconocida | La asignación se hace por tipo de equipo, capacidad de peso y disponibilidad | Tipo de equipo = carrocería, capacidad (kg), volumen (m³), clases de carga permitidas, habilitable para internacional. La unidad hereda del tipo y guarda su capacidad real. Clases de carga en catálogo: general, frágil, paletizada, granel, refrigerada, peligrosa | Furgón cerrado, plataforma y camión turbo, con capacidad obligatoria antes de usar la unidad |
| Requisitos del chofer | Requisitos de calificación definidos como reglas, no como código | Regla por tipo de equipo y clase de carga: licencia mínima, documentos, capacitaciones y experiencia (opcional). Auxiliar obligatorio según horas de tránsito, como parámetro | Licencia tipo E para carga de más de 3,5 t; E1 si la carga es peligrosa, según la ANT |
| Transportistas terceros | Calificación de transportistas con plantillas por tipo, seguimiento de pólizas y vencimientos, y bloqueo del que no cumple | Entidad Transportista: la propia empresa o un tercero con RUC, permiso de operación, póliza y estado (en calificación, aprobado, suspendido). Sus unidades y choferes pasan por la misma verificación. En el MVP los documentos los carga Operaciones; el portal del tercero queda en P2 | Plantilla del tercero: RUC, permiso de operación, póliza y habilitación CAN de cada unidad |
| Días de alerta | Recordatorios automáticos antes del vencimiento | Tipo de documento = aplica a (unidad, chofer o transportista), obligatorio, solo internacional, días de alerta | 30 días para todos, ajustable por tipo |
| IVA en rutas nacionales | — | Impuesto como parámetro por tipo de servicio, con vigencia | Internacional 0 %, como en la factura 834; nacional lo fija Contabilidad |
| Numeración | — | Correlativo fijo en el MVP; secuencias configurables en una fase siguiente | COT-TB AAAA-NNN (plantilla de la empresa) y EXP-AAAA-NNNN |
| Valores de paradas | — | Fuera del MVP: se parametrizan junto con la hoja de ruta | Vacías hasta que Operaciones las defina |

**Cómo decide la verificación de transportista**

1. **Transportista:** la flota propia siempre califica; un tercero debe estar en estado Aprobado.
2. **Unidad:** capacidad ≥ peso de la carga, volumen ≥ volumen de la carga, clase de carga permitida por su tipo, habilitación CAN vigente si la ruta es internacional y documentos obligatorios vigentes.
3. **Chofer:** licencia igual o superior a la mínima de la regla, documentos y capacitaciones vigentes, disponible en la fecha de cargue.
4. **Resultado:** Cumple si pasa todo; No cumple si falla una regla; Por confirmar si falta un dato. Un dato vacío nunca cuenta como cumplido.
5. **Excepción:** en el MVP no hay excepciones; si algo no cumple, se pide confirmación o se rechaza la solicitud.

## Datos a cargar en el sprint 0

Con el modelo flexible ninguna de estas preguntas bloquea el desarrollo: el sistema arranca con los valores iniciales y la empresa los reemplaza en el sprint 0. Solo bloquean la puesta en producción de la parte que las usa.

| Dato | Responde | Qué aporta el ZIP | Si no llega a tiempo |
| --- | --- | --- | --- |
| Rutas autorizadas | Gerencia | Manta → Cali y Tulcán → Guayaquil | Solo se cotizan esas dos; el resto como ruta especial con aprobación |
| Tarifas por ruta y tipo de equipo | Gerencia | Manta → Cali, furgón cerrado, USD 1.830 | Valor manual con aprobación |
| Capacidad, volumen y clases de carga por tipo de equipo | Operaciones | Pistas en los MCI: unos 29,5 t y 44,85 m³ por unidad | La unidad queda Por confirmar |
| Experiencia mínima y regla del auxiliar | Operaciones y seguridad | Licencia E en la orden de cargue | Se exige solo la licencia |
| Transportistas terceros y sus documentos | Operaciones | Subcontratan: factura 13465, recibo Ipiales → Cali, retención a Logitrans | El tercero queda En calificación y no se asigna |
| Días de alerta por documento | Operaciones | — | 30 días |
| IVA en rutas nacionales | Contabilidad | Solo factura internacional (0 %) | No se cotizan rutas nacionales con IVA hasta definirlo |
| Valores de paradas | Operaciones | — | No aplica en el MVP |
| Línea base de tiempo de cotización | Comercial | — | Se mide desde el piloto |
| Servidor, respaldo y red | TI de la empresa | La propuesta dice que los pone la empresa | Bloquea la salida a producción |

El documento *Requerimiento habilitación del módulo de transporte* (Flujo.docx), citado en la propuesta, no está en el ZIP; puede responder varios de estos datos.

## Plan de entrega

Se propone entregar el MVP en 12 semanas, en seis sprints de dos semanas, con una demo al cierre de cada sprint.

&#91;embedded content: plan de entrega · 6 sprints, 2 compuertas\]

El orden sigue las dependencias: los permisos van primero porque toda pantalla los valida, y la parametrización antes de la cotización y la verificación porque de ella salen rutas, tarifas, unidades y choferes. En el sprint 0 la empresa reemplaza los valores iniciales del modelo flexible por sus datos reales. Las fechas son una propuesta y se ajustan con la capacidad real del equipo.

## Anexo: arquitectura sugerida

Para el MVP se sugieren tres componentes en un monorepo: un frontend, un BFF delgado y **una sola API con dos módulos** (expedientes y parámetros). Los nombres tienen tres partes: el prefijo **s2t** (SCRUM2TRANS), el dominio y el sufijo que dice su papel (-web, -bff, -api).

&#91;embedded content: arquitectura sugerida · 3 componentes, 2 módulos\]

El frontend nunca llama a la API directamente: todo pasa por s2t-consola-bff. Dentro de s2t-transporte-api, el módulo de expedientes usa el de parámetros a través de su interfaz pública, sin llamadas de red; si más adelante hace falta, cada módulo se separa en su propio servicio sin rediseñar.

| Componente | Por qué el nombre | Responsabilidad | Datos que posee | Quién lo llama |
| --- | --- | --- | --- | --- |
| s2t-consola-web | Es la consola de trabajo del personal interno | Pantallas del MVP: tablero, solicitud, cotización, verificación, parametrización, usuarios y roles | Ninguno | Navegador |
| s2t-consola-bff | Sirve exclusivamente a esa consola | Sesión, permisos por pantalla y armado de vistas; pasa el usuario a la API | Ninguno | s2t-consola-web |
| s2t-transporte-api | Agrupa todo el negocio del módulo de transporte | Módulo **expedientes**: solicitudes, cotizaciones, verificación, aprobación y tablero. Módulo **parámetros**: rutas, tarifas, equipos, unidades, choferes, transportistas, reglas, usuarios, roles y permisos | Una base SQLite con tablas separadas por módulo | s2t-consola-bff |

**Vista C4 de contenedores**

La misma arquitectura en notación C4 (nivel de contenedores), lista para pegar en cualquier editor Mermaid o en el repositorio:

```mermaid
C4Container
  title Contenedores del Módulo de Transporte SCRUM2TRANS (MVP)

  Person(comercial, "Comercial", "Registra solicitudes y arma cotizaciones")
  Person(operaciones, "Operaciones", "Verifica transportista y aprueba solicitudes")
  Person(gerencia, "Gerencia", "Aprueba tarifas y administra usuarios y roles")

  System_Boundary(s2t, "Módulo de Transporte SCRUM2TRANS") {
    Container(web, "s2t-consola-web", "React 19 + Vite", "Tablero, solicitud, parametrización, usuarios y roles")
    Container(bff, "s2t-consola-bff", "Bun + Hono", "Sesión, permisos por pantalla y vistas para la consola")
    Container(api, "s2t-transporte-api", "Bun + Hono", "Módulos expedientes y parámetros")
    ContainerDb(db, "Base de transporte", "SQLite (libsql) + Drizzle", "Tablas de expedientes y tablas de parámetros")
  }

  System_Ext(erp, "ERP SCRUM2TRANS", "Facturación, retenciones y cartera (fase siguiente)")

  Rel(comercial, web, "Usa", "HTTPS")
  Rel(operaciones, web, "Usa", "HTTPS")
  Rel(gerencia, web, "Usa", "HTTPS")
  Rel(web, bff, "Llama", "REST/JSON")
  Rel(bff, api, "Llama", "REST/JSON")
  Rel(api, db, "Lee y escribe", "SQL")
  Rel(api, erp, "Integra en fase siguiente", "API")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

**Reglas de la arquitectura**

1. s2t-consola-web solo habla con s2t-consola-bff.
2. s2t-consola-bff valida la sesión y los permisos y pasa el usuario a la API. La API solo acepta llamadas del BFF y registra la auditoría con ese usuario.
3. Cada módulo de la API es dueño de sus tablas. Expedientes consulta parámetros solo a través de su interfaz pública, nunca leyendo sus tablas.
4. Cada cotización guarda una copia de la tarifa que usó; así un cambio de tarifa solo afecta a lo nuevo.
5. El contrato OpenAPI se genera desde los esquemas Valibot del back; el front no vuelve a validar lo que el BFF ya validó.
6. Base de datos SQLite (libsql) con Drizzle en el MVP. SQL Anywhere 17 queda para la integración futura con el ERP.
7. Monorepo con `apps/web`, `apps/bff` y `apps/api`, sin código compartido entre ellas.
8. La integración con la facturación, retenciones y cartera del ERP SCRUM2TRANS se hace desde s2t-transporte-api en una fase siguiente.

Esta arquitectura reemplaza, para el módulo de transporte, la versión de escritorio que mencionaba la propuesta: el personal interno usa s2t-consola-web desde el navegador. Separar los módulos en dos servicios queda como decisión para cuando el volumen o el equipo lo justifiquen.

## Anexo: stack tecnológico

El front es una SPA en React 19 con Vite que solo habla con el BFF; los backs corren en Bun con Hono y cada uno se puede reescribir sin tocar a los demás.

### Front

| Capa | Herramienta |
| --- | --- |
| Build y dev server | Vite 8 + @vitejs/plugin-react; proxy de /api/ al BFF |
| UI | React 19 |
| Ruteo | TanStack Router 1.17 (rutas por archivos en src/routes, code splitting automático) |
| Datos del servidor | TanStack Query 5 (el estado local se maneja con estado de React) |
| Formularios y validación | react-hook-form 7 + @hookform/resolvers con Valibot 1.5, solo para formularios; las respuestas del BFF no se revalidan |
| Estilos | Tailwind CSS 4 (@tailwindcss/vite) + tw-animate-css |
| Componentes | shadcn 4 (estilo radix-nova, base neutral) sobre radix-ui + class-variance-authority |
| Iconos y fuente | lucide-react, @fontsource-variable/geist |
| Montos y fechas | Intl.NumberFormat para mostrar montos (los calcula el back); date-fns 4 |
| Lint y formato | Biome 2.5 (2 espacios, 120 columnas, comillas dobles, orden de imports) |
| Pruebas | bun test (unitarias) y scripts e2e con Bun (e2e/\*.ts) |

**Arquitectura:** estructura clásica por tipo de archivo, con el alias `@/` → `src/`. Si una pantalla crece, sus componentes propios van en una carpeta junto a su ruta.

- `routes/`: una ruta por archivo (TanStack Router); cada pantalla vive aquí.
- `components/`: `ui/` con los componentes de shadcn y, aparte, los componentes propios reutilizables.
- `api/`: cliente HTTP hacia el BFF.
- `hooks/`: consultas de TanStack Query y hooks propios.
- `lib/`: utilidades de fechas y formato.
- `styles/`: estilos globales de Tailwind.

### Backs

| Capa | Herramienta |
| --- | --- |
| Runtime | Bun (bun --watch en dev) |
| HTTP | Hono 4.13 |
| Validación de entrada | Valibot 1.5 + @hono/valibot-validator |
| Persistencia | SQLite (libsql) con Drizzle ORM 0.45 y drizzle-kit (db:push, db:studio). Una sola base en s2t-transporte-api, con tablas separadas por módulo; el BFF no guarda datos |
| Cálculo financiero | decimal.js (solo en s2t-transporte-api, que calcula cotizaciones y tarifas) |
| Contrato | OpenAPI generado desde los esquemas Valibot y publicado en contract/openapi.yaml, probado con ajv + ajv-formats (test:contract) |
| Lint, tipos y pruebas | Biome 2.5, tsc --noEmit, bun test |

**Arquitectura hexagonal:**

- **s2t-consola-bff:** delgado, sin capa de dominio: `routes/`, middlewares de sesión y permisos, y `clients/` con las llamadas a la API.
- **s2t-transporte-api:** bounded contexts al estilo Codely, `src/Contexts/{Expedientes,Parametros}/<Módulo>/{domain,application,infrastructure}`, con la app HTTP aparte en `src/apps/transporte/backend/{controllers,routes}`. Un contexto usa al otro solo por su capa `application`.

### Decisiones

- El front solo habla con el BFF, por HTTP y OpenAPI.
- El BFF y la API no comparten código: cualquiera se puede reescribir en otro lenguaje.
- Monorepo con `apps/web`, `apps/bff` y `apps/api`; cada app tiene su `.env.example` (`PORT`, `CORS_ORIGIN`, la URL de la API en el BFF y `DATABASE_URL` solo en la API).
- `bun run dev` en la raíz levanta las tres apps (`bun run --parallel`).

### Arrancar un proyecto igual

**Front**

```bash
bun create vite mi-front --template react-ts
bun add react react-dom @tanstack/react-router @tanstack/react-query react-hook-form @hookform/resolvers valibot radix-ui class-variance-authority tw-animate-css lucide-react date-fns @fontsource-variable/geist
bun add -d vite @vitejs/plugin-react @tanstack/router-plugin tailwindcss @tailwindcss/vite @biomejs/biome typescript @types/bun @types/react @types/react-dom
bunx shadcn@latest init
```

**Back**

```bash
bun add hono valibot @hono/valibot-validator drizzle-orm
bun add -d drizzle-kit @libsql/client @biomejs/biome typescript @types/bun ajv ajv-formats
```

**Configuración:** copiar tal cual de estos repos:

- `biome.json`
- `tsconfig.json`
- `vite.config.ts`
- `components.json`
- `drizzle.config.ts`
