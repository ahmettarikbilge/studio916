CREATE TABLE `student_spaces` (
	`number` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`digest` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_spaces_owner_unique` ON `student_spaces` (`owner`);