ALTER TABLE `par_clases_carga` ADD `actualizado_por` integer;--> statement-breakpoint
ALTER TABLE `par_clases_carga` ADD `actualizado_en` text;--> statement-breakpoint
ALTER TABLE `par_clases_carga` ADD `activo` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `par_clases_carga` ADD `motivo_estado` text;--> statement-breakpoint
ALTER TABLE `par_clases_carga` ADD `estado_cambiado_por` integer;--> statement-breakpoint
ALTER TABLE `par_clases_carga` ADD `estado_cambiado_en` text;