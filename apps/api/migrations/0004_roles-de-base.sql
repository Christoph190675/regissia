-- Claims et rôles de départ. Ils se gèrent ensuite directement dans ces tables.
INSERT INTO "claim" ("name") VALUES
  ('READ'), ('WRITE'), ('CREATE'), ('DELETE'), ('EXPORT'), ('IMPORT');
--> statement-breakpoint
INSERT INTO "role" ("name", "label", "feature", "is_default") VALUES
  ('WORKSPACE', 'Espaces de travail', 'WORKSPACE', true),
  ('AGENT', 'Agents', 'AGENT', true),
  ('ACCOUNT', 'Comptes utilisateurs', 'ACCOUNT', false),
  ('SUPER_ADMIN', 'Super administrateur', NULL, false);
--> statement-breakpoint
-- SUPER_ADMIN n'a pas de ligne ici : l'application lui donne les claims de tous les rôles.
INSERT INTO "role_claim" ("role", "claim")
SELECT "role"."name", "claim"."name" FROM "role" CROSS JOIN "claim" WHERE "role"."feature" IS NOT NULL;
--> statement-breakpoint
-- Les comptes déjà créés reçoivent les mêmes rôles que les nouveaux.
INSERT INTO "user_role" ("user_id", "role")
SELECT "user"."id", "role"."name" FROM "user" CROSS JOIN "role" WHERE "role"."is_default";
