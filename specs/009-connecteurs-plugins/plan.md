# Implementation Plan: Connecteurs en plugins

**Branch**: `feat/#9-connecteurs-plugins` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

## Summary

Chaque IA devient un composant qui respecte un même contrat. Les composants fournis sont des dossiers du
backend, découverts au démarrage. Les composants installés sont des fichiers JavaScript gardés en base,
exécutés dans une machine JavaScript séparée (QuickJS compilé en WebAssembly), elle-même dans un thread
à part. Leur seule sortie est une fonction d'appel HTTP, contrôlée par Regissia, qui y ajoute la clé. Le
frontend reçoit la liste et les noms des IA du backend, et n'en connaît plus aucun.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: existantes, et deux ajouts dans `apps/api`, justifiés plus bas : `quickjs-emscripten`, `@google/genai`

**Storage**: PostgreSQL 18. Une table ajoutée, trois modifiées. Voir [data-model.md](./data-model.md)

**Testing**: Vitest avec une vraie base, la fausse IA étendue à Gemini et à une IA fictive, Playwright et axe. Aucun test n'appelle une vraie IA

**Target Platform**: inchangée. Développement local sous Windows, sans rien à compiler

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: Ouvrir l'espace fermé d'un composant ajoute moins d'une seconde à une action

**Constraints**: Dépôt public. Code installé jamais exécuté hors de l'espace fermé. Clés jamais transmises à ce code

**Scale/Scope**: 10 composants installés par organisation, 1 Mo par fichier

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Périmètre décidé par Christoph le 2026-12-28. Le code attend son accord sur ce plan |
| II. Cloisonnement et droits | `component` est filtrée sur `actor.organization.id`. Toutes ses routes demandent le rôle ADMIN |
| III. Aucun secret | Aucun réglage ajouté. La clé reste chiffrée et n'entre pas dans l'espace fermé |
| IV. Tests | Un test par scénario, dont un par tentative interdite. Refus sans droit et cloisonnement sur chaque route |
| V. Interface | Noms fournis par les composants, affichés comme du texte. Téléphone, clavier, axe |
| VI. Simplicité | Aucun service ajouté. Un seul fichier par composant installé, sans catalogue ni gestion de versions |

Dépendances ajoutées :

| Dépendance | Pourquoi | Solution plus simple écartée |
| --- | --- | --- |
| `quickjs-emscripten` | Exécuter du code non relu sans accès au serveur, avec des limites de mémoire et de temps. Rien à compiler sous Windows | `node:vm` et le modèle de permissions de Node, qui ne protègent pas d'un code malveillant |
| `@google/genai` | Bibliothèque officielle de Google, comme pour les deux autres IA | Écrire les appels à la main, alors que le service, en préversion, va changer |

Vérifié à nouveau après la conception : aucun autre écart.

## Project Structure

### Documentation (this feature)

```text
specs/009-connecteurs-plugins/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── contracts/composant.md
└── tasks.md            # après validation de ce plan
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0014_composants.sql
├── src/providers/
│   ├── provider.ts            # contrat commun, erreurs
│   ├── index.ts               # découverte des composants fournis
│   ├── anthropic/index.ts     # un dossier par IA fournie
│   ├── openai/index.ts
│   └── gemini/index.ts
├── src/sandbox/
│   ├── sandbox.ts             # une action = un thread, limites, arrêt
│   ├── worker.ts              # QuickJS et le pont vers l'application
│   ├── outbound.ts            # appels HTTP autorisés, ajout de la clé
│   └── installed.ts           # lecture d'un fichier, contrôle de ce qu'il renvoie
├── src/components.ts          # IA d'une organisation, installation et retrait
├── src/component-routes.ts
├── src/modele-composant.js    # modèle téléchargeable, aussi utilisé par les tests
├── src/connectors.ts, uploads.ts, runs.ts, assistants.ts, schema.ts   # modifiés
└── test/                      # components, sandbox, providers, et fake-ai étendue

apps/web/src/
├── pages/ConnectorsPage.tsx          # liste reçue du backend, partie « Composants »
├── components/ComponentsPanel.tsx    # installer, remplacer, retirer
├── components/ExportPanel.tsx, RunPanel.tsx, AssistantWizard.tsx      # noms reçus du backend
└── assistants.ts                     # la liste des IA disparaît

e2e/connecteurs.e2e.ts
```

**Structure Decision**: structure existante conservée. Les composants fournis utilisent les bibliothèques
officielles et tournent dans le serveur, car leur code est relu. Seuls les composants installés passent
par l'espace fermé. Les deux respectent le même contrat côté application.

## Ordre de réalisation

Chaque étape laisse l'application utilisable :

1. Contrat, découverte des composants fournis, Claude et ChatGPT déplacés, noms servis par le backend (US1).
2. Composant absent : « Plus pris en charge » (base de US5).
3. Lancement sans envoi, puis Gemini (US2).
4. Espace fermé et appels contrôlés, avec les tentatives interdites en tests (US4).
5. Installation depuis l'application, modèle et documentation (US3).
6. Remplacement et retrait (US5).

L'étape 4 précède l'étape 5 : rien ne s'installe tant que l'isolement n'est pas prouvé.

## Risques

- **Faille dans l'espace fermé** : QuickJS et WebAssembly forment deux barrières, mais aucune n'est infaillible, et le tout reste dans le serveur de l'application. `npm audit` surveille la dépendance. Avant la mise en ligne, un audit de sécurité extérieur ou un serveur à part pour les composants installés serait prudent.
- **Fournisseur malveillant** : une adresse acceptée par l'ADMIN reçoit la clé et les données. L'écran de confirmation le dit, l'application ne peut pas l'empêcher.
- **Gemini en préversion** : ses modèles et ses appels peuvent changer sans préavis. Tout est limité à son dossier.
- **Pas d'essai avec une vraie IA pendant le développement** : comme pour la spécification 007, Christoph vérifie avec ses clés, en suivant [quickstart.md](./quickstart.md).
