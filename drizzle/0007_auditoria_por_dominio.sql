CREATE TABLE `exp_auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`usuario_id` integer NOT NULL,
	`rol` text,
	`accion` text NOT NULL,
	`entidad` text NOT NULL,
	`entidad_id` text NOT NULL,
	`antes` text,
	`despues` text,
	`fecha` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `exp_auditoria_fecha` ON `exp_auditoria` (`fecha`);--> statement-breakpoint
CREATE INDEX `exp_auditoria_usuario` ON `exp_auditoria` (`usuario_id`);--> statement-breakpoint
CREATE INDEX `exp_auditoria_entidad` ON `exp_auditoria` (`entidad`,`entidad_id`);--> statement-breakpoint
CREATE TABLE `par_auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`usuario_id` integer NOT NULL,
	`rol` text,
	`accion` text NOT NULL,
	`entidad` text NOT NULL,
	`entidad_id` text NOT NULL,
	`antes` text,
	`despues` text,
	`fecha` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `par_auditoria_fecha` ON `par_auditoria` (`fecha`);--> statement-breakpoint
CREATE INDEX `par_auditoria_usuario` ON `par_auditoria` (`usuario_id`);--> statement-breakpoint
CREATE INDEX `par_auditoria_entidad` ON `par_auditoria` (`entidad`,`entidad_id`);--> statement-breakpoint
-- La auditoría de la tabla única pasa a la de su dominio, conservando ids y fechas.
INSERT INTO `exp_auditoria` (`id`, `usuario_id`, `rol`, `accion`, `entidad`, `entidad_id`, `antes`, `despues`, `fecha`)
	SELECT `id`, `usuario_id`, `rol`, `accion`, `entidad`, `entidad_id`, `valor_anterior`, `valor_nuevo`, `fecha`
	FROM `aud_auditoria` WHERE `entidad` IN ('expediente', 'cliente');
--> statement-breakpoint
INSERT INTO `par_auditoria` (`id`, `usuario_id`, `rol`, `accion`, `entidad`, `entidad_id`, `antes`, `despues`, `fecha`)
	SELECT `id`, `usuario_id`, `rol`, `accion`, `entidad`, `entidad_id`, `valor_anterior`, `valor_nuevo`, `fecha`
	FROM `aud_auditoria` WHERE `entidad` NOT IN ('expediente', 'cliente');
--> statement-breakpoint
-- La GERENCIA de una base ya creada también administra la parametrización operativa.
INSERT OR IGNORE INTO `par_rol_permisos` (`rol_id`, `permiso`)
	SELECT `id`, 'param.operacion.editar' FROM `par_roles` WHERE `codigo` = 'GERENCIA';
