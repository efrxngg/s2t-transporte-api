CREATE TABLE `exp_cliente_documentos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`cliente_id` integer NOT NULL,
	`tipo_documento_id` integer NOT NULL,
	`numero` text,
	`vence` text,
	`archivo_clave` text,
	`archivo_nombre` text,
	`archivo_mime` text,
	`archivo_tamano` integer,
	`archivo_subido_por` integer,
	`archivo_subido_en` text,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exp_cliente_documentos_tipo` ON `exp_cliente_documentos` (`cliente_id`,`tipo_documento_id`);--> statement-breakpoint
CREATE TABLE `par_fotos_unidad` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`unidad_id` integer NOT NULL,
	`nombre` text NOT NULL,
	`mime` text NOT NULL,
	`tamano` integer NOT NULL,
	`clave` text NOT NULL,
	`subido_por` integer NOT NULL,
	`subido_en` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `par_fotos_unidad_unidad` ON `par_fotos_unidad` (`unidad_id`);--> statement-breakpoint
ALTER TABLE `exp_asignaciones` ADD `auxiliar_id` integer;--> statement-breakpoint
ALTER TABLE `exp_asignaciones` ADD `resultado_auxiliar` text;--> statement-breakpoint
ALTER TABLE `exp_clientes` ADD `registrado_por` integer;--> statement-breakpoint
ALTER TABLE `exp_clientes` ADD `registrado_en` text;--> statement-breakpoint
ALTER TABLE `exp_clientes` ADD `actualizado_por` integer;--> statement-breakpoint
ALTER TABLE `exp_clientes` ADD `actualizado_en` text;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `licencia_pais` text;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `tipo_documento` text DEFAULT 'CEDULA' NOT NULL;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `fecha_nacimiento` text;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `direccion` text;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `telefono` text;--> statement-breakpoint
ALTER TABLE `par_choferes` ADD `correo` text;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_clave` text;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_nombre` text;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_mime` text;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_tamano` integer;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_subido_por` integer;--> statement-breakpoint
ALTER TABLE `par_documentos` ADD `archivo_subido_en` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `modelo` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `color` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `vin` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `pais_matricula` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `remolque_marca` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `remolque_tipo` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `remolque_anio` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `remolque_pais` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `remolque_habilitacion` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `contenedor_numero` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `contenedor_tipo` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `contenedor_tara_kg` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `contenedor_capacidad` text;--> statement-breakpoint
ALTER TABLE `par_unidades` ADD `contenedor_sello` text;