import * as v from "valibot";
import { esClaveValida, MENSAJE_CLAVE } from "../../../Contexts/Parametros/Accesos/domain/Clave";
import {
  esAnioVehiculo,
  esCedulaEcuatoriana,
  esDocumentoChofer,
  esFechaReal,
  esIdentificacionTributaria,
  esMotivo,
  esNombrePersona,
  esNumeroContenedor,
  esPlaca,
  esTelefono,
  esVin,
  normalizarTexto,
  tieneLetras,
} from "../../../Contexts/Shared/domain/Validaciones";

// Esquemas de entrada. De aquí sale contract/openapi.yaml (bun run contract).

const texto = (max = 300) => v.pipe(v.string(), v.trim(), v.minLength(1, "Obligatorio"), v.maxLength(max));
const vacioANull = v.transform((x: string) => (x ? x : null));
const textoOpcional = (max = 500) => v.nullish(v.pipe(v.string(), v.trim(), v.maxLength(max), vacioANull), null);
const MENSAJE_DECIMAL = "Número con punto decimal, sin separador de miles";
const decimal = v.pipe(v.string(), v.trim(), v.regex(/^\d+(\.\d{1,4})?$/, MENSAJE_DECIMAL));
const fecha = v.pipe(v.string(), v.check(esFechaReal, "Fecha AAAA-MM-DD"));
const enteroEn = (min: number, max: number) =>
  v.pipe(v.number(), v.integer("Debe ser un número entero"), v.minValue(min), v.maxValue(max));
const enteroEnOpcional = (min: number, max: number) => v.nullish(enteroEn(min, max), null);

const MENSAJE_LETRAS = "Debe contener letras";
const textoConLetras = (max = 300) => v.pipe(texto(max), v.check(tieneLetras, MENSAJE_LETRAS));
const MENSAJE_MOTIVO = "Indique un motivo de al menos 5 caracteres, con letras";
const motivo = v.pipe(texto(500), v.check(esMotivo, MENSAJE_MOTIVO));

/** Texto opcional que, si viene, debe cumplir `valido`. */
const textoOpcionalQue = (max: number, valido: (s: string) => boolean, mensaje: string) =>
  v.nullish(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(max),
      v.check((s) => s === "" || valido(s), mensaje),
      vacioANull,
    ),
    null,
  );

const dentroDeRango = (s: string, min: number, max: number | null, minIncluido: boolean) => {
  const n = Number(s);
  return (minIncluido ? n >= min : n > min) && (max == null || n <= max);
};
const mensajeRango = (max: number | null) =>
  max == null ? "Debe ser mayor que cero" : `Debe ser mayor que cero y no superar ${max}`;
/** Monto o medida con punto decimal, mayor que cero y, si hay tope, no mayor que él. */
const positivo = (max: number | null = null) =>
  v.pipe(
    decimal,
    v.check((s) => dentroDeRango(s, 0, max, false), mensajeRango(max)),
  );
const positivoOpcional = (max: number | null = null) =>
  v.nullish(
    v.pipe(
      v.string(),
      v.trim(),
      v.regex(/^(\d+(\.\d{1,4})?)?$/, MENSAJE_DECIMAL),
      v.check((s) => s === "" || dentroDeRango(s, 0, max, false), mensajeRango(max)),
      vacioANull,
    ),
    null,
  );
const porcentajeOpcional = v.nullish(
  v.pipe(
    v.string(),
    v.trim(),
    v.regex(/^(\d+(\.\d{1,4})?)?$/, MENSAJE_DECIMAL),
    v.check((s) => s === "" || dentroDeRango(s, 0, 100, true), "El porcentaje va de 0 a 100"),
    vacioANull,
  ),
  null,
);
const juntas = (a: number | null | undefined, b: number | null | undefined) => (a == null) === (b == null);
const MENSAJE_UBICACION = "Indique latitud y longitud juntas";
const MENSAJE_MISMO_LUGAR = "El origen y el destino no pueden ser el mismo";
const id = v.pipe(v.number(), v.integer(), v.minValue(1));
const servicio = v.picklist(["NACIONAL", "INTERNACIONAL"]);

const latitud = v.pipe(v.number(), v.minValue(-90), v.maxValue(90));
const longitud = v.pipe(v.number(), v.minValue(-180), v.maxValue(180));

export const Motivo = v.object({ motivo });
export const CambioEstado = v.object({ activo: v.boolean(), motivo });

// ---------- Accesos ----------

export const Usuario = v.object({
  nombre: v.pipe(texto(120), v.check(esNombrePersona, "Indique un nombre válido, sin números")),
  cedula: v.pipe(texto(20), v.check(esCedulaEcuatoriana, "Cédula ecuatoriana inválida")),
  correo: v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email("Correo inválido")),
  cargo: v.pipe(v.optional(v.string(), ""), v.trim(), v.maxLength(120)),
});
// La contraseña no se recorta: los espacios cuentan.
const clave = v.pipe(v.string("Obligatoria"), v.check(esClaveValida, MENSAJE_CLAVE));
export const UsuarioNuevo = v.object({ ...Usuario.entries, roles: v.array(id), clave });
export const ClaveNueva = v.object({ clave });

// ---------- OAuth 2.0 (RFC 6749): el cuerpo llega como JSON o application/x-www-form-urlencoded ----------

const obligatorio = v.pipe(v.string("Obligatorio"), v.minLength(1, "Obligatorio"));
export const TokenSolicitud = v.variant("grant_type", [
  v.object({
    grant_type: v.literal("password"),
    username: v.pipe(v.string("Obligatorio"), v.trim(), v.minLength(1, "Obligatorio")),
    password: obligatorio,
    // «rol:CODIGO»: con qué rol entra un usuario que tiene varios.
    scope: v.optional(v.string()),
  }),
  v.object({ grant_type: v.literal("refresh_token"), refresh_token: obligatorio }),
]);
export const RevocarSolicitud = v.object({ token: obligatorio });
export const RolesDeUsuario = v.object({ roles: v.array(id) });
export const Permiso = v.object({ modulo: texto(60), accion: texto(80), descripcion: texto(300) });
export const PermisoNuevo = v.object({ codigo: texto(60), ...Permiso.entries });
export const Rol = v.object({
  nombre: textoConLetras(60),
  descripcion: v.pipe(v.optional(v.string(), ""), v.trim(), v.maxLength(300)),
  permisos: v.array(v.string()),
});

// ---------- Localidades, rutas, tarifas e impuestos ----------

export const Localidad = v.object({
  ciudad: textoConLetras(80),
  provincia: textoConLetras(80),
  pais: textoConLetras(60),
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
  distanciaKm: enteroEnOpcional(1, 10000),
  transitoDias: enteroEnOpcional(0, 60),
  paradas: enteroEnOpcional(0, 50),
  vigenciaDesde: v.nullish(fecha, null),
  vigenciaHasta: v.nullish(fecha, null),
  // Condiciones de pago con que la ruta es viable; vacía = todas.
  condicionesPagoIds: v.optional(v.array(id), []),
});

export const CondicionPago = v.object({
  nombre: texto(60),
  dias: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(365)),
  recargoPorcentaje: porcentajeOpcional,
  codigoSri: textoOpcionalQue(4, (s) => /^\d{2}$/.test(s), "El código SRI tiene 2 dígitos"),
});

export const AjustesOferta = v.object({
  vigenciaPorDefecto: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365)),
  vigenciaMaxima: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(365)),
});

export const CondicionesCliente = v.object({ condicionesPagoIds: v.array(id) });

// Lo que Operaciones propone para una ruta especial: el recorrido, el equipo y el flete.
export const PropuestaRecorrido = v.object({ ...Ruta.entries, tipoVehiculoId: id, valorFlete: positivo() });

export const Tarifa = v.object({
  rutaId: id,
  tipoVehiculoId: id,
  valor: positivo(1000000),
  vigenciaDesde: fecha,
  vigenciaHasta: v.nullish(fecha, null),
});

export const Impuesto = v.object({ porcentaje: porcentajeOpcional });

// ---------- Flota ----------

export const ClaseCarga = v.object({ nombre: texto(60) });

export const TipoVehiculo = v.object({
  nombre: texto(120),
  carroceria: texto(80),
  capacidadKg: positivoOpcional(100000),
  volumenM3: positivoOpcional(200),
  clasesPermitidas: v.array(v.string()),
  habilitableInternacional: v.boolean(),
});

export const Transportista = v.object({
  tipo: v.picklist(["PROPIO", "TERCERO"]),
  razonSocial: textoConLetras(160),
  ruc: textoOpcionalQue(20, esIdentificacionTributaria, "Identificación inválida"),
  permisoOperacion: textoOpcional(60),
  poliza: textoOpcional(60),
});

export const Calificacion = v.object({
  estado: v.picklist(["EN_CALIFICACION", "APROBADO", "SUSPENDIDO"]),
  motivo,
});

const mayusculas = (max: number) => v.pipe(v.string(), v.trim(), v.toUpperCase(), v.maxLength(max));
const mayusculasOpcional = (max: number, valido: (s: string) => boolean, mensaje: string) =>
  v.nullish(
    v.pipe(
      v.string(),
      v.trim(),
      v.toUpperCase(),
      v.maxLength(max),
      v.check((s) => s === "" || valido(s), mensaje),
      vacioANull,
    ),
    null,
  );

export const Unidad = v.pipe(
  v.object({
    placaTracto: v.pipe(mayusculas(12), v.minLength(1, "Obligatorio")),
    placaRemolque: v.nullish(v.pipe(mayusculas(12), vacioANull), null),
    // Tracto camión, remolque y contenedor según el formato 5 · Registro de vehículo (R29)
    marca: textoOpcional(80),
    modelo: textoOpcional(80),
    anio: textoOpcionalQue(4, esAnioVehiculo, "Año inválido"),
    color: textoOpcional(40),
    vin: mayusculasOpcional(30, esVin, "VIN inválido: 17 caracteres, sin I, O ni Q"),
    paisMatricula: textoOpcional(40),
    remolqueMarca: textoOpcional(80),
    remolqueTipo: textoOpcional(80),
    remolqueAnio: textoOpcionalQue(4, esAnioVehiculo, "Año inválido"),
    remolquePais: textoOpcional(40),
    remolqueHabilitacion: textoOpcional(40),
    contenedorNumero: mayusculasOpcional(20, esNumeroContenedor, "Número de contenedor inválido (ej. MSKU1234567)"),
    contenedorTipo: textoOpcional(40),
    contenedorTaraKg: positivoOpcional(40000),
    contenedorCapacidad: textoOpcional(40),
    contenedorSello: textoOpcional(40),
    tipoVehiculoId: v.nullish(id, null),
    transportistaId: id,
    capacidadKg: positivoOpcional(100000),
    volumenM3: positivoOpcional(200),
    habilitacionCan: textoOpcional(40),
    gps: v.nullish(v.picklist(["ACTIVO", "INACTIVO"]), null),
  }),
  v.forward(
    v.partialCheck(
      [["placaTracto"], ["paisMatricula"]],
      (u) => esPlaca(u.placaTracto, u.paisMatricula),
      "Placa inválida",
    ),
    ["placaTracto"],
  ),
  v.forward(
    v.partialCheck(
      [["placaRemolque"], ["remolquePais"]],
      (u) => u.placaRemolque == null || esPlaca(u.placaRemolque, u.remolquePais),
      "Placa inválida",
    ),
    ["placaRemolque"],
  ),
  v.forward(
    v.partialCheck(
      [["placaRemolque"], ["placaTracto"]],
      (u) => u.placaRemolque == null || u.placaRemolque.replace(/-/g, "") !== u.placaTracto.replace(/-/g, ""),
      "El remolque no puede tener la misma placa que el tracto",
    ),
    ["placaRemolque"],
  ),
);

const CATEGORIAS_LICENCIA = ["A", "A1", "B", "C", "C1", "D", "D1", "E", "E1", "F", "G"];
const MENSAJES_DOCUMENTO = {
  CEDULA: "Cédula ecuatoriana inválida",
  PASAPORTE: "Pasaporte inválido: 5 a 20 letras o números",
  OTRO: "Documento inválido: 3 a 20 letras, números o guiones",
};

export const Chofer = v.pipe(
  v.object({
    // Datos del formato 5 · Registro conductor y auxiliar (R28)
    nombre: v.pipe(texto(160), v.check(esNombrePersona, "Indique un nombre válido, sin números")),
    tipoDocumento: v.optional(v.picklist(["CEDULA", "PASAPORTE", "OTRO"]), "CEDULA"),
    documento: texto(20),
    nacionalidad: textoOpcional(40),
    fechaNacimiento: v.nullish(fecha, null),
    direccion: textoOpcional(200),
    telefono: textoOpcionalQue(30, esTelefono, "Teléfono inválido: 7 a 15 dígitos"),
    correo: v.nullish(v.pipe(v.string(), v.trim(), v.email("Correo inválido")), null),
    licenciaNumero: textoOpcional(30),
    licenciaCategoria: v.nullish(
      v.pipe(
        v.string(),
        v.trim(),
        v.toUpperCase(),
        v.check((s) => s === "" || CATEGORIAS_LICENCIA.includes(s), "Categoría de licencia inválida"),
        vacioANull,
      ),
      null,
    ),
    licenciaPais: textoOpcional(40),
    experienciaAnios: enteroEnOpcional(0, 60),
    transportistaId: id,
  }),
  v.forward(
    v.partialCheck(
      [["tipoDocumento"], ["documento"]],
      (c) => esDocumentoChofer(c.tipoDocumento, c.documento),
      (i) => MENSAJES_DOCUMENTO[i.input.tipoDocumento],
    ),
    ["documento"],
  ),
);

export const TipoDocumento = v.object({
  nombre: texto(120),
  aplicaA: v.picklist(["UNIDAD", "CHOFER", "TRANSPORTISTA", "CLIENTE"]),
  obligatorio: v.boolean(),
  soloInternacional: v.boolean(),
  conVencimiento: v.boolean(),
  diasAlerta: enteroEn(0, 365),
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
  experienciaMinimaAnios: enteroEnOpcional(0, 60),
  documentosRequeridos: v.optional(v.array(id), []),
  auxiliarDesdeHoras: enteroEnOpcional(1, 168),
});

// ---------- Expedientes ----------

export const ClienteNuevo = v.object({
  razonSocial: textoConLetras(160),
  identificacion: v.pipe(texto(20), v.check(esIdentificacionTributaria, "Identificación inválida")),
  direccion: textoOpcional(200),
  contacto: v.pipe(texto(120), v.check(esNombrePersona, "Indique un nombre válido, sin números")),
  telefono: v.pipe(texto(30), v.check(esTelefono, "Teléfono inválido: 7 a 15 dígitos")),
  correo: v.pipe(v.string(), v.trim(), v.email("Correo inválido")),
});

// Origen y destino: la localidad del catálogo (origenId) o, si no está, la ciudad escrita (origen).
// Con las dos localidades el servicio se deduce de los países; si falta alguna, hay que indicarlo.
export const Solicitud = v.pipe(
  v.object({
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
    tipoCarga: textoConLetras(200),
    claseCarga: texto(20),
    pesoKg: positivo(100000),
    volumenM3: positivo(500),
    bultos: textoOpcional(80),
    valorMercancia: positivoOpcional(),
    requiereCustodia: v.optional(v.boolean(), false),
    condiciones: textoOpcional(1000),
  }),
  v.forward(
    v.partialCheck(
      [["origenId"], ["destinoId"], ["origen"], ["destino"]],
      (s) =>
        !(s.origenId != null && s.origenId === s.destinoId) &&
        !(s.origen && s.destino && normalizarTexto(s.origen) === normalizarTexto(s.destino)),
      MENSAJE_MISMO_LUGAR,
    ),
    ["destino"],
  ),
  v.forward(
    v.partialCheck(
      [["origenLatitud"], ["origenLongitud"]],
      (s) => juntas(s.origenLatitud, s.origenLongitud),
      MENSAJE_UBICACION,
    ),
    ["origenLongitud"],
  ),
  v.forward(
    v.partialCheck(
      [["destinoLatitud"], ["destinoLongitud"]],
      (s) => juntas(s.destinoLatitud, s.destinoLongitud),
      MENSAJE_UBICACION,
    ),
    ["destinoLongitud"],
  ),
);

export const Cotizacion = v.object({
  rutaId: v.nullish(id, null),
  rutaEspecial: v.nullish(
    v.pipe(
      v.object({
        origen: texto(80),
        destino: texto(80),
        tramos: v.optional(v.array(v.string()), []),
        servicio,
        frontera: textoOpcional(80),
        distanciaKm: enteroEnOpcional(1, 10000),
        origenLatitud: v.nullish(latitud, null),
        origenLongitud: v.nullish(longitud, null),
        destinoLatitud: v.nullish(latitud, null),
        destinoLongitud: v.nullish(longitud, null),
      }),
      v.forward(
        v.partialCheck(
          [["origen"], ["destino"]],
          (r) => normalizarTexto(r.origen) !== normalizarTexto(r.destino),
          MENSAJE_MISMO_LUGAR,
        ),
        ["destino"],
      ),
      v.forward(
        v.partialCheck(
          [["origenLatitud"], ["origenLongitud"]],
          (r) => juntas(r.origenLatitud, r.origenLongitud),
          MENSAJE_UBICACION,
        ),
        ["origenLongitud"],
      ),
      v.forward(
        v.partialCheck(
          [["destinoLatitud"], ["destinoLongitud"]],
          (r) => juntas(r.destinoLatitud, r.destinoLongitud),
          MENSAJE_UBICACION,
        ),
        ["destinoLongitud"],
      ),
    ),
    null,
  ),
  tipoVehiculoId: id,
  valorAjustado: positivoOpcional(),
  lineas: v.optional(
    v.array(v.object({ descripcion: textoConLetras(200), cantidad: positivo(), valorUnitario: decimal })),
    [],
  ),
  vigenciaDias: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(1, "La vigencia es de al menos 1 día")), null),
  condicionPagoId: v.nullish(id, null),
  formaPago: textoOpcional(120),
  transitoDias: enteroEnOpcional(0, 60),
});

// Al aprobar una ruta especial, Gerencia decide cuánto vale el recorrido que propuso Operaciones:
// de un solo uso (este expediente), con vigencia por fechas o sin vencimiento. Con vigencia o sin
// vencimiento también se crea la tarifa.
export const DecisionValorManual = v.object({
  aprobado: v.boolean(),
  nota: textoOpcional(500),
  vigencia: v.nullish(
    v.pipe(
      v.object({
        uso: v.picklist(["UNICO", "VIGENCIA", "PERMANENTE"]),
        vigenciaDesde: v.nullish(fecha, null),
        vigenciaHasta: v.nullish(fecha, null),
      }),
      v.forward(
        v.partialCheck(
          [["vigenciaDesde"], ["vigenciaHasta"]],
          (x) => !x.vigenciaDesde || !x.vigenciaHasta || x.vigenciaHasta >= x.vigenciaDesde,
          "La vigencia termina antes de empezar",
        ),
        ["vigenciaHasta"],
      ),
    ),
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

export const ConsultaAuditoria = v.pipe(
  v.object({
    dominio: v.optional(v.picklist(["PARAMETROS", "EXPEDIENTES"])),
    usuarioId: v.optional(v.pipe(v.string(), v.regex(/^\d+$/), v.transform(Number))),
    entidad: v.optional(v.string()),
    entidadId: v.optional(v.string()),
    accion: v.optional(v.string()),
    desde: v.optional(fecha),
    hasta: v.optional(fecha),
  }),
  v.forward(
    v.partialCheck(
      [["desde"], ["hasta"]],
      (c) => !c.desde || !c.hasta || c.desde <= c.hasta,
      "La fecha desde no puede ser posterior a hasta",
    ),
    ["hasta"],
  ),
);
