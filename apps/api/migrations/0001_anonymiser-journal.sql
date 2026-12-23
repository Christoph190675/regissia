-- À la suppression d'un compte, son journal ne garde aucune donnée personnelle.
CREATE FUNCTION "anonymize_security_events"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "security_event"
  SET "user_id" = NULL, "ip_address" = NULL, "user_agent" = NULL
  WHERE "user_id" = OLD."id";
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "user_anonymize_security_events"
BEFORE DELETE ON "user"
FOR EACH ROW EXECUTE FUNCTION "anonymize_security_events"();
