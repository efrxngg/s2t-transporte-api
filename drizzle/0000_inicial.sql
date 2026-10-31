CREATE TABLE `exp_adjuntos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expediente_id` integer NOT NULL,
	`tipo` text NOT NULL,
	`nombre_archivo` text NOT NULL,
	`mime` text NOT NULL,
	`tamano` integer NOT NULL,
	`clave` text NOT NULL,
	`subido_por` integer NOT NULL,
	`subido_en` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `exp_adjuntos_expediente` ON `exp_adjuntos` (`expediente_id`);--> statement-breakpoint
CREATE TABLE `exp_asignaciones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expediente_id` integer NOT NULL,
	`unidad_id` integer NOT NULL,
	`chofer_id` integer NOT NULL,
	`resultado_unidad` text NOT NULL,
	`resultado_chofer` text NOT NULL,
	`detalle` text NOT NULL,
	`verificado_por` integer NOT NULL,
	`verificado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_asignaciones_expediente_id_unique` ON `exp_asignaciones` (`expediente_id`);--> statement-breakpoint
CREATE TABLE `exp_clientes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`razon_social` text NOT NULL,
	`identificacion` text NOT NULL,
	`direccion` text,
	`contacto` text,
	`telefono` text,
	`correo` text,
	`estado` text NOT NULL,
	`creado_por` integer,
	`creado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_clientes_identificacion_unique` ON `exp_clientes` (`identificacion`);--> statement-breakpoint
CREATE TABLE `exp_cotizacion_lineas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`cotizacion_id` integer NOT NULL,
	`descripcion` text NOT NULL,
	`cantidad` text NOT NULL,
	`valor_unitario` text NOT NULL,
	`total` text NOT NULL,
	`orden` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exp_cotizaciones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expediente_id` integer NOT NULL,
	`numero` text NOT NULL,
	`estado` text NOT NULL,
	`ruta` text NOT NULL,
	`tipo_vehiculo_id` integer NOT NULL,
	`tipo_vehiculo_nombre` text NOT NULL,
	`tarifa_id` integer,
	`valor_propuesto` text,
	`valor_ajustado` text,
	`valor_manual` integer DEFAULT false NOT NULL,
	`aprobacion_manual` text,
	`aprobacion_manual_por` integer,
	`aprobacion_manual_en` text,
	`aprobacion_manual_nota` text,
	`iva_porcentaje` text,
	`subtotal` text,
	`iva` text,
	`total` text,
	`vigencia_dias` integer,
	`forma_pago` text,
	`transito_dias` integer,
	`creado_por` integer NOT NULL,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL,
	`enviada_por` integer,
	`enviada_en` text,
	`aceptada_por` integer,
	`aceptada_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_cotizaciones_expediente_id_unique` ON `exp_cotizaciones` (`expediente_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exp_cotizaciones_numero_unique` ON `exp_cotizaciones` (`numero`);--> statement-breakpoint
CREATE TABLE `exp_expedientes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`numero` text NOT NULL,
	`estado` text NOT NULL,
	`abierto_en` text NOT NULL,
	`creado_por` integer NOT NULL,
	`motivo_rechazo` text,
	`decidido_por` integer,
	`decidido_en` text,
	`actualizado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_expedientes_numero_unique` ON `exp_expedientes` (`numero`);--> statement-breakpoint
CREATE INDEX `exp_expedientes_estado` ON `exp_expedientes` (`estado`);--> statement-breakpoint
CREATE INDEX `exp_expedientes_creador` ON `exp_expedientes` (`creado_por`);--> statement-breakpoint
CREATE TABLE `exp_secuencias` (
	`clave` text PRIMARY KEY NOT NULL,
	`ultimo` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `exp_solicitudes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expediente_id` integer NOT NULL,
	`cliente_id` integer NOT NULL,
	`canal` text NOT NULL,
	`servicio` text NOT NULL,
	`origen` text NOT NULL,
	`destino` text NOT NULL,
	`exportador` text,
	`direccion_cargue` text,
	`fecha_cargue` text NOT NULL,
	`tipo_carga` text NOT NULL,
	`clase_carga` text NOT NULL,
	`peso_kg` text NOT NULL,
	`volumen_m3` text NOT NULL,
	`bultos` text,
	`valor_mercancia` text,
	`requiere_custodia` integer DEFAULT false NOT NULL,
	`condiciones` text,
	`actualizado_por` integer,
	`actualizado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_solicitudes_expediente_id_unique` ON `exp_solicitudes` (`expediente_id`);--> statement-breakpoint
CREATE TABLE `par_choferes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`documento` text NOT NULL,
	`nacionalidad` text,
	`licencia_numero` text,
	`licencia_categoria` text,
	`experiencia_anios` integer,
	`transportista_id` integer NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_choferes_documento` ON `par_choferes` (`documento`);--> statement-breakpoint
CREATE TABLE `par_clases_carga` (
	`codigo` text PRIMARY KEY NOT NULL,
	`nombre` text NOT NULL,
	`orden` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `par_documentos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tipo_documento_id` integer NOT NULL,
	`unidad_id` integer,
	`chofer_id` integer,
	`transportista_id` integer,
	`numero` text,
	`vence` text,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE INDEX `par_documentos_unidad` ON `par_documentos` (`unidad_id`);--> statement-breakpoint
CREATE INDEX `par_documentos_chofer` ON `par_documentos` (`chofer_id`);--> statement-breakpoint
CREATE INDEX `par_documentos_transportista` ON `par_documentos` (`transportista_id`);--> statement-breakpoint
CREATE TABLE `par_impuestos` (
	`servicio` text PRIMARY KEY NOT NULL,
	`porcentaje` text,
	`vigente_desde` text NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_permisos` (
	`codigo` text PRIMARY KEY NOT NULL,
	`modulo` text NOT NULL,
	`accion` text NOT NULL,
	`descripcion` text NOT NULL,
	`orden` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `par_reglas_chofer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tipo_vehiculo_id` integer,
	`clase_carga` text,
	`licencia_minima` text NOT NULL,
	`experiencia_minima_anios` integer,
	`documentos_requeridos` text NOT NULL,
	`auxiliar_desde_horas` integer,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_rol_permisos` (
	`rol_id` integer NOT NULL,
	`permiso` text NOT NULL,
	PRIMARY KEY(`rol_id`, `permiso`)
);
--> statement-breakpoint
CREATE TABLE `par_roles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`codigo` text NOT NULL,
	`nombre` text NOT NULL,
	`descripcion` text DEFAULT '' NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_roles_codigo_unique` ON `par_roles` (`codigo`);--> statement-breakpoint
CREATE TABLE `par_rutas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`origen` text NOT NULL,
	`destino` text NOT NULL,
	`tramos` text NOT NULL,
	`servicio` text NOT NULL,
	`frontera` text,
	`operacion` text DEFAULT 'PROPIA' NOT NULL,
	`distancia_km` integer,
	`transito_dias` integer,
	`paradas` integer,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_tarifa_historial` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tarifa_id` integer NOT NULL,
	`valor_anterior` text,
	`valor_nuevo` text NOT NULL,
	`vigencia_desde` text NOT NULL,
	`vigencia_hasta` text,
	`usuario_id` integer NOT NULL,
	`fecha` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `par_tarifas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ruta_id` integer NOT NULL,
	`tipo_vehiculo_id` integer NOT NULL,
	`valor` text NOT NULL,
	`vigencia_desde` text NOT NULL,
	`vigencia_hasta` text,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE INDEX `par_tarifas_ruta_tipo` ON `par_tarifas` (`ruta_id`,`tipo_vehiculo_id`);--> statement-breakpoint
CREATE TABLE `par_tipos_documento` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`codigo` text,
	`nombre` text NOT NULL,
	`aplica_a` text NOT NULL,
	`obligatorio` integer DEFAULT true NOT NULL,
	`solo_internacional` integer DEFAULT false NOT NULL,
	`con_vencimiento` integer DEFAULT true NOT NULL,
	`dias_alerta` integer DEFAULT 30 NOT NULL,
	`orden` integer DEFAULT 0 NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_tipos_documento_codigo_unique` ON `par_tipos_documento` (`codigo`);--> statement-breakpoint
CREATE TABLE `par_tipos_vehiculo` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`carroceria` text NOT NULL,
	`capacidad_kg` text,
	`volumen_m3` text,
	`clases_permitidas` text NOT NULL,
	`habilitable_internacional` integer DEFAULT false NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_transportistas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tipo` text NOT NULL,
	`razon_social` text NOT NULL,
	`ruc` text,
	`permiso_operacion` text,
	`poliza` text,
	`estado` text NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_unidades` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`placa_tracto` text NOT NULL,
	`placa_remolque` text,
	`marca` text,
	`anio` text,
	`tipo_vehiculo_id` integer,
	`transportista_id` integer NOT NULL,
	`capacidad_kg` text,
	`volumen_m3` text,
	`habilitacion_can` text,
	`gps` text,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_unidades_placa` ON `par_unidades` (`placa_tracto`);--> statement-breakpoint
CREATE TABLE `par_usuario_roles` (
	`usuario_id` integer NOT NULL,
	`rol_id` integer NOT NULL,
	PRIMARY KEY(`usuario_id`, `rol_id`)
);
--> statement-breakpoint
CREATE TABLE `par_usuarios` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`cedula` text NOT NULL,
	`correo` text NOT NULL,
	`cargo` text DEFAULT '' NOT NULL,
	`ultimo_acceso` text,
	`creado_en` text NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_usuarios_correo_unique` ON `par_usuarios` (`correo`);--> statement-breakpoint
CREATE TABLE `aud_auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`usuario_id` integer NOT NULL,
	`rol` text,
	`accion` text NOT NULL,
	`entidad` text NOT NULL,
	`entidad_id` text NOT NULL,
	`valor_anterior` text,
	`valor_nuevo` text,
	`fecha` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `aud_fecha` ON `aud_auditoria` (`fecha`);--> statement-breakpoint
CREATE INDEX `aud_usuario` ON `aud_auditoria` (`usuario_id`);