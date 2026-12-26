ALTER TABLE "workspace" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "icon" text DEFAULT 'folder' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "color" text DEFAULT 'plum' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "answer_identity" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "answer_audience" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "answer_priority" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "instructions" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "instructions_base" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_instructions_base" CHECK (("workspace"."instructions" is null) = ("workspace"."instructions_base" is null));