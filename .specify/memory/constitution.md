# Constitution de Regissia

Regissia permet à des particuliers, des auto-entrepreneurs et de petites entreprises de créer,
configurer et lancer des assistants IA en répondant à des questions. Ce document fixe les règles que
chaque spécification, chaque plan et chaque ligne de code doivent respecter.

## Principes

### I. Spécifier avant de coder

- Toute nouvelle fonctionnalité DOIT avoir une spécification dans `specs/` avant la première ligne
  de code.
- La spécification décrit ce que l'utilisateur obtient et pourquoi, sans choix technique. Christoph
  DOIT l'avoir validée avant l'écriture du plan.
- Une règle métier inconnue DOIT être demandée à Christoph, jamais inventée. Une hypothèse sans
  grand enjeu est écrite dans la section « Assumptions ».
- Si le besoin change en cours de route, la spécification est corrigée avant le code.
- Une correction de bug ou une retouche d'interface qui ne change aucune règle métier peut se
  faire sans nouvelle spécification.

Raison : se mettre d'accord sur le résultat coûte moins cher que de refaire le code.

### II. Chaque organisation est cloisonnée, chaque action demande un droit

- Toute donnée appartenant à une organisation DOIT être filtrée avec l'`organization.id` renvoyé
  par `createAuthorize`, jamais avec un identifiant envoyé par le navigateur.
- Toute route protégée DOIT vérifier le claim qui correspond à l'action (`READ`, `WRITE`,
  `CREATE`, `DELETE`, `EXPORT`, `IMPORT`). Une action sans droit est cachée à l'écran et refusée
  par le backend.
- Les rôles et les claims sont en base de données. `SUPER_ADMIN` n'est jamais affiché ni
  attribuable dans l'application.
- Better Auth n'est jamais exposé directement : les actions de compte passent par
  `/api/account/*`.

Raison : une fuite entre deux clients serait la faute la plus grave du produit.

### III. Aucun secret ni donnée personnelle dans le dépôt

- Le dépôt est public. Identifiants, clés, mots de passe et adresses réelles NE DOIVENT JAMAIS y
  figurer, y compris dans les spécifications, les tests et les captures.
- Les réglages sont dans `.env`, ignoré par Git. Tout nouveau réglage DOIT être ajouté à
  `.env.example` et signalé à Christoph, qui le reporte sur son PC.
- L'application refuse de démarrer si un réglage obligatoire manque.

### IV. Tout comportement est vérifié par un test

- Chaque scénario d'acceptation d'une spécification DOIT être couvert par au moins un test
  automatique. Les tâches de test sont donc obligatoires dans `tasks.md`, même si le modèle de
  Spec Kit les dit facultatives.
- Une route protégée DOIT avoir un test de refus sans le claim et un test de cloisonnement avec
  une autre organisation.
- Les tests du backend utilisent une vraie base PostgreSQL. Les parcours principaux sont rejoués
  dans Chrome, Firefox et Safari pour iPhone.
- Aucun test n'est désactivé pour faire passer les contrôles.

### V. Une interface simple, en français et accessible

- Les textes s'adressent à des personnes qui ne sont pas techniciennes, sans jargon.
- Le style prolonge celui de la landing page : premium, moderne, simple, rassurant.
- Chaque écran DOIT être utilisable sur téléphone et au clavier. Les pages parcourues par les
  tests ne présentent aucune erreur d'accessibilité détectée par axe.
- L'interface n'affiche jamais de données inventées : une zone sans contenu le dit clairement.

### VI. Rester simple

- La solution la plus simple qui répond à la spécification est retenue. Aucune option, couche ou
  dépendance n'est ajoutée pour un besoin futur supposé.
- Une nouvelle dépendance ou un écart à ces principes DOIT être justifié dans le plan.

## Contraintes techniques

- Backend : Node.js, TypeScript et Fastify (`apps/api`). Authentification : Better Auth.
- Base de données : PostgreSQL avec Drizzle. Le schéma change uniquement par une migration, et une
  migration déjà fusionnée n'est jamais modifiée.
- Frontend : React et Vite (`apps/web`). Parcours complets : Playwright (`e2e`).
- Le développement local DOIT fonctionner sous Windows avec `npm install` puis `npm run dev`.
- Un changement de langage, de framework ou de base de données est une décision de Christoph.

## Déroulement du travail

1. Une branche `feat/#N-nom` est créée depuis `main`. Sa spécification est dans `specs/NNN-nom/`,
   avec le même numéro sur trois chiffres : `feat/#6-exemple` va avec `specs/006-exemple/`.
2. Spécification, puis clarification avec Christoph, jusqu'à sa validation.
3. Plan, tâches et analyse de cohérence, puis code et tests.
4. Vérification de l'écart entre la spécification et le code (`/speckit-converge`), jusqu'à ce
   qu'il ne reste rien à faire.
5. Christoph essaie sur son PC, puis demande la pull request et la fusionne lui-même.

Les contrôles GitHub (types, tests, compilation, audit des dépendances, parcours) DOIVENT être
verts avant la fusion. La mise en ligne n'a lieu que sur demande explicite de Christoph.

Les documents de `specs/` sont écrits en français. Les titres des modèles de Spec Kit et les
repères tels que `FR-001` restent en anglais, car ses commandes s'appuient dessus.

## Gouvernance

- Cette constitution l'emporte sur les autres habitudes de travail du projet.
- Elle change par une pull request validée par Christoph, qui explique la raison du changement.
- Version MAJEURE : principe supprimé ou redéfini. MINEURE : principe ou section ajouté. CORRECTIF :
  formulation.
- Chaque plan vérifie sa conformité dans sa section « Constitution Check », et chaque pull request
  avant sa fusion.

**Version**: 1.0.1 | **Ratified**: 2026-12-26 | **Last Amended**: 2026-12-26
