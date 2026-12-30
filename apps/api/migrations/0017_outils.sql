CREATE TABLE "assistant_tool" (
	"organization_id" uuid NOT NULL,
	"assistant_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"mode" text NOT NULL,
	CONSTRAINT "assistant_tool_assistant_id_tool_pk" PRIMARY KEY("assistant_id","tool"),
	CONSTRAINT "assistant_tool_mode" CHECK ("assistant_tool"."mode" in ('read', 'approve'))
);
--> statement-breakpoint
CREATE TABLE "organization_tool" (
	"organization_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_tool_organization_id_tool_pk" PRIMARY KEY("organization_id","tool")
);
--> statement-breakpoint
CREATE TABLE "run_action" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"tool_name" text NOT NULL,
	"action" text NOT NULL,
	"action_title" text NOT NULL,
	"changes" boolean NOT NULL,
	"content" json,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "run_action_status" CHECK ("run_action"."status" in ('waiting', 'running', 'done', 'failed', 'uncertain', 'refused', 'expired', 'cancelled')),
	CONSTRAINT "run_action_content" CHECK ("run_action"."changes" = ("run_action"."content" is not null))
);
--> statement-breakpoint
CREATE TABLE "tool_account" (
	"id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"label" text,
	"encrypted_tokens" "bytea" NOT NULL,
	"status" text NOT NULL,
	"linked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tool_account_organization_id_user_id_tool_pk" PRIMARY KEY("organization_id","user_id","tool"),
	CONSTRAINT "tool_account_id_unique" UNIQUE("id"),
	CONSTRAINT "tool_account_status" CHECK ("tool_account"."status" in ('linked', 'to_relink')),
	CONSTRAINT "tool_account_label" CHECK (length("tool_account"."label") <= 200)
);
--> statement-breakpoint
CREATE TABLE "tool_client" (
	"tool" text PRIMARY KEY NOT NULL,
	"encrypted_client" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tool_link" (
	"state_hash" text PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"encrypted_verifier" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assistant_tool" ADD CONSTRAINT "assistant_tool_assistant_fk" FOREIGN KEY ("organization_id","assistant_id") REFERENCES "public"."assistant"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_tool" ADD CONSTRAINT "organization_tool_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_action" ADD CONSTRAINT "run_action_run_fk" FOREIGN KEY ("organization_id","run_id") REFERENCES "public"."run"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_account" ADD CONSTRAINT "tool_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_account" ADD CONSTRAINT "tool_account_tool_fk" FOREIGN KEY ("organization_id","tool") REFERENCES "public"."organization_tool"("organization_id","tool") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_link" ADD CONSTRAINT "tool_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_link" ADD CONSTRAINT "tool_link_tool_fk" FOREIGN KEY ("organization_id","tool") REFERENCES "public"."organization_tool"("organization_id","tool") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_tool_organization_id_tool_index" ON "assistant_tool" USING btree ("organization_id","tool");--> statement-breakpoint
CREATE INDEX "run_action_run_id_id_index" ON "run_action" USING btree ("run_id","id");--> statement-breakpoint
CREATE INDEX "run_action_open_index" ON "run_action" USING btree ("status") WHERE "run_action"."status" in ('waiting', 'running');--> statement-breakpoint
CREATE INDEX "tool_account_user_id_index" ON "tool_account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tool_account_organization_id_tool_index" ON "tool_account" USING btree ("organization_id","tool");--> statement-breakpoint
CREATE INDEX "tool_link_user_id_index" ON "tool_link" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tool_link_organization_id_tool_index" ON "tool_link" USING btree ("organization_id","tool");--> statement-breakpoint
CREATE INDEX "tool_link_expires_at_index" ON "tool_link" USING btree ("expires_at");