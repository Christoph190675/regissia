# Regissia

Créer, configurer et lancer des assistants IA en répondant à quelques questions.

## Contenu

| Dossier | Rôle |
| --- | --- |
| `landing/` | Page de présentation publique |
| `apps/web/` | Frontend de l'application : React et Vite |
| `apps/api/` | Backend : Node.js, TypeScript et Fastify |
| `e2e/` | Parcours complets rejoués dans de vrais navigateurs |
| `specs/` | Spécification, plan et tâches de chaque fonctionnalité, à partir de la prochaine |
| `.specify/` | Règles du projet (`memory/constitution.md`), modèles et scripts de Spec Kit |
| `compose.yaml` | Base PostgreSQL et boîte e-mail de test pour le développement local |

## Lancer l'application sur son PC

À installer une seule fois : [Node.js 26](https://nodejs.org) et [Docker Desktop](https://www.docker.com/products/docker-desktop/), qui doit être démarré.

Copiez ensuite `.env.example` sous le nom `.env` et complétez les lignes vides : identifiants de la base et clés secrètes (`AUTH_SECRET` et `CONNECTOR_SECRET`). `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont facultatifs : voir « Outils ».

```
npm install
npm run dev
```

L'application s'ouvre ensuite sur http://localhost:5173. Les e-mails envoyés en local arrivent sur http://localhost:8025, jamais chez un vrai destinataire. `Ctrl+C` arrête le frontend et le backend, `npm run base:stop` arrête la base et la boîte e-mail sans effacer les données.

## Commandes utiles

| Commande | Effet |
| --- | --- |
| `npm test` | Lance les tests (la base doit tourner : `npm run base`) |
| `npm run e2e` | Rejoue les parcours dans trois navigateurs, avec une fausse IA (la première fois : `npx playwright install`). Arrêter `npm run dev` avant |
| `npm run typecheck` | Vérifie la cohérence du code TypeScript |
| `npm run migrate` | Met à jour les tables de la base (déjà inclus dans `npm run dev`) |
| `npm run migration:create` | Prépare une migration après une modification de `apps/api/src/schema.ts` |
| `npm run super-admin -- adresse@exemple.fr` | Place un compte déjà confirmé dans l'organisation `Regissia`, avec le rôle SUPER_ADMIN |
| `npm run build` | Compile le frontend pour la mise en ligne |

## Développer une fonctionnalité

Le projet utilise [Spec Kit](https://github.com/github/spec-kit) : on écrit et valide ce que la fonctionnalité doit faire avant de la coder. Les commandes se tapent dans Claude Code, ouvert dans le dossier du projet, et non dans le terminal.

| Étape | Commande | Résultat |
| --- | --- | --- |
| 1 | `/speckit-specify` suivi de la description | `spec.md` : ce que l'utilisateur obtient |
| 2 | `/speckit-clarify` | Questions sur les points flous, puis validation de la spécification |
| 3 | `/speckit-plan` | `plan.md` : les choix techniques |
| 4 | `/speckit-tasks` puis `/speckit-analyze` | `tasks.md` : les tâches, puis leur cohérence avec la spécification |
| 5 | `/speckit-implement` | Le code et ses tests |
| 6 | `/speckit-converge` | Ce qui manque encore par rapport à la spécification |

Sous Windows, ces commandes ont besoin de [Git pour Windows](https://git-scm.com/downloads/win), qui fournit Bash. Rien d'autre n'est à installer.

## Organisations (tenants)

Chaque compte appartient à une ligne de la table `organization`, dont l'`id` sert de tenant. L'inscription crée toujours une nouvelle organisation : un nom déjà pris ne permet pas d'entrer dans celle qui existe. Le nom `Regissia` est réservé à un seul compte, le SUPER_ADMIN désigné par la commande ci-dessus. Une organisation sans compte est effacée.

Un claim ne vaut que dans l'organisation du compte, sauf pour `SUPER_ADMIN`. Une organisation garde toujours au moins un `ADMIN`. Chaque nouvelle route doit filtrer ses données avec l'`organization.id` renvoyé par `createAuthorize`.

Un compte avec le claim `CREATE` du rôle `ACCOUNT` peut ajouter quelqu'un à son organisation : la personne reçoit un lien valable 7 jours, choisit son mot de passe, et obtient un compte sans aucun droit. Un `ADMIN` les choisit ensuite. Les ajouts en attente sont dans la table `invitation`.

Un `SUPER_ADMIN` choisit l'organisation affichée dans l'en-tête de l'application. Le frontend l'envoie dans l'en-tête HTTP `x-organization-id`, et le backend la refuse à tout autre compte.

## Espaces de travail

Les espaces sont dans la table `workspace` et partagés par toute l'organisation. Un espace sans `parent_id` est à la racine. L'arborescence compte 10 niveaux et 1 000 espaces au maximum, et deux espaces voisins ne peuvent pas porter le même nom.

| Claim du rôle `WORKSPACE` | Effet |
| --- | --- |
| `READ` | Voir la page, l'arborescence et le contexte des espaces |
| `CREATE` | Créer un espace ou un espace enfant |
| `WRITE` | Renommer, déplacer, changer l'apparence et le contexte |
| `DELETE` | Supprimer un espace et ce qu'il contient |

`EXPORT` et `IMPORT` n'ont pas d'effet sur les espaces. Une action sans claim est cachée à l'écran et refusée par le backend.

Un espace a une apparence (description, icône, couleur) et un contexte : trois réponses, dont le backend tire les instructions que recevront ses assistants, selon un modèle fixe (`apps/api/src/context.ts`). Un sous-espace hérite des réponses de tous ses parents et peut les compléter. Le texte est composé à chaque lecture, donc un changement chez un parent se voit aussitôt. Seul un texte corrigé à la main est enregistré, et signalé comme à revoir quand les réponses changent. Les assistants lisent leur contexte avec `readContext` (`apps/api/src/workspaces.ts`).

### Dossier de l'ordinateur

Chaque personne peut associer un dossier de son ordinateur à un espace de premier niveau, pour y choisir les fichiers d'un lancement et y ranger les résultats. Un sous-espace utilise un sous-dossier de celui de son parent.

Tout se passe dans le navigateur (`apps/web/src/folders/`) : l'accès au dossier est gardé dans sa base IndexedDB, pour le compte connecté, et le serveur n'en sait rien. Il ne reçoit que les fichiers cochés pour un lancement (`POST /api/assistants/:id/runs`, comme les fichiers joints) et les noms des sous-dossiers à reprendre comme sous-espaces (`POST /api/workspaces/:id/import`, claim `CREATE`). Un fichier n'est lu qu'au moment du lancement. Un résultat se range à la demande, dans un sous-dossier au nom de l'assistant. Regissia ne supprime, ne déplace et ne remplace aucun fichier : un nom déjà pris reçoit un numéro.

Chrome et Edge le permettent, pas Firefox ni Safari : on y joint ses fichiers et on télécharge les résultats.

## Assistants

Un assistant appartient à un espace, dont il reçoit le contexte, et réunit jusqu'à 20 compétences. Une compétence appartient à l'organisation (500 au maximum) et peut servir à plusieurs de ses assistants : un nom, une description (quand l'utiliser) et des instructions (activité, destinataires, vérifications, limites), reprises telles quelles, sans IA.

`apps/api/src/skill.ts` en fait des skills, au [format ouvert](https://agentskills.io/specification) que lisent Claude, ChatGPT et Gemini. Une compétence s'exporte seule, sans contexte, dans un `SKILL.md`, ou se copie en texte. Un assistant s'exporte en un seul skill : son `SKILL.md` porte le contexte et indique quand lire chaque compétence, rangée dans son propre fichier. Un composant installé reçoit le tout en un seul texte. Un assistant sans compétence ne peut être ni téléchargé, ni envoyé, ni lancé.

Les mêmes claims valent pour les assistants et pour les compétences.

| Claim du rôle `ASSISTANT` | Effet |
| --- | --- |
| `READ` | Voir les assistants, les compétences et les résultats |
| `CREATE` | Créer un assistant |
| `WRITE` | Le modifier, choisir son connecteur et ses outils |
| `DELETE` | Le supprimer, et effacer les résultats lancés par d'autres |
| `EXPORT` | Le télécharger, l'envoyer à son IA et le lancer, relier son compte à un outil et répondre à une demande d'accord |

`IMPORT` n'a pas encore d'effet.

### Connecteurs

Un connecteur relie l'organisation à une IA avec une clé d'API et un modèle. Seul un `ADMIN` les gère, sur la page « Connecteurs ». L'usage est facturé par le fournisseur au titulaire de la clé.

Les clés sont chiffrées en base avec `CONNECTOR_SECRET` et ne sont jamais renvoyées ni journalisées. **Changer `CONNECTOR_SECRET` les rend illisibles** : il faut alors les saisir à nouveau.

### Composants : une IA, un composant

Chaque IA est un composant, avec son propre code. L'application ne cite aucune IA ailleurs.

| | Composant fourni | Composant installé |
| --- | --- | --- |
| Pour qui | Toutes les organisations | Celle de l'`ADMIN` qui l'installe, 10 au maximum |
| Où | Un dossier de `apps/api/src/providers/` | Un fichier, enregistré dans la table `component` |
| Exécution | Dans le serveur, car son code est relu | Dans un espace fermé (`apps/api/src/sandbox/`) |

**Fournir une IA** : créer `apps/api/src/providers/<id>/index.ts`, dont l'export par défaut suit le type `Component` de `provider.ts`, avec son icône dans `icon.svg`, et ajouter si besoin la bibliothèque du fournisseur. Le dossier est découvert au démarrage, et rien d'autre n'est à modifier dans l'application. Un composant incomplet empêche le démarrage, avec un message qui le nomme. Ajouter aussi l'IA à `apps/api/test/fake-ai.ts` : `providers.test.ts` contrôle tous les composants fournis.

**Faire installer une IA** : sur la page « Connecteurs », télécharger le modèle commenté, le compléter avec la documentation de l'IA, puis l'installer. L'écran montre les adresses qu'il pourra joindre avant de demander confirmation. Le contrat complet est dans [`contracts/composant.md`](specs/009-connecteurs-plugins/contracts/composant.md). Pour l'essayer, créer un connecteur : la liste des modèles est le premier appel à l'IA. Un échec est inscrit dans le journal du serveur avec un code, sans le message d'origine.

Un composant installé tourne dans QuickJS (WebAssembly), dans un thread créé pour chaque action. Il n'a ni fichiers, ni réglages, ni base, ni réseau, sauf la fonction `http` : adresses déclarées seulement, en HTTPS, jamais vers un réseau interne. Il ne reçoit jamais la clé, que Regissia ajoute à l'appel. Une adresse ajoutée par une nouvelle version bloque les clés déjà saisies jusqu'à leur nouvelle saisie. Aucun isolement n'est infaillible : avant la mise en ligne, prévoir un audit de sécurité ou un serveur à part.

### Outils

Un outil permet à un assistant d'utiliser une application : Notion, Gmail, Google Drive, Google Sheets ou Google Agenda. Un `ADMIN` active ceux de son organisation, chaque personne relie son propre compte, et chaque assistant en reçoit 5 au maximum, en consultation seule ou avec modifications.

Regissia parle lui-même aux applications, avec le standard MCP, et reste le seul à détenir les accès. Une IA ne reçoit que deux fonctions : lire le mode d'emploi d'une action, et la demander. Un outil sert donc avec toutes les IA qui savent appeler une fonction. Les composants installés n'en utilisent pas.

Avant chaque action, `apps/api/src/tool-session.ts` vérifie en base l'outil, le droit et le compte de la personne. Une action est une modification tant qu'elle n'est pas nommée dans `reads`, la liste des consultations vérifiées de l'outil. Une modification attend l'accord de la personne qui a lancé le travail, 15 minutes au maximum, et part une seule fois, telle qu'elle l'a lue. Un travail est limité à 50 actions.

Les accès sont chiffrés avec une clé tirée de `CONNECTOR_SECRET` : **le changer oblige chacun à relier ses comptes de nouveau**.

**Réglages** : Notion n'en demande aucun. Les quatre outils Google demandent `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`, créés dans Google Cloud en suivant [`quickstart.md`](specs/014-outils/quickstart.md). Sans eux, l'application démarre et ces outils ne peuvent pas être activés.

**Fournir un outil** : créer `apps/api/src/tools/<id>/index.ts`, dont l'export par défaut suit le type `Tool` de `tool.ts`, avec son icône dans `icon.svg`. Il est découvert au démarrage, et rien n'est à modifier dans les IA. N'inscrire dans `reads` que des actions vérifiées dans la documentation de l'éditeur. Ajouter aussi l'application à `apps/api/test/fake-apps.ts`. Le détail est dans [`contracts/outil.md`](specs/014-outils/contracts/outil.md).

### Envoi et lancement

Un assistant est envoyé au compte de développeur lié à la clé. Il n'apparaît pas dans l'application Claude ou ChatGPT : pour cela, il se télécharge puis s'importe. Gemini, et toute IA dont le composant n'a pas d'action d'envoi, reçoit l'assistant à chaque lancement. Une empreinte du contenu envoyé permet de signaler qu'il a changé et qu'il est à renvoyer.

Un travail tourne dans le serveur de l'application, 30 minutes au maximum sans compter l'attente d'un accord, et 5 à la fois par organisation (`apps/api/src/runs.ts`). La demande, la réponse et les fichiers sont gardés en base. Un arrêt du serveur interrompt les travaux en cours, qui sont signalés comme tels.

Les tests n'appellent aucune vraie IA : `AI_TEST_URL` dirige les appels vers `apps/api/test/fake-ai.ts`. Ce réglage est refusé en production.

## Rôles et claims

Un rôle est un ensemble de claims (`READ`, `WRITE`, `CREATE`, `DELETE`, `EXPORT`, `IMPORT`) sur une fonctionnalité. Tout est en base de données :

| Table | Contenu |
| --- | --- |
| `claim` | Les claims |
| `role` | Les rôles, leur fonctionnalité, et s'ils sont donnés aux nouveaux comptes |
| `role_claim` | Les claims possibles pour chaque rôle |
| `user_role` | Les rôles de chaque compte |
| `user_role_claim` | Les claims accordés à chaque compte, pour chacun de ses rôles |

- `WORKSPACE`, `ASSISTANT` et `ACCOUNT` : les claims se choisissent un par un pour chaque compte.
- `ADMIN` : tous les claims, dans sa seule organisation. Il est donné à la personne qui crée l'organisation, et lui seul distribue les droits, sur la page « Comptes ».
- `SUPER_ADMIN` : tous les claims, dans toutes les organisations. L'application ne le montre jamais et ne permet pas de l'attribuer. Il se donne avec `npm run super-admin`.

Une modification agit dès la demande suivante. Un claim ajouté à un rôle dans `role_claim` devient sélectionnable, sans être donné aux comptes existants. Une nouvelle fonctionnalité doit aussi être vérifiée dans le code, avec `createAuthorize` (`apps/api/src/role-routes.ts`).

## Secrets

Ce dépôt est public. Les identifiants de la base et les clés sont uniquement dans le fichier `.env`, ignoré par Git. L'application refuse de démarrer si une valeur manque.
