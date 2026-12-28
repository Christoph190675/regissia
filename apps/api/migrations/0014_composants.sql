CREATE TABLE "component" (
	"organization_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"app" text NOT NULL,
	"company" text NOT NULL,
	"key_url" text NOT NULL,
	"hosts" text[] NOT NULL,
	"notice" text,
	"keeps_assistants" boolean NOT NULL,
	"source" text NOT NULL,
	"installed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "component_organization_id_slug_pk" PRIMARY KEY("organization_id","slug")
);
--> statement-breakpoint
ALTER TABLE "connector" DROP CONSTRAINT "connector_provider";--> statement-breakpoint
ALTER TABLE "connector" ADD COLUMN "provider_app" text;--> statement-breakpoint
UPDATE "connector" SET "provider_app" = CASE "provider" WHEN 'anthropic' THEN 'Claude' ELSE 'ChatGPT' END;--> statement-breakpoint
ALTER TABLE "connector" ALTER COLUMN "provider_app" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "connector" ADD COLUMN "accepted_hosts" text[];--> statement-breakpoint
ALTER TABLE "run" ADD COLUMN "provider_app" text;--> statement-breakpoint
ALTER TABLE "run" ADD COLUMN "provider_company" text;--> statement-breakpoint
UPDATE "run" SET "provider_app" = CASE "provider" WHEN 'anthropic' THEN 'Claude' ELSE 'ChatGPT' END, "provider_company" = CASE "provider" WHEN 'anthropic' THEN 'Anthropic' ELSE 'OpenAI' END;--> statement-breakpoint
ALTER TABLE "run" ALTER COLUMN "provider_app" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "run" ALTER COLUMN "provider_company" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "component" ADD CONSTRAINT "component_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;