CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`status` text NOT NULL,
	`details` text NOT NULL,
	`feedback` text DEFAULT '' NOT NULL,
	`created` integer NOT NULL,
	`bytes` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `published` ON `projects` (`status`);--> statement-breakpoint
CREATE INDEX `student` ON `projects` (`owner`);--> statement-breakpoint
CREATE TABLE `settings` (
	`name` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
