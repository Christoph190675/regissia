CREATE TABLE "assistant_competence" (
	"organization_id" uuid NOT NULL,
	"assistant_id" uuid NOT NULL,
	"competence_id" uuid NOT NULL,
	CONSTRAINT "assistant_competence_assistant_id_competence_id_pk" PRIMARY KEY("assistant_id","competence_id")
);
--> statement-breakpoint
CREATE TABLE "competence" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"activity" text NOT NULL,
	"audience" text NOT NULL,
	"checks" text NOT NULL,
	"limits" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competence_organization_id_id_unique" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "assistant_competence" ADD CONSTRAINT "assistant_competence_assistant_fk" FOREIGN KEY ("organization_id","assistant_id") REFERENCES "public"."assistant"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_competence" ADD CONSTRAINT "assistant_competence_competence_fk" FOREIGN KEY ("organization_id","competence_id") REFERENCES "public"."competence"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competence" ADD CONSTRAINT "competence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_competence_organization_id_competence_id_index" ON "assistant_competence" USING btree ("organization_id","competence_id");--> statement-breakpoint
CREATE UNIQUE INDEX "competence_name_unique" ON "competence" USING btree ("organization_id",lower("name"));--> statement-breakpoint
-- La mission de chaque assistant devient sa première compétence, corrections à la main comprises.
-- Un nom déjà pris dans l'organisation reçoit le premier numéro libre, en 60 caractères au maximum.
DO $$
DECLARE
	source record;
	free_name text;
	copy integer;
	created uuid;
BEGIN
	FOR source IN SELECT * FROM "assistant" ORDER BY "created_at", "id" LOOP
		free_name := source.name;
		copy := 1;
		WHILE EXISTS (SELECT 1 FROM "competence" WHERE "organization_id" = source.organization_id AND lower("name") = lower(free_name)) LOOP
			copy := copy + 1;
			free_name := rtrim(left(source.name, 60 - length(' (' || copy || ')'))) || ' (' || copy || ')';
		END LOOP;
		INSERT INTO "competence" ("organization_id", "name", "description", "activity", "audience", "checks", "limits")
		VALUES (
			source.organization_id,
			free_name,
			source.answer_when,
			coalesce(source.mission, concat_ws(E'\n\n',
				E'Quand utiliser cet assistant :\n' || source.answer_when,
				E'Ce qu’il faut faire :\n' || source.answer_task,
				E'Le résultat attendu et comment le choisir :\n' || source.answer_result,
				E'Où chercher les informations :\n' || source.answer_sources,
				E'Où ranger les résultats :\n' || source.answer_storage,
				E'Ce qui est remis à la fin :\n' || source.answer_delivery
			)),
			'', '', ''
		)
		RETURNING "id" INTO created;
		INSERT INTO "assistant_competence" ("organization_id", "assistant_id", "competence_id")
		VALUES (source.organization_id, source.id, created);
	END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_when";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_task";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_result";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_sources";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_storage";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "answer_delivery";--> statement-breakpoint
ALTER TABLE "assistant" DROP COLUMN "mission";