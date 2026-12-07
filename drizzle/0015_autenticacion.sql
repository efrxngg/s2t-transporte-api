CREATE TABLE `par_tokens_refresco` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hash` text NOT NULL,
	`familia` text NOT NULL,
	`usuario_id` integer NOT NULL,
	`rol` text NOT NULL,
	`creado_en` integer NOT NULL,
	`expira_en` integer NOT NULL,
	`usado_en` integer,
	`revocado_en` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `par_tokens_refresco_hash_unique` ON `par_tokens_refresco` (`hash`);--> statement-breakpoint
CREATE INDEX `par_tokens_refresco_familia` ON `par_tokens_refresco` (`familia`);--> statement-breakpoint
CREATE INDEX `par_tokens_refresco_usuario` ON `par_tokens_refresco` (`usuario_id`);--> statement-breakpoint
ALTER TABLE `par_usuarios` ADD `clave_hash` text;