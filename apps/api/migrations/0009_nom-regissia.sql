-- Nom affiché dans l'application. Il reste réservé, avec ou sans majuscules.
UPDATE "organization" SET "name" = 'Regissia' WHERE lower("name") = 'regissia';
