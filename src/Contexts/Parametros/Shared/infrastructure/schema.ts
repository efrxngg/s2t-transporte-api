import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { tablaAuditoria } from "../../../Shared/infrastructure/persistence/auditoria.schema";

// Tablas del módulo de parámetros. Expedientes no las lee directo: usa ParametrosFacade.

const auditoriaCambio = {
  actualizadoPor: integer("actualizado_por"),
  actualizadoEn: text("actualizado_en"),
};

const desactivacion = {
  activo: integer("activo", { mode: "boolean" }).notNull().default(true),
  motivoEstado: text("motivo_estado"),
  estadoCambiadoPor: integer("estado_cambiado_por"),
  estadoCambiadoEn: text("estado_cambiado_en"),
};

/** Auditoría del dominio de parámetros: accesos, localidades, rutas, tarifas y flota. */
export const parAuditoria = tablaAuditoria("par_auditoria");

// ---------- Accesos ----------

export const permisos = sqliteTable("par_permisos", {
  codigo: text("codigo").primaryKey(),
  modulo: text("modulo").notNull(),
  accion: text("accion").notNull(),
  descripcion: text("descripcion").notNull(),
  orden: integer("orden").notNull(),
  // true = lo exige el código (CATALOGO_PERMISOS); false = creado desde la consola.
  sistema: integer("sistema", { mode: "boolean" }).notNull().default(false),
  ...auditoriaCambio,
  ...desactivacion,
});

export const roles = sqliteTable("par_roles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  codigo: text("codigo").notNull().unique(),
  nombre: text("nombre").notNull(),
  descripcion: text("descripcion").notNull().default(""),
  ...auditoriaCambio,
});

export const rolPermisos = sqliteTable(
  "par_rol_permisos",
  {
    rolId: integer("rol_id").notNull(),
    permiso: text("permiso").notNull(),
  },
  (t) => [primaryKey({ columns: [t.rolId, t.permiso] })],
);

export const usuarios = sqliteTable("par_usuarios", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  cedula: text("cedula").notNull(),
  correo: text("correo").notNull().unique(),
  cargo: text("cargo").notNull().default(""),
  // Argon2id de la contraseña. Nulo: el usuario aún no puede iniciar sesión (lo fija un administrador).
  claveHash: text("clave_hash"),
  ultimoAcceso: text("ultimo_acceso"),
  creadoEn: text("creado_en").notNull(),
  ...auditoriaCambio,
  ...desactivacion,
});

/**
 * Tokens de refresco de OAuth 2.0. Se guarda solo el SHA-256 del token. Cada uso lo consume y emite
 * otro de la misma familia; presentar uno ya usado revoca la familia entera (robo del token).
 */
export const tokensRefresco = sqliteTable(
  "par_tokens_refresco",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    hash: text("hash").notNull().unique(),
    familia: text("familia").notNull(),
    usuarioId: integer("usuario_id").notNull(),
    rol: text("rol").notNull(),
    creadoEn: integer("creado_en").notNull(),
    expiraEn: integer("expira_en").notNull(),
    usadoEn: integer("usado_en"),
    revocadoEn: integer("revocado_en"),
  },
  (t) => [index("par_tokens_refresco_familia").on(t.familia), index("par_tokens_refresco_usuario").on(t.usuarioId)],
);

export const usuarioRoles = sqliteTable(
  "par_usuario_roles",
  {
    usuarioId: integer("usuario_id").notNull(),
    rolId: integer("rol_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.rolId] })],
);

// ---------- Localidades, rutas, tarifas e impuestos ----------

/**
 * Ciudades donde se carga o entrega y pasos de frontera; la pareja origen → destino define
 * la ruta (lane) y las paradas intermedias salen del mismo catálogo.
 */
export const localidades = sqliteTable(
  "par_localidades",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ciudad: text("ciudad").notNull(),
    provincia: text("provincia").notNull(),
    pais: text("pais").notNull(),
    tipo: text("tipo", { enum: ["CIUDAD", "FRONTERA"] })
      .notNull()
      .default("CIUDAD"),
    // Coordenadas en grados decimales (WGS 84, las de OpenStreetMap); null = sin ubicar.
    latitud: real("latitud"),
    longitud: real("longitud"),
    // Qué hay en el lugar, libre: «Hotel», «Gasolinera», «Báscula»…
    etiquetas: text("etiquetas", { mode: "json" }).$type<string[]>().notNull().default([]),
    ...auditoriaCambio,
    ...desactivacion,
  },
  (t) => [uniqueIndex("par_localidades_lugar").on(t.ciudad, t.provincia, t.pais)],
);

export const rutas = sqliteTable("par_rutas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  // origen y destino guardan el nombre de la ciudad para mostrar; los ids apuntan a par_localidades.
  origenId: integer("origen_id"),
  destinoId: integer("destino_id"),
  origen: text("origen").notNull(),
  destino: text("destino").notNull(),
  // Paradas intermedias en orden (ids de par_localidades); tramos guarda los nombres de toda la ruta.
  intermedioIds: text("intermedio_ids", { mode: "json" }).$type<number[]>().notNull().default([]),
  tramos: text("tramos", { mode: "json" }).$type<string[]>().notNull(),
  servicio: text("servicio", { enum: ["NACIONAL", "INTERNACIONAL"] }).notNull(),
  frontera: text("frontera"),
  operacion: text("operacion", { enum: ["PROPIA", "SUBCONTRATADA", "MIXTA"] })
    .notNull()
    .default("PROPIA"),
  distanciaKm: integer("distancia_km"),
  transitoDias: integer("transito_dias"),
  paradas: integer("paradas"),
  // Entre el mismo origen y destino puede haber varias rutas; la preferida es la que se sugiere.
  preferida: integer("preferida", { mode: "boolean" }).notNull().default(false),
  // Condiciones de pago con que la ruta es viable; vacía = admite todas.
  condicionesPagoIds: text("condiciones_pago_ids", { mode: "json" }).$type<number[]>().notNull().default([]),
  // Vigencia (AAAA-MM-DD): fuera de ella no se ofrece para cotizar. Sin fechas, no vence.
  vigenciaDesde: text("vigencia_desde"),
  vigenciaHasta: text("vigencia_hasta"),
  // Recorrido de un solo uso: lo creó Gerencia al aprobar la ruta especial de ese expediente y
  // solo vale para él (no se sugiere ni se lista para otras cotizaciones).
  expedienteId: integer("expediente_id"),
  expedienteNumero: text("expediente_numero"),
  ...auditoriaCambio,
  ...desactivacion,
});

export const tarifas = sqliteTable(
  "par_tarifas",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    rutaId: integer("ruta_id").notNull(),
    tipoVehiculoId: integer("tipo_vehiculo_id").notNull(),
    valor: text("valor").notNull(),
    vigenciaDesde: text("vigencia_desde").notNull(),
    vigenciaHasta: text("vigencia_hasta"),
    ...auditoriaCambio,
  },
  (t) => [index("par_tarifas_ruta_tipo").on(t.rutaId, t.tipoVehiculoId)],
);

export const tarifaHistorial = sqliteTable("par_tarifa_historial", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tarifaId: integer("tarifa_id").notNull(),
  valorAnterior: text("valor_anterior"),
  valorNuevo: text("valor_nuevo").notNull(),
  vigenciaDesde: text("vigencia_desde").notNull(),
  vigenciaHasta: text("vigencia_hasta"),
  usuarioId: integer("usuario_id").notNull(),
  fecha: text("fecha").notNull(),
});

export const impuestos = sqliteTable("par_impuestos", {
  servicio: text("servicio", { enum: ["NACIONAL", "INTERNACIONAL"] }).primaryKey(),
  // null = Contabilidad todavía no lo definió; no se puede cotizar ese servicio.
  porcentaje: text("porcentaje"),
  vigenteDesde: text("vigente_desde").notNull(),
  ...auditoriaCambio,
});

// ---------- Condiciones comerciales ----------

/** Plazos que se ofrecen al cliente (contado, crédito a 30 días…); los fija Gerencia. */
export const condicionesPago = sqliteTable("par_condiciones_pago", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull().unique(),
  // Días de crédito: 0 = contado o anticipo (sin crédito).
  dias: integer("dias").notNull().default(0),
  // Recargo financiero sobre el subtotal, en %; null = sin recargo.
  recargoPorcentaje: text("recargo_porcentaje"),
  // Forma de pago del SRI para la factura (p. ej. 20 = otros con utilización del sistema financiero).
  codigoSri: text("codigo_sri"),
  ...auditoriaCambio,
  ...desactivacion,
});

/** Ajustes sueltos de Gerencia (clave → valor): por ahora, la vigencia de las ofertas. */
export const ajustes = sqliteTable("par_ajustes", {
  clave: text("clave").primaryKey(),
  valor: text("valor").notNull(),
  ...auditoriaCambio,
});

// ---------- Flota ----------

export const clasesCarga = sqliteTable("par_clases_carga", {
  codigo: text("codigo").primaryKey(),
  nombre: text("nombre").notNull(),
  orden: integer("orden").notNull(),
  ...auditoriaCambio,
  ...desactivacion,
});

export const tiposVehiculo = sqliteTable("par_tipos_vehiculo", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nombre: text("nombre").notNull(),
  carroceria: text("carroceria").notNull(),
  capacidadKg: text("capacidad_kg"),
  volumenM3: text("volumen_m3"),
  clasesPermitidas: text("clases_permitidas", { mode: "json" }).$type<string[]>().notNull(),
  habilitableInternacional: integer("habilitable_internacional", { mode: "boolean" }).notNull().default(false),
  ...auditoriaCambio,
  ...desactivacion,
});

export const transportistas = sqliteTable("par_transportistas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tipo: text("tipo", { enum: ["PROPIO", "TERCERO"] }).notNull(),
  razonSocial: text("razon_social").notNull(),
  ruc: text("ruc"),
  permisoOperacion: text("permiso_operacion"),
  poliza: text("poliza"),
  estado: text("estado", { enum: ["EN_CALIFICACION", "APROBADO", "SUSPENDIDO"] }).notNull(),
  ...auditoriaCambio,
  ...desactivacion,
});

export const unidades = sqliteTable(
  "par_unidades",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    placaTracto: text("placa_tracto").notNull(),
    placaRemolque: text("placa_remolque"),
    // Tracto camión (formato 5 · Registro de vehículo)
    marca: text("marca"),
    modelo: text("modelo"),
    anio: text("anio"),
    color: text("color"),
    vin: text("vin"),
    paisMatricula: text("pais_matricula"),
    // Remolque o semirremolque
    remolqueMarca: text("remolque_marca"),
    remolqueTipo: text("remolque_tipo"),
    remolqueAnio: text("remolque_anio"),
    remolquePais: text("remolque_pais"),
    remolqueHabilitacion: text("remolque_habilitacion"),
    // Contenedor, si aplica
    contenedorNumero: text("contenedor_numero"),
    contenedorTipo: text("contenedor_tipo"),
    contenedorTaraKg: text("contenedor_tara_kg"),
    contenedorCapacidad: text("contenedor_capacidad"),
    contenedorSello: text("contenedor_sello"),
    tipoVehiculoId: integer("tipo_vehiculo_id"),
    transportistaId: integer("transportista_id").notNull(),
    // Capacidad real de la unidad; sin ella la verificación queda Por confirmar.
    capacidadKg: text("capacidad_kg"),
    volumenM3: text("volumen_m3"),
    habilitacionCan: text("habilitacion_can"),
    gps: text("gps", { enum: ["ACTIVO", "INACTIVO"] }),
    ...auditoriaCambio,
    ...desactivacion,
  },
  (t) => [uniqueIndex("par_unidades_placa").on(t.placaTracto)],
);

export const choferes = sqliteTable(
  "par_choferes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    nombre: text("nombre").notNull(),
    documento: text("documento").notNull(),
    nacionalidad: text("nacionalidad"),
    licenciaNumero: text("licencia_numero"),
    licenciaCategoria: text("licencia_categoria"),
    licenciaPais: text("licencia_pais"),
    experienciaAnios: integer("experiencia_anios"),
    // Datos personales (formato 5 · Registro conductor y auxiliar)
    tipoDocumento: text("tipo_documento", { enum: ["CEDULA", "PASAPORTE", "OTRO"] })
      .notNull()
      .default("CEDULA"),
    fechaNacimiento: text("fecha_nacimiento"),
    direccion: text("direccion"),
    telefono: text("telefono"),
    correo: text("correo"),
    transportistaId: integer("transportista_id").notNull(),
    ...auditoriaCambio,
    ...desactivacion,
  },
  (t) => [uniqueIndex("par_choferes_documento").on(t.documento)],
);

export const tiposDocumento = sqliteTable("par_tipos_documento", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Código fijo para los documentos que la verificación muestra en su propia columna.
  codigo: text("codigo").unique(),
  nombre: text("nombre").notNull(),
  aplicaA: text("aplica_a", { enum: ["UNIDAD", "CHOFER", "TRANSPORTISTA", "CLIENTE"] }).notNull(),
  obligatorio: integer("obligatorio", { mode: "boolean" }).notNull().default(true),
  soloInternacional: integer("solo_internacional", { mode: "boolean" }).notNull().default(false),
  conVencimiento: integer("con_vencimiento", { mode: "boolean" }).notNull().default(true),
  diasAlerta: integer("dias_alerta").notNull().default(30),
  orden: integer("orden").notNull().default(0),
  ...auditoriaCambio,
  ...desactivacion,
});

export const documentos = sqliteTable(
  "par_documentos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tipoDocumentoId: integer("tipo_documento_id").notNull(),
    unidadId: integer("unidad_id"),
    choferId: integer("chofer_id"),
    transportistaId: integer("transportista_id"),
    numero: text("numero"),
    vence: text("vence"),
    // Archivo del documento (R31): PDF o imagen guardado en el almacén de adjuntos.
    archivoClave: text("archivo_clave"),
    archivoNombre: text("archivo_nombre"),
    archivoMime: text("archivo_mime"),
    archivoTamano: integer("archivo_tamano"),
    archivoSubidoPor: integer("archivo_subido_por"),
    archivoSubidoEn: text("archivo_subido_en"),
    ...auditoriaCambio,
  },
  (t) => [
    index("par_documentos_unidad").on(t.unidadId),
    index("par_documentos_chofer").on(t.choferId),
    index("par_documentos_transportista").on(t.transportistaId),
  ],
);

export const fotosUnidad = sqliteTable(
  "par_fotos_unidad",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    unidadId: integer("unidad_id").notNull(),
    nombre: text("nombre").notNull(),
    mime: text("mime").notNull(),
    tamano: integer("tamano").notNull(),
    clave: text("clave").notNull(),
    subidoPor: integer("subido_por").notNull(),
    subidoEn: text("subido_en").notNull(),
  },
  (t) => [index("par_fotos_unidad_unidad").on(t.unidadId)],
);

export const reglasChofer = sqliteTable("par_reglas_chofer", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // null = aplica a cualquier tipo de equipo o clase de carga; gana la regla más específica.
  tipoVehiculoId: integer("tipo_vehiculo_id"),
  claseCarga: text("clase_carga"),
  licenciaMinima: text("licencia_minima").notNull(),
  experienciaMinimaAnios: integer("experiencia_minima_anios"),
  documentosRequeridos: text("documentos_requeridos", { mode: "json" }).$type<number[]>().notNull(),
  auxiliarDesdeHoras: integer("auxiliar_desde_horas"),
  ...auditoriaCambio,
  ...desactivacion,
});
