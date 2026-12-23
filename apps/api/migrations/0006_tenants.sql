-- Tenant réservé au compte SUPER_ADMIN, qui y est rattaché par « npm run super-admin ».
INSERT INTO "organization" ("name") VALUES ('regissia');
--> statement-breakpoint
-- Chacun gère les comptes de sa propre organisation.
UPDATE "role" SET "is_default" = true WHERE "name" = 'ACCOUNT';
--> statement-breakpoint
INSERT INTO "user_role" ("user_id", "role") SELECT "id", 'ACCOUNT' FROM "user" ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Une organisation sans aucun compte est effacée, sauf « regissia ».
CREATE FUNCTION "delete_empty_organization"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "organization"
  WHERE "id" = OLD."organization_id"
    AND lower("name") <> 'regissia'
    AND NOT EXISTS (SELECT 1 FROM "user" WHERE "organization_id" = OLD."organization_id");
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "user_delete_empty_organization"
AFTER DELETE OR UPDATE OF "organization_id" ON "user"
FOR EACH ROW EXECUTE FUNCTION "delete_empty_organization"();
