ALTER TABLE `exp_solicitudes` ADD `origen_latitud` real;--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `origen_longitud` real;--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `destino_latitud` real;--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `destino_longitud` real;--> statement-breakpoint
-- Las solicitudes con localidades del catálogo toman sus coordenadas actuales; las ciudades
-- escritas antes de este cambio quedan sin ubicación.
UPDATE `exp_solicitudes` SET
	`origen_latitud` = (SELECT l.`latitud` FROM `par_localidades` l WHERE l.`id` = `exp_solicitudes`.`origen_id`),
	`origen_longitud` = (SELECT l.`longitud` FROM `par_localidades` l WHERE l.`id` = `exp_solicitudes`.`origen_id`),
	`destino_latitud` = (SELECT l.`latitud` FROM `par_localidades` l WHERE l.`id` = `exp_solicitudes`.`destino_id`),
	`destino_longitud` = (SELECT l.`longitud` FROM `par_localidades` l WHERE l.`id` = `exp_solicitudes`.`destino_id`);
