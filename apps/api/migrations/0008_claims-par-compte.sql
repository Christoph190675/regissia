CREATE TABLE "user_role_claim" (
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"claim" text NOT NULL,
	CONSTRAINT "user_role_claim_user_id_role_claim_pk" PRIMARY KEY("user_id","role","claim")
);
--> statement-breakpoint
ALTER TABLE "user_role_claim" ADD CONSTRAINT "user_role_claim_user_id_role_user_role_user_id_role_fk" FOREIGN KEY ("user_id","role") REFERENCES "public"."user_role"("user_id","role") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "user_role_claim" ADD CONSTRAINT "user_role_claim_role_claim_role_claim_role_claim_fk" FOREIGN KEY ("role","claim") REFERENCES "public"."role_claim"("role","claim") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "user_role_claim_role_claim_index" ON "user_role_claim" USING btree ("role","claim");--> statement-breakpoint
ALTER TABLE "role" DROP COLUMN "is_invited_default";--> statement-breakpoint
-- Les comptes existants gardent tous les claims de leurs rôles.
INSERT INTO "user_role_claim" ("user_id", "role", "claim")
SELECT "user_role"."user_id", "user_role"."role", "role_claim"."claim"
FROM "user_role" JOIN "role_claim" ON "role_claim"."role" = "user_role"."role";--> statement-breakpoint
INSERT INTO "role" ("name", "label", "feature", "is_default") VALUES ('ADMIN', 'Administrateur', NULL, true);--> statement-breakpoint
-- Le plus ancien compte de chaque organisation est celui qui l'a créée.
INSERT INTO "user_role" ("user_id", "role")
SELECT DISTINCT ON ("organization_id") "id", 'ADMIN' FROM "user" ORDER BY "organization_id", "created_at", "id";
