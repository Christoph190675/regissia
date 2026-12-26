# Implementation Plan: Apparence et contexte des espaces de travail

**Branch**: `feat/#6-workspaces` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Les espaces reçoivent une apparence (description, icône, couleur) et un contexte issu de trois
questions, hérité question par question des espaces parents. Le backend garde les réponses et compose
le texte à la demande. Seul un texte corrigé à la main est enregistré : tous les autres suivent donc
leurs parents sans aucune mise à jour en cascade. L'écran de création devient un parcours en trois
étapes, et la modification du contexte reprend les deux dernières.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: Fastify 5, Drizzle 0.45, React 19, React Router 8, Vite 8. Aucune dépendance ajoutée.

**Storage**: PostgreSQL 18, colonnes ajoutées à la table `workspace` par la migration `0011`

**Testing**: Vitest avec une vraie base pour l'API, Testing Library pour le frontend, Playwright et axe pour les parcours

**Target Platform**: Navigateurs récents, ordinateur et téléphone. Développement local sous Windows

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: Instructions affichées en moins d'une seconde (SC-002)

**Constraints**: Dépôt public, aucun envoi des réponses à un service externe

**Scale/Scope**: 1 000 espaces et 10 niveaux par organisation

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée le 2026-12-26 |
| II. Cloisonnement et droits | Toutes les requêtes filtrent sur `actor.organization.id`. `READ` pour lire et composer, `CREATE` et `WRITE` pour enregistrer |
| III. Aucun secret | Aucun nouveau réglage dans `.env`, exemples fictifs |
| IV. Tests | Un test par scénario d'acceptation, refus sans claim et cloisonnement sur les nouvelles routes |
| V. Interface | Parcours au clavier et sur téléphone, contrôlé par axe. Une absence de contexte est dite clairement |
| VI. Simplicité | Aucune table, aucune dépendance, aucune mise à jour en cascade |

Vérifié à nouveau après la conception : aucun écart.

## Project Structure

### Documentation (this feature)

```text
specs/006-workspaces/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0011_contexte-des-espaces.sql
├── src/schema.ts               # colonnes de `workspace`
├── src/context.ts              # questions, composition du texte
├── src/workspaces.ts           # lecture et enregistrement
├── src/workspace-routes.ts     # routes
└── test/workspaces.test.ts, test/context.test.ts

apps/web/src/
├── appearance.tsx              # icônes, couleurs, idées de descriptions
├── context.ts                  # questions, exemples, lecture du contexte
├── components/SpaceWizard.tsx  # parcours en étapes
├── components/ContextPanel.tsx # contexte affiché dans l'espace
├── components/AppearanceFields.tsx
└── pages/WorkspacesPage.tsx

e2e/comptes.e2e.ts
```

**Structure Decision**: structure existante conservée. Les nouveaux composants ont leurs fichiers, car
`WorkspacesPage.tsx` est déjà long.
