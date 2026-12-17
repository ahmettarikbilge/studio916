CREATE TABLE IF NOT EXISTS `guestbook_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`author` text NOT NULL,
	`message` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `guestbook_created` ON `guestbook_notes` (`created`);
