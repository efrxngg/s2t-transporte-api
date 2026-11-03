import * as v from "valibot";

// Esquemas de entrada. De aquí sale contract/openapi.yaml (bun run contract).

const texto = (max = 300) => v.pipe(v.string(), v.trim(), v.minLength(1, "Obligatorio"), v.maxLength(max));
const vacioANull = v.transform((x: string) => (x ? x : null));
const textoOpcional = (max = 500) => v.nullish(v.pipe(v.string(), v.trim(), v.maxLength(max), vacioANull), null);
const MENSAJE_DECIMAL = "Número con punto decimal, sin separador de miles";
const decimal = v.pipe(v.string(), v.trim(), v.regex(/^\d+(\.\d{1,4})?$/, MENSAJE_DECIMAL));
const decimalOpcional = v.nullish(
  v.pipe(v.string(), v.trim(), v.regex(/^(\d+(\.\d{1,4})?)?$/, MENSAJE_DECIMAL), vacioANull),
  null,
);
const fecha = v.pipe(v.string(), v.isoDate("Fecha AAAA-MM-DD"));
const entero = v.pipe(v.number(), v.integer(), v.minValue(0));
const enteroOpcional = v.nullish(entero, null);
const id = v.pipe(v.number(), v.integer(), v.minValue(1));
const servicio = v.picklist(["NACIONAL", "INTERNACIONAL"]);

const latitud = v.pipe(v.number(), v.minValue(-90), v.maxValue(90));
const longitud = v.pipe(v.number(), v.minValue(-180), v.maxValue(180));

export const Motivo = v.object({ motivo: texto(500) });
export const CambioEstado = v.object({ activo: v.boolean(), motivo: texto(500) });

// ---------- Accesos ----------

export const Usuario = v.object({
  nombre: texto(120),
  cedula: texto(20),
  correo: v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email("Correo inválido")),
  cargo: v.pipe(v.optional(v.string(), ""), v.trim(), v.maxLength(120)),
});
export const UsuarioNuevo = v.object({ ...Usuario.entries, roles: v.array(id) });
export const RolesDeUsuario = v.object({ roles: v.array(id) });
export const Permiso = v.object({ modulo: texto(60), accion: texto(80), descripcion: texto(300) });
export const PermisoNuevo = v.object({ codigo: texto(60), ...Permiso.entries });
export const Rol = v.object({
  nombre: texto(60),
  descripcion: v.pipe(v.optional(v.string(), ""), v.trim(), v.maxLength(300)),
  permisos: v.array(v.string()),
});

// ---------- Localidades, rutas, tarifas e impuestos ----------

export const Localidad = v.object({
  ciudad: texto(80),
  provincia: texto(80),
  pais: texto(60),
  tipo: v.optional(v.picklist(["CIUDAD", "FRONTERA"]), "CIUDAD"),
  latitud: v.nullish(latitud, null),
  longitud: v.nullish(longitud, null),
  // Qué hay en el lugar (hotel, gasolinera…). Sin el campo, al editar se conservan las que tenía.
  etiquetas: v.optional(v.array(v.pipe(v.string(), v.maxLength(30)))),
});

// Paradas del catálogo de localidades: el servicio sale de los países y la frontera, de las paradas.
export const Ruta = v.object({
  origenId: id,
  destinoId: id,
  intermedioIds: v.optional(v.array(id), []),
  operacion: v.optional(v.picklist(["PROPIA", "SUBCONTRATADA", "MIXTA"]), "PROPIA"),
  distanciaKm: enteroOpcional,
  transitoDias: enteroOpcional,
  paradas: enteroOpcional,
  vigenciaDesde: v.nullish(fecha, null),
  vigenciaHasta: v.nullish(fecha, null),
  // Condiciones de pago con que la ruta es viable; vacía = todas.
  condicionesPagoIds: v.optional(v.array(id), []),
});

export const CondicionPago = v.object({
  nombre: texto(60),
  dias: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365)),
  recargoPorcentaje: decimalOpcional,
  codigoSri: textoOpcional(4),
});

export const AjustesOferta = v.object({
  vigenciaPorDefecto: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365)),
  vigenciaMaxima: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365)),
});

export const CondicionesCliente = v.object({ condicionesPagoIds: v.array(id) });

// Lo que Operaciones propone para una ruta especial: el recorrido, el equipo y el flete.
export const PropuestaRecorrido = v.object({ ...Ruta.entries, tipoVehiculoId: id, valorFlete: decimal });

export const Tarifa = v.object({
  rutaId: id,
  tipoVehiculoId: id,
  valor: decimal,
  vigenciaDesde: fecha,
  vigenciaHasta: v.nullish(fecha, null),
});

export const Impuesto = v.object({ porcentaje: decimalOpcional });

// ---------- Flota ----------

export const ClaseCarga = v.object({ nombre: texto(60) });

export const TipoVehiculo = v.object({
  nombre: texto(120),
  carroceria: texto(80),
  capacidadKg: decimalOpcional,
  volumenM3: decimalOpcional,
  clasesPermitidas: v.array(v.string()),
  habilitableInternacional: v.boolean(),
});

export const Transportista = v.object({
  tipo: v.picklist(["PROPIO", "TERCERO"]),
  razonSocial: texto(160),
  ruc: textoOpcional(20),
  permisoOperacion: textoOpcional(60),
  poliza: textoOpcional(60),
});

export const Calificacion = v.object({
  estado: v.picklist(["EN_CALIFICACION", "APROBADO", "SUSPENDIDO"]),
  motivo: texto(500),
});

export const Unidad = v.object({
  placaTracto: texto(12),
  placaRemolque: textoOpcional(12),
  // Tracto camión, remolque y contenedor según el formato 5 · Registro de vehículo (R29)
  marca: textoOpcional(80),
  modelo: textoOpcional(80),
  anio: textoOpcional(4),
  color: textoOpcional(40),
  vin: textoOpcional(30),
  paisMatricula: textoOpcional(40),
  remolqueMarca: textoOpcional(80),
  remolqueTipo: textoOpcional(80),
  remolqueAnio: textoOpcional(4),
  remolquePais: textoOpcional(40),
  remolqueHabilitacion: textoOpcional(40),
  contenedorNumero: textoOpcional(20),
  contenedorTipo: textoOpcional(40),
  contenedorTaraKg: decimalOpcional,
  contenedorCapacidad: textoOpcional(40),
  contenedorSello: textoOpcional(40),
  tipoVehiculoId: v.nullish(id, null),
  transportistaId: id,
  capacidadKg: decimalOpcional,
  volumenM3: decimalOpcional,
  habilitacionCan: textoOpcional(40),
  gps: v.nullish(v.picklist(["ACTIVO", "INACTIVO"]), null),
});

export const Chofer = v.object({
  // Datos del formato 5 · Registro conductor y auxiliar (R28)
  nombre: texto(160),
  tipoDocumento: v.optional(v.picklist(["CEDULA", "PASAPORTE", "OTRO"]), "CEDULA"),
  documento: texto(20),
  nacionalidad: textoOpcional(40),
  fechaNacimiento: v.nullish(fecha, null),
  direccion: textoOpcional(200),
  telefono: textoOpcional(30),
  correo: v.nullish(v.pipe(v.string(), v.trim(), v.email("Correo inválido")), null),
  licenciaNumero: textoOpcional(30),
  licenciaCategoria: textoOpcional(4),
  licenciaPais: textoOpcional(40),
  experienciaAnios: enteroOpcional,
  transportistaId: id,
});

export const TipoDocumento = v.object({
  nombre: texto(120),
  aplicaA: v.picklist(["UNIDAD", "CHOFER", "TRANSPORTISTA", "CLIENTE"]),
  obligatorio: v.boolean(),
  soloInternacional: v.boolean(),
  conVencimiento: v.boolean(),
  diasAlerta: entero,
});

export const Documento = v.object({
  tipoDocumentoId: id,
  unidadId: v.nullish(id, null),
  choferId: v.nullish(id, null),
  transportistaId: v.nullish(id, null),
  numero: textoOpcional(60),
  vence: v.nullish(fecha, null),
});

export const Regla = v.object({
  tipoVehiculoId: v.nullish(id, null),
  claseCarga: textoOpcional(20),
  licenciaMinima: texto(4),
  experienciaMinimaAnios: enteroOpcional,
  documentosRequeridos: v.optional(v.array(id), []),
  auxiliarDesdeHoras: enteroOpcional,
});

// ---------- Expedientes ----------

export const ClienteNuevo = v.object({
  razonSocial: texto(160),
  identificacion: texto(20),
  direccion: textoOpcional(200),
  contacto: texto(120),
  telefono: texto(30),
  correo: v.pipe(v.string(), v.trim(), v.email("Correo inválido")),
});

// Origen y destino: la localidad del catálogo (origenId) o, si no está, la ciudad escrita (origen).
// Con las dos localidades el servicio se deduce de los países; si falta alguna, hay que indicarlo.
export const Solicitud = v.object({
  cliente: v.union([v.object({ id }), v.object({ nuevo: ClienteNuevo })]),
  canal: v.picklist(["CORREO", "TELEFONO", "WHATSAPP", "PORTAL"]),
  servicio: v.nullish(servicio, null),
  origenId: v.nullish(id, null),
  origen: textoOpcional(120),
  destinoId: v.nullish(id, null),
  destino: textoOpcional(120),
  origenLatitud: v.nullish(latitud, null),
  origenLongitud: v.nullish(longitud, null),
  destinoLatitud: v.nullish(latitud, null),
  destinoLongitud: v.nullish(longitud, null),
  exportador: textoOpcional(160),
  direccionCargue: textoOpcional(300),
  direccionEntrega: textoOpcional(300),
  fechaCargue: fecha,
  tipoCarga: texto(200),
  claseCarga: texto(20),
  pesoKg: decimal,
  volumenM3: decimal,
  bultos: textoOpcional(80),
  valorMercancia: decimalOpcional,
  requiereCustodia: v.optional(v.boolean(), false),
  condiciones: textoOpcional(1000),
});

export const Cotizacion = v.object({
  rutaId: v.nullish(id, null),
  rutaEspecial: v.nullish(
    v.object({
      origen: texto(80),
      destino: texto(80),
      tramos: v.optional(v.array(v.string()), []),
      servicio,
      frontera: textoOpcional(80),
      distanciaKm: enteroOpcional,
      origenLatitud: v.nullish(latitud, null),
      origenLongitud: v.nullish(longitud, null),
      destinoLatitud: v.nullish(latitud, null),
      destinoLongitud: v.nullish(longitud, null),
    }),
    null,
  ),
  tipoVehiculoId: id,
  valorAjustado: decimalOpcional,
  lineas: v.optional(v.array(v.object({ descripcion: texto(200), cantidad: decimal, valorUnitario: decimal })), []),
  vigenciaDias: enteroOpcional,
  condicionPagoId: v.nullish(id, null),
  formaPago: textoOpcional(120),
  transitoDias: enteroOpcional,
});

// Al aprobar una ruta especial, Gerencia decide cuánto vale el recorrido que propuso Operaciones:
// de un solo uso (este expediente), con vigencia por fechas o sin vencimiento. Con vigencia o sin
// vencimiento también se crea la tarifa.
export const DecisionValorManual = v.object({
  aprobado: v.boolean(),
  nota: textoOpcional(500),
  vigencia: v.nullish(
    v.object({
      uso: v.picklist(["UNICO", "VIGENCIA", "PERMANENTE"]),
      vigenciaDesde: v.nullish(fecha, null),
      vigenciaHasta: v.nullish(fecha, null),
    }),
    null,
  ),
});

export const Asignacion = v.object({ unidadId: id, choferId: id, auxiliarId: v.nullish(id, null) });

export const DocumentoCliente = v.object({
  tipoDocumentoId: id,
  numero: textoOpcional(60),
  vence: v.nullish(fecha, null),
});

// ---------- Consultas ----------

const enteroDeConsulta = (porDefecto: number, max: number) =>
  v.optional(
    v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number), v.minValue(1), v.maxValue(max)),
    String(porDefecto),
  );

export const ConsultaLocalidades = v.object({
  q: v.optional(v.string()),
  tipo: v.optional(v.picklist(["CIUDAD", "FRONTERA"])),
  pais: v.optional(v.string()),
  estado: v.optional(v.picklist(["ACTIVAS", "INACTIVAS"])),
  ubicacion: v.optional(v.picklist(["CON", "SIN"])),
  etiqueta: v.optional(v.string()),
  pagina: enteroDeConsulta(1, 100000),
  tamano: enteroDeConsulta(10, 100),
});

export const ConsultaRutaSugerida = v.object({
  origenId: v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number)),
  destinoId: v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number)),
});

export const ConsultaAlternativas = v.object({
  origenId: v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number)),
  destinoId: v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number)),
  tipoVehiculoId: v.optional(v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number))),
});

export const ConsultaTablero = v.object({
  q: v.optional(v.string()),
  estado: v.optional(v.picklist(["SOLICITADO", "COTIZADO", "APROBADO", "RECHAZADO"])),
  creadoPor: v.optional(v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number))),
});

export const ConsultaAuditoria = v.object({
  dominio: v.optional(v.picklist(["PARAMETROS", "EXPEDIENTES"])),
  usuarioId: v.optional(v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number))),
  entidad: v.optional(v.string()),
  entidadId: v.optional(v.string()),
  accion: v.optional(v.string()),
  desde: v.optional(fecha),
  hasta: v.optional(fecha),
});
