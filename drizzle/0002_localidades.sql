CREATE TABLE `par_localidades` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ciudad` text NOT NULL,
	`provincia` text NOT NULL,
	`pais` text NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_localidades_lugar` ON `par_localidades` (`ciudad`,`provincia`,`pais`);--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `origen_id` integer;--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `destino_id` integer;--> statement-breakpoint
ALTER TABLE `exp_solicitudes` ADD `direccion_entrega` text;--> statement-breakpoint
ALTER TABLE `par_rutas` ADD `origen_id` integer;--> statement-breakpoint
ALTER TABLE `par_rutas` ADD `destino_id` integer;--> statement-breakpoint
-- Catálogo base de localidades: principales ciudades y pasos de frontera de Ecuador, Colombia y Perú.
-- Gerencia lo amplía desde Parametrización.
INSERT INTO `par_localidades` (`ciudad`, `provincia`, `pais`) VALUES
	('Ambato', 'Tungurahua', 'Ecuador'),
	('Babahoyo', 'Los Ríos', 'Ecuador'),
	('Cuenca', 'Azuay', 'Ecuador'),
	('Durán', 'Guayas', 'Ecuador'),
	('Esmeraldas', 'Esmeraldas', 'Ecuador'),
	('Guayaquil', 'Guayas', 'Ecuador'),
	('Huaquillas', 'El Oro', 'Ecuador'),
	('Ibarra', 'Imbabura', 'Ecuador'),
	('Lago Agrio', 'Sucumbíos', 'Ecuador'),
	('Latacunga', 'Cotopaxi', 'Ecuador'),
	('Loja', 'Loja', 'Ecuador'),
	('Machala', 'El Oro', 'Ecuador'),
	('Manta', 'Manabí', 'Ecuador'),
	('Portoviejo', 'Manabí', 'Ecuador'),
	('Posorja', 'Guayas', 'Ecuador'),
	('Quevedo', 'Los Ríos', 'Ecuador'),
	('Quito', 'Pichincha', 'Ecuador'),
	('Riobamba', 'Chimborazo', 'Ecuador'),
	('Santo Domingo', 'Santo Domingo de los Tsáchilas', 'Ecuador'),
	('Tulcán', 'Carchi', 'Ecuador'),
	('Barranquilla', 'Atlántico', 'Colombia'),
	('Bogotá', 'Cundinamarca', 'Colombia'),
	('Buenaventura', 'Valle del Cauca', 'Colombia'),
	('Cali', 'Valle del Cauca', 'Colombia'),
	('Cartagena', 'Bolívar', 'Colombia'),
	('Ipiales', 'Nariño', 'Colombia'),
	('Medellín', 'Antioquia', 'Colombia'),
	('Pasto', 'Nariño', 'Colombia'),
	('Pereira', 'Risaralda', 'Colombia'),
	('Popayán', 'Cauca', 'Colombia'),
	('Callao', 'Callao', 'Perú'),
	('Chiclayo', 'Lambayeque', 'Perú'),
	('Lima', 'Lima', 'Perú'),
	('Piura', 'Piura', 'Perú'),
	('Trujillo', 'La Libertad', 'Perú'),
	('Tumbes', 'Tumbes', 'Perú');
--> statement-breakpoint
-- Las rutas y solicitudes existentes se enlazan con su localidad por el nombre de la ciudad
-- («Manta» o «Manta, Ecuador»); las que no coinciden quedan como no catalogadas.
UPDATE `par_rutas` SET
	`origen_id` = (SELECT l.`id` FROM `par_localidades` l WHERE l.`ciudad` = `par_rutas`.`origen` OR l.`ciudad` || ', ' || l.`pais` = `par_rutas`.`origen` LIMIT 1),
	`destino_id` = (SELECT l.`id` FROM `par_localidades` l WHERE l.`ciudad` = `par_rutas`.`destino` OR l.`ciudad` || ', ' || l.`pais` = `par_rutas`.`destino` LIMIT 1);
--> statement-breakpoint
UPDATE `exp_solicitudes` SET
	`origen_id` = (SELECT l.`id` FROM `par_localidades` l WHERE l.`ciudad` = `exp_solicitudes`.`origen` OR l.`ciudad` || ', ' || l.`pais` = `exp_solicitudes`.`origen` LIMIT 1),
	`destino_id` = (SELECT l.`id` FROM `par_localidades` l WHERE l.`ciudad` = `exp_solicitudes`.`destino` OR l.`ciudad` || ', ' || l.`pais` = `exp_solicitudes`.`destino` LIMIT 1);
