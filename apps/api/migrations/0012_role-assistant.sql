-- « Agent » devient « assistant ». Le rôle est recopié avec ses droits, puis l'ancien est supprimé :
-- les claims d'un compte dépendent du rôle par deux clés, ce qui empêche de le renommer sur place.
INSERT INTO "role" ("name", "label", "feature", "is_default")
SELECT 'ASSISTANT', 'Assistants', 'ASSISTANT', "is_default" FROM "role" WHERE "name" = 'AGENT';--> statement-breakpoint
INSERT INTO "role_claim" ("role", "claim")
SELECT 'ASSISTANT', "claim" FROM "role_claim" WHERE "role" = 'AGENT';--> statement-breakpoint
INSERT INTO "user_role" ("user_id", "role")
SELECT "user_id", 'ASSISTANT' FROM "user_role" WHERE "role" = 'AGENT';--> statement-breakpoint
INSERT INTO "user_role_claim" ("user_id", "role", "claim")
SELECT "user_id", 'ASSISTANT', "claim" FROM "user_role_claim" WHERE "role" = 'AGENT';--> statement-breakpoint
DELETE FROM "role" WHERE "name" = 'AGENT';
