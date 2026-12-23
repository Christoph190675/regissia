# Regissia

Créer, configurer et piloter des agents IA en répondant à quelques questions.

## Contenu

| Dossier | Rôle |
| --- | --- |
| `landing/` | Page de présentation publique |
| `apps/web/` | Frontend de l'application : React et Vite |
| `apps/api/` | Backend : Node.js, TypeScript et Fastify |
| `e2e/` | Parcours complets rejoués dans de vrais navigateurs |
| `compose.yaml` | Base PostgreSQL et boîte e-mail de test pour le développement local |

## Lancer l'application sur son PC

À installer une seule fois : [Node.js 26](https://nodejs.org) et [Docker Desktop](https://www.docker.com/products/docker-desktop/), qui doit être démarré.

Copiez ensuite `.env.example` sous le nom `.env` et complétez les lignes vides : identifiants de la base et clé secrète.

```
npm install
npm run dev
```

L'application s'ouvre ensuite sur http://localhost:5173. Les e-mails envoyés en local arrivent sur http://localhost:8025, jamais chez un vrai destinataire. `Ctrl+C` arrête le frontend et le backend, `npm run base:stop` arrête la base et la boîte e-mail sans effacer les données.

## Commandes utiles

| Commande | Effet |
| --- | --- |
| `npm test` | Lance les tests (la base doit tourner : `npm run base`) |
| `npm run e2e` | Rejoue les parcours dans trois navigateurs (la première fois : `npx playwright install`) |
| `npm run typecheck` | Vérifie la cohérence du code TypeScript |
| `npm run migrate` | Met à jour les tables de la base (déjà inclus dans `npm run dev`) |
| `npm run migration:create` | Prépare une migration après une modification de `apps/api/src/schema.ts` |
| `npm run super-admin -- adresse@exemple.fr` | Place un compte déjà confirmé dans l'organisation `Regissia`, avec le rôle SUPER_ADMIN |
| `npm run build` | Compile le frontend pour la mise en ligne |

## Organisations (tenants)

Chaque compte appartient à une ligne de la table `organization`, dont l'`id` sert de tenant. L'inscription crée toujours une nouvelle organisation : un nom déjà pris ne permet pas d'entrer dans celle qui existe. Le nom `Regissia` est réservé à un seul compte, le SUPER_ADMIN désigné par la commande ci-dessus. Une organisation sans compte est effacée.

Un claim ne vaut que dans l'organisation du compte, sauf pour `SUPER_ADMIN`. Une organisation garde toujours au moins un `ADMIN`. Chaque nouvelle route doit filtrer ses données avec l'`organization.id` renvoyé par `createAuthorize`.

Un compte avec le claim `CREATE` du rôle `ACCOUNT` peut ajouter quelqu'un à son organisation : la personne reçoit un lien valable 7 jours, choisit son mot de passe, et obtient un compte sans aucun droit. Un `ADMIN` les choisit ensuite. Les ajouts en attente sont dans la table `invitation`.

Un `SUPER_ADMIN` choisit l'organisation affichée dans l'en-tête de l'application. Le frontend l'envoie dans l'en-tête HTTP `x-organization-id`, et le backend la refuse à tout autre compte.

## Espaces de travail

Les dossiers sont dans la table `workspace` et partagés par toute l'organisation. Un dossier sans `parent_id` est à la racine. L'arborescence compte 10 niveaux et 1 000 dossiers au maximum, et deux dossiers voisins ne peuvent pas porter le même nom.

| Claim du rôle `WORKSPACE` | Effet |
| --- | --- |
| `READ` | Voir la page et l'arborescence |
| `CREATE` | Créer un dossier ou un sous-dossier |
| `WRITE` | Renommer et déplacer |
| `DELETE` | Supprimer un dossier et ce qu'il contient |

`EXPORT` et `IMPORT` n'ont pas encore d'effet. Une action sans claim est cachée à l'écran et refusée par le backend.

## Rôles et claims

Un rôle est un ensemble de claims (`READ`, `WRITE`, `CREATE`, `DELETE`, `EXPORT`, `IMPORT`) sur une fonctionnalité. Tout est en base de données :

| Table | Contenu |
| --- | --- |
| `claim` | Les claims |
| `role` | Les rôles, leur fonctionnalité, et s'ils sont donnés aux nouveaux comptes |
| `role_claim` | Les claims possibles pour chaque rôle |
| `user_role` | Les rôles de chaque compte |
| `user_role_claim` | Les claims accordés à chaque compte, pour chacun de ses rôles |

- `WORKSPACE`, `AGENT` et `ACCOUNT` : les claims se choisissent un par un pour chaque compte.
- `ADMIN` : tous les claims, dans sa seule organisation. Il est donné à la personne qui crée l'organisation, et lui seul distribue les droits, sur la page « Comptes ».
- `SUPER_ADMIN` : tous les claims, dans toutes les organisations. L'application ne le montre jamais et ne permet pas de l'attribuer. Il se donne avec `npm run super-admin`.

Une modification agit dès la demande suivante. Un claim ajouté à un rôle dans `role_claim` devient sélectionnable, sans être donné aux comptes existants. Une nouvelle fonctionnalité doit aussi être vérifiée dans le code, avec `createAuthorize` (`apps/api/src/role-routes.ts`).

## Secrets

Ce dépôt est public. Les identifiants de la base et les clés sont uniquement dans le fichier `.env`, ignoré par Git. L'application refuse de démarrer si une valeur manque.
