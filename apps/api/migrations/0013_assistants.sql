CREATE TABLE "assistant" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connector_id" uuid,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"answer_when" text NOT NULL,
	"answer_task" text NOT NULL,
	"answer_result" text NOT NULL,
	"answer_sources" text NOT NULL,
	"answer_storage" text NOT NULL,
	"answer_delivery" text NOT NULL,
	"mission" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_organization_id_id_unique" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "assistant_upload" (
	"organization_id" uuid NOT NULL,
	"assistant_id" uuid NOT NULL,
	"connector_id" uuid NOT NULL,
	"remote_id" text NOT NULL,
	"remote_version" text NOT NULL,
	"skill_name" text NOT NULL,
	"fingerprint" text NOT NULL,
	"uploaded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "assistant_upload_assistant_id_connector_id_pk" PRIMARY KEY("assistant_id","connector_id")
);
--> statement-breakpoint
CREATE TABLE "connector" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"model_label" text NOT NULL,
	"encrypted_key" "bytea" NOT NULL,
	"key_hint" text NOT NULL,
	"status" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connector_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "connector_provider" CHECK ("connector"."provider" in ('anthropic', 'openai')),
	CONSTRAINT "connector_status" CHECK ("connector"."status" in ('connected', 'to_check'))
);
--> statement-breakpoint
CREATE TABLE "run" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"assistant_id" uuid NOT NULL,
	"user_id" uuid,
	"connector_name" text NOT NULL,
	"provider" text NOT NULL,
	"model_label" text NOT NULL,
	"request" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"failure" text,
	"answer" text,
	"files_skipped" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "run_organization_id_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "run_status" CHECK ("run"."status" in ('running', 'done', 'failed')),
	CONSTRAINT "run_failure" CHECK (("run"."status" = 'failed') = ("run"."failure" is not null)),
	CONSTRAINT "run_finished" CHECK (("run"."status" = 'running') = ("run"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "run_file" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"size" integer NOT NULL,
	"content" "bytea" NOT NULL,
	CONSTRAINT "run_file_kind" CHECK ("run_file"."kind" in ('input', 'output'))
);
--> statement-breakpoint
ALTER TABLE "assistant" ADD CONSTRAINT "assistant_workspace_fk" FOREIGN KEY ("organization_id","workspace_id") REFERENCES "public"."workspace"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant" ADD CONSTRAINT "assistant_connector_fk" FOREIGN KEY ("organization_id","connector_id") REFERENCES "public"."connector"("organization_id","id") ON DELETE set null ("connector_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_upload" ADD CONSTRAINT "assistant_upload_assistant_fk" FOREIGN KEY ("organization_id","assistant_id") REFERENCES "public"."assistant"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_upload" ADD CONSTRAINT "assistant_upload_connector_fk" FOREIGN KEY ("organization_id","connector_id") REFERENCES "public"."connector"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector" ADD CONSTRAINT "connector_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run" ADD CONSTRAINT "run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run" ADD CONSTRAINT "run_assistant_fk" FOREIGN KEY ("organization_id","assistant_id") REFERENCES "public"."assistant"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_file" ADD CONSTRAINT "run_file_run_fk" FOREIGN KEY ("organization_id","run_id") REFERENCES "public"."run"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_organization_id_connector_id_index" ON "assistant" USING btree ("organization_id","connector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_name_unique" ON "assistant" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "assistant_upload_organization_id_connector_id_index" ON "assistant_upload" USING btree ("organization_id","connector_id");--> statement-breakpoint
CREATE UNIQUE INDEX "connector_name_unique" ON "connector" USING btree ("organization_id",lower("name"));--> statement-breakpoint
CREATE INDEX "run_assistant_id_created_at_index" ON "run" USING btree ("assistant_id","created_at");--> statement-breakpoint
CREATE INDEX "run_user_id_index" ON "run" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "run_running_index" ON "run" USING btree ("organization_id") WHERE "run"."status" = 'running';--> statement-breakpoint
CREATE INDEX "run_file_run_id_index" ON "run_file" USING btree ("run_id");