CREATE TABLE "email_quota" (
	"email_hash" text PRIMARY KEY NOT NULL,
	"sent" integer NOT NULL,
	"window_start" timestamp with time zone NOT NULL
);
