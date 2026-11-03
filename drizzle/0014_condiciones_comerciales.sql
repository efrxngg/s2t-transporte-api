CREATE TABLE `par_ajustes` (
	`clave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL,
	`actualizado_por` integer,
	`actualizado_en` text
);
--> statement-breakpoint
CREATE TABLE `par_condiciones_pago` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`dias` integer DEFAULT 0 NOT NULL,
	`recargo_porcentaje` text,
	`codigo_sri` text,
	`actualizado_por` integer,
	`actualizado_en` text,
	`activo` integer DEFAULT true NOT NULL,
	`motivo_estado` text,
	`estado_cambiado_por` integer,
	`estado_cambiado_en` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_condiciones_pago_nombre_unique` ON `par_condiciones_pago` (`nombre`);--> statement-breakpoint
ALTER TABLE `exp_clientes` ADD `condiciones_pago_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `exp_cotizaciones` ADD `condicion_pago_id` integer;--> statement-breakpoint
ALTER TABLE `exp_cotizaciones` ADD `recargo_porcentaje` text;--> statement-breakpoint
ALTER TABLE `exp_cotizaciones` ADD `recargo` text;--> statement-breakpoint
ALTER TABLE `exp_cotizaciones` ADD `excepcion_pago` text;--> statement-breakpoint
ALTER TABLE `par_rutas` ADD `condiciones_pago_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
-- Condiciones de pago de partida (las que se sugerían en la cotización). El código del SRI 20 es
-- «otros con utilización del sistema financiero», el de la factura 834.
INSERT INTO `par_condiciones_pago` (`nombre`, `dias`, `codigo_sri`) VALUES
	('Contado', 0, '20'),
	('Crédito 15 días', 15, '20'),
	('Crédito 30 días', 30, '20'),
	('50 % anticipo y 50 % contra entrega', 0, '20');
--> statement-breakpoint
INSERT INTO `par_ajustes` (`clave`, `valor`) VALUES ('oferta.vigencia_por_defecto', '15'), ('oferta.vigencia_maxima', '30');
--> statement-breakpoint
-- Los clientes que ya existen conservan lo que se les ofrecía: quedan con el crédito autorizado.
UPDATE `exp_clientes` SET `condiciones_pago_ids` = (SELECT json_group_array(`id`) FROM `par_condiciones_pago` WHERE `dias` > 0);
--> statement-breakpoint
-- Las cotizaciones guardadas enlazan su forma de pago escrita con la del catálogo, si coincide.
UPDATE `exp_cotizaciones` SET `condicion_pago_id` = (
	SELECT c.`id` FROM `par_condiciones_pago` c WHERE lower(c.`nombre`) = lower(trim(`exp_cotizaciones`.`forma_pago`))
);
