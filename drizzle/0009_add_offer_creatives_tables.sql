CREATE TABLE `offer_creatives` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`offer_id` integer NOT NULL,
	`kind` text DEFAULT 'imagem' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`body_text` text DEFAULT '' NOT NULL,
	`media_url` text,
	`thumb_url` text,
	`source_url` text,
	`source` text DEFAULT 'biblioteca_meta' NOT NULL,
	`started_label` text DEFAULT '' NOT NULL,
	`download_allowed` integer DEFAULT 0 NOT NULL,
	`observed_at` text DEFAULT '2026-12-06' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `creative_fetches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`offer_id` integer NOT NULL,
	`status` text DEFAULT 'solicitado' NOT NULL,
	`summary` text,
	`requested_at` text NOT NULL,
	`finished_at` text,
	`created_at` integer NOT NULL
);
