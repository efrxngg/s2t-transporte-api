ALTER TABLE `par_localidades` ADD `tipo` text DEFAULT 'CIUDAD' NOT NULL;--> statement-breakpoint
ALTER TABLE `par_rutas` ADD `intermedio_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
-- Pasos de frontera de Ecuador con Colombia y Perú: son paradas de las rutas internacionales.
INSERT INTO `par_localidades` (`ciudad`, `provincia`, `pais`, `tipo`) VALUES
	('Rumichaca', 'Carchi', 'Ecuador', 'FRONTERA'),
	('San Miguel', 'Sucumbíos', 'Ecuador', 'FRONTERA'),
	('Huaquillas – Aguas Verdes', 'El Oro', 'Ecuador', 'FRONTERA'),
	('Macará – La Tina', 'Loja', 'Ecuador', 'FRONTERA');
--> statement-breakpoint
-- Las paradas intermedias de las rutas existentes se enlazan por nombre, en su orden;
-- las que no están en el catálogo se pierden al volver a guardar la ruta.
UPDATE `par_rutas` SET `intermedio_ids` = (
	SELECT json_group_array(`id`) FROM (
		SELECT l.`id` FROM json_each(`par_rutas`.`tramos`) j
		JOIN `par_localidades` l ON l.`ciudad` = j.`value`
		WHERE j.`key` > 0 AND j.`key` < json_array_length(`par_rutas`.`tramos`) - 1
		ORDER BY j.`key`
	)
);
