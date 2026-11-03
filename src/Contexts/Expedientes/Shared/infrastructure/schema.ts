import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { tablaAuditoria } from "../../../Shared/infrastructure/persistence/auditoria.schema";

// Tablas del módulo de expedientes. Los ids de rutas, unidades, choferes y usuarios
// apuntan al módulo de parámetros sin llave foránea: cada módulo es dueño de sus tablas.

/** Auditoría del dominio de expedientes: clientes, solicitudes, cotizaciones, verificación y aprobación. */
export const expAuditoria = tablaAuditoria("exp_auditoria");

export const secuencias = sqliteTable("exp_secuencias", {
  clave: text("clave").primaryKey(),
  ultimo: integer("ultimo").notNull(),
});

export const clientes = sqliteTable("exp_clientes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  razonSocial: text("razon_social").notNull(),
  identificacion: text("identificacion").notNull().unique(),
  direccion: text("direccion"),
  contacto: text("contacto"),
  telefono: text("telefono"),
  correo: text("correo"),
  estado: text("estado", { enum: ["PROSPECTO", "REGISTRADO"] }).notNull(),
  // Condiciones de pago a crédito que Gerencia le autorizó; las de 0 días (contado, anticipo)
  // valen para todos los clientes.
  condicionesPagoIds: text("condiciones_pago_ids", { mode: "json" }).$type<number[]>().notNull().default([]),
  registradoPor: integer("registrado_por"),
  registradoEn: text("registrado_en"),
  actualizadoPor: integer("actualizado_por"),
  actualizadoEn: text("actualizado_en"),
  creadoPor: integer("creado_por"),
  creadoEn: text("creado_en").notNull(),
});

/** Los 9 documentos del registro de cliente (formato 4); el tipo viene de parámetros. */
export const clienteDocumentos = sqliteTable(
  "exp_cliente_documentos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    clienteId: integer("cliente_id").notNull(),
    tipoDocumentoId: integer("tipo_documento_id").notNull(),
    numero: text("numero"),
    vence: text("vence"),
    // Archivo del documento (R31): PDF o imagen guardado en el almacén de adjuntos.
    archivoClave: text("archivo_clave"),
    archivoNombre: text("archivo_nombre"),
    archivoMime: text("archivo_mime"),
    archivoTamano: integer("archivo_tamano"),
    archivoSubidoPor: integer("archivo_subido_por"),
    archivoSubidoEn: text("archivo_subido_en"),
    actualizadoPor: integer("actualizado_por"),
    actualizadoEn: text("actualizado_en"),
  },
  (t) => [uniqueIndex("exp_cliente_documentos_tipo").on(t.clienteId, t.tipoDocumentoId)],
);

export const expedientes = sqliteTable(
  "exp_expedientes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    numero: text("numero").notNull().unique(),
    estado: text("estado", { enum: ["SOLICITADO", "COTIZADO", "APROBADO", "RECHAZADO"] }).notNull(),
    abiertoEn: text("abierto_en").notNull(),
    creadoPor: integer("creado_por").notNull(),
    motivoRechazo: text("motivo_rechazo"),
    decididoPor: integer("decidido_por"),
    decididoEn: text("decidido_en"),
    actualizadoEn: text("actualizado_en").notNull(),
  },
  (t) => [index("exp_expedientes_estado").on(t.estado), index("exp_expedientes_creador").on(t.creadoPor)],
);

export const solicitudes = sqliteTable("exp_solicitudes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  expedienteId: integer("expediente_id").notNull().unique(),
  clienteId: integer("cliente_id").notNull(),
  canal: text("canal", { enum: ["CORREO", "TELEFONO", "WHATSAPP", "PORTAL"] }).notNull(),
  servicio: text("servicio", { enum: ["NACIONAL", "INTERNACIONAL"] }).notNull(),
  // Localidad del catálogo de parámetros; null = ciudad no catalogada (se cotiza como ruta especial).
  origenId: integer("origen_id"),
  destinoId: integer("destino_id"),
  origen: text("origen").notNull(),
  destino: text("destino").notNull(),
  // Dónde está cada extremo al registrar la solicitud: del catálogo o del punto elegido en el mapa.
  // Es una copia; si luego cambia la localidad, la solicitud conserva lo que se usó.
  origenLatitud: real("origen_latitud"),
  origenLongitud: real("origen_longitud"),
  destinoLatitud: real("destino_latitud"),
  destinoLongitud: real("destino_longitud"),
  exportador: text("exportador"),
  direccionCargue: text("direccion_cargue"),
  direccionEntrega: text("direccion_entrega"),
  fechaCargue: text("fecha_cargue").notNull(),
  tipoCarga: text("tipo_carga").notNull(),
  claseCarga: text("clase_carga").notNull(),
  pesoKg: text("peso_kg").notNull(),
  volumenM3: text("volumen_m3").notNull(),
  bultos: text("bultos"),
  valorMercancia: text("valor_mercancia"),
  requiereCustodia: integer("requiere_custodia", { mode: "boolean" }).notNull().default(false),
  condiciones: text("condiciones"),
  actualizadoPor: integer("actualizado_por"),
  actualizadoEn: text("actualizado_en").notNull(),
});

export const adjuntos = sqliteTable(
  "exp_adjuntos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    expedienteId: integer("expediente_id").notNull(),
    tipo: text("tipo", { enum: ["SOLICITUD", "ACEPTACION"] }).notNull(),
    nombreArchivo: text("nombre_archivo").notNull(),
    mime: text("mime").notNull(),
    tamano: integer("tamano").notNull(),
    clave: text("clave").notNull(),
    subidoPor: integer("subido_por").notNull(),
    subidoEn: text("subido_en").notNull(),
  },
  (t) => [index("exp_adjuntos_expediente").on(t.expedienteId)],
);

/** Un punto del recorrido cotizado, con su ubicación si se conoce. */
export type PuntoRuta = { nombre: string; latitud: number | null; longitud: number | null };

export type RutaCotizada = {
  rutaId: number | null;
  nombre: string;
  tramos: string[];
  // Los tramos con sus coordenadas al cotizar (las cotizaciones anteriores no los tienen).
  puntos?: PuntoRuta[];
  servicio: "NACIONAL" | "INTERNACIONAL";
  frontera: string | null;
  distanciaKm: number | null;
  especial: boolean;
};

/**
 * Recorrido que Operaciones propone para una ruta especial, antes de que Gerencia lo apruebe:
 * los ids de las localidades y cómo se ve (nombre, tramos y puntos) al proponerlo.
 */
export type RecorridoPropuesto = {
  datos: {
    origenId: number;
    destinoId: number;
    intermedioIds: number[];
    operacion: "PROPIA" | "SUBCONTRATADA" | "MIXTA";
    distanciaKm: number | null;
    transitoDias: number | null;
    paradas: number | null;
    /** Condiciones de pago con que la ruta es viable; vacía = todas. */
    condicionesPagoIds?: number[];
  };
  nombre: string;
  tramos: string[];
  puntos: PuntoRuta[];
  servicio: "NACIONAL" | "INTERNACIONAL";
  frontera: string | null;
  // El equipo y el flete también los define Operaciones: Comercial no los escribe.
  tipoVehiculoId: number;
  tipoVehiculoNombre: string;
  valorFlete: string;
};

export const cotizaciones = sqliteTable("exp_cotizaciones", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  expedienteId: integer("expediente_id").notNull().unique(),
  numero: text("numero").notNull().unique(),
  estado: text("estado", { enum: ["BORRADOR", "ENVIADA", "ACEPTADA"] }).notNull(),
  // Copia de la ruta y la tarifa con que se cotizó: un cambio de parámetros no la altera.
  ruta: text("ruta", { mode: "json" }).$type<RutaCotizada>().notNull(),
  tipoVehiculoId: integer("tipo_vehiculo_id").notNull(),
  tipoVehiculoNombre: text("tipo_vehiculo_nombre").notNull(),
  tarifaId: integer("tarifa_id"),
  valorPropuesto: text("valor_propuesto"),
  valorAjustado: text("valor_ajustado"),
  valorManual: integer("valor_manual", { mode: "boolean" }).notNull().default(false),
  aprobacionManual: text("aprobacion_manual", { enum: ["PENDIENTE", "APROBADO", "RECHAZADO"] }),
  aprobacionManualPor: integer("aprobacion_manual_por"),
  aprobacionManualEn: text("aprobacion_manual_en"),
  aprobacionManualNota: text("aprobacion_manual_nota"),
  // Ruta especial: Operaciones propone el recorrido y Gerencia lo aprueba o lo devuelve.
  recorridoPropuesto: text("recorrido_propuesto", { mode: "json" }).$type<RecorridoPropuesto>(),
  recorridoPropuestoPor: integer("recorrido_propuesto_por"),
  recorridoPropuestoEn: text("recorrido_propuesto_en"),
  recorridoDevueltoNota: text("recorrido_devuelto_nota"),
  recorridoDevueltoPor: integer("recorrido_devuelto_por"),
  recorridoDevueltoEn: text("recorrido_devuelto_en"),
  ivaPorcentaje: text("iva_porcentaje"),
  subtotal: text("subtotal"),
  iva: text("iva"),
  total: text("total"),
  vigenciaDias: integer("vigencia_dias"),
  // Condición de pago del catálogo; formaPago guarda su nombre como se ofreció.
  condicionPagoId: integer("condicion_pago_id"),
  formaPago: text("forma_pago"),
  recargoPorcentaje: text("recargo_porcentaje"),
  recargo: text("recargo"),
  // Por qué la forma de pago necesita la aprobación de Gerencia (null = está dentro de lo autorizado).
  excepcionPago: text("excepcion_pago"),
  transitoDias: integer("transito_dias"),
  creadoPor: integer("creado_por").notNull(),
  creadoEn: text("creado_en").notNull(),
  actualizadoEn: text("actualizado_en").notNull(),
  enviadaPor: integer("enviada_por"),
  enviadaEn: text("enviada_en"),
  aceptadaPor: integer("aceptada_por"),
  aceptadaEn: text("aceptada_en"),
});

export const cotizacionLineas = sqliteTable("exp_cotizacion_lineas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cotizacionId: integer("cotizacion_id").notNull(),
  descripcion: text("descripcion").notNull(),
  cantidad: text("cantidad").notNull(),
  valorUnitario: text("valor_unitario").notNull(),
  total: text("total").notNull(),
  orden: integer("orden").notNull(),
});

export type ResultadoVerificacion = "CUMPLE" | "POR_CONFIRMAR" | "NO_CUMPLE";

export const asignaciones = sqliteTable("exp_asignaciones", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  expedienteId: integer("expediente_id").notNull().unique(),
  unidadId: integer("unidad_id").notNull(),
  choferId: integer("chofer_id").notNull(),
  // Conductor auxiliar: obligatorio cuando el tránsito supera las horas de la regla (R28).
  auxiliarId: integer("auxiliar_id"),
  resultadoUnidad: text("resultado_unidad").$type<ResultadoVerificacion>().notNull(),
  resultadoChofer: text("resultado_chofer").$type<ResultadoVerificacion>().notNull(),
  resultadoAuxiliar: text("resultado_auxiliar").$type<ResultadoVerificacion>(),
  // Lo que vio quien verificó: unidad, chofer y cada regla evaluada.
  detalle: text("detalle", { mode: "json" }).notNull(),
  verificadoPor: integer("verificado_por").notNull(),
  verificadoEn: text("verificado_en").notNull(),
});
