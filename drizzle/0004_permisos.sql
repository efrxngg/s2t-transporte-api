ALTER TABLE `par_permisos` ADD `sistema` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `actualizado_por` integer;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `actualizado_en` text;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `activo` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `motivo_estado` text;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `estado_cambiado_por` integer;--> statement-breakpoint
ALTER TABLE `par_permisos` ADD `estado_cambiado_en` text;--> statement-breakpoint
-- Todos los permisos que había hasta ahora son los del catálogo del sistema.
UPDATE `par_permisos` SET `sistema` = 1;
