ALTER TABLE `guestbook_notes` ADD `likes` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `guestbook_notes` ADD `parent_id` text DEFAULT '' NOT NULL;
