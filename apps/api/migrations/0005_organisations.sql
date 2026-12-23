CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
-- Chaque compte déjà créé reçoit sa propre organisation : la valeur par défaut,
-- calculée pour chaque ligne, sert d'identifiant puis disparaît.
ALTER TABLE "user" ADD COLUMN "organization_id" uuid DEFAULT uuidv7() NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "organization_id" DROP DEFAULT;--> statement-breakpoint
INSERT INTO "organization" ("id", "name") SELECT "organization_id", 'Organisation de ' || "name" FROM "user";--> statement-breakpoint
CREATE UNIQUE INDEX "organization_regissia_unique" ON "organization" USING btree (lower("name")) WHERE lower("organization"."name") = 'regissia';--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_organization_id_index" ON "user" USING btree ("organization_id");