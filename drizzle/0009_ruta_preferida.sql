ALTER TABLE `par_rutas` ADD `preferida` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- La ruta activa más antigua de cada origen y destino era la que se sugería: queda como preferida.
UPDATE `par_rutas` SET `preferida` = true
WHERE `activo` = true AND `id` = (
	SELECT MIN(r.`id`) FROM `par_rutas` r
	WHERE r.`activo` = true AND r.`origen_id` = `par_rutas`.`origen_id` AND r.`destino_id` = `par_rutas`.`destino_id`
);
