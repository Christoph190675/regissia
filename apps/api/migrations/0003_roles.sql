CREATE TABLE "claim" (
	"name" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role" (
	"name" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"feature" text,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_claim" (
	"role" text NOT NULL,
	"claim" text NOT NULL,
	CONSTRAINT "role_claim_role_claim_pk" PRIMARY KEY("role","claim")
);
--> statement-breakpoint
CREATE TABLE "user_role" (
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "user_role_user_id_role_pk" PRIMARY KEY("user_id","role")
);
--> statement-breakpoint
ALTER TABLE "security_event" ADD COLUMN "actor_id" uuid;--> statement-breakpoint
ALTER TABLE "role_claim" ADD CONSTRAINT "role_claim_role_role_name_fk" FOREIGN KEY ("role") REFERENCES "public"."role"("name") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "role_claim" ADD CONSTRAINT "role_claim_claim_claim_name_fk" FOREIGN KEY ("claim") REFERENCES "public"."claim"("name") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "user_role" ADD CONSTRAINT "user_role_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_role" ADD CONSTRAINT "user_role_role_role_name_fk" FOREIGN KEY ("role") REFERENCES "public"."role"("name") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "user_role_role_index" ON "user_role" USING btree ("role");--> statement-breakpoint
ALTER TABLE "security_event" ADD CONSTRAINT "security_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "security_event_actor_id_index" ON "security_event" USING btree ("actor_id");