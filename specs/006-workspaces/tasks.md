# Tasks: Apparence et contexte des espaces de travail

**Input**: Design documents from `/specs/006-workspaces/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

**Tests**: obligatoires (constitution, principe IV).

## Phase 1: Setup

Rien à installer : aucune dépendance ajoutée.

## Phase 2: Foundational

- [ ] T001 Ajouter les colonnes de data-model.md (`workspace.description`, `workspace.icon`, `workspace.color`, `workspace.answer_identity`, `workspace.answer_audience`, `workspace.answer_priority`, `workspace.instructions`, `workspace.instructions_base`) dans `apps/api/src/schema.ts` et la migration `apps/api/migrations/0011_contexte-des-espaces.sql`
- [ ] T002 Écrire la composition du texte dans `apps/api/src/context.ts` et ses tests dans `apps/api/test/context.test.ts`

## Phase 3: User Story 1 - Donner un contexte à un nouvel espace (P1)

**Goal**: créer un espace en trois étapes. **Independent Test**: créer, corriger le texte, rouvrir.

- [ ] T003 [US1] Tester la création avec contexte, la réponse manquante et les limites de longueur dans `apps/api/test/workspaces.test.ts`
- [ ] T004 [US1] Enregistrer le contexte à la création et composer un aperçu dans `apps/api/src/workspaces.ts` et `apps/api/src/workspace-routes.ts`, avec les règles de data-model.md pour `workspace.answer_identity`, `workspace.answer_audience`, `workspace.answer_priority` et `workspace.instructions`
- [ ] T005 [P] [US1] Écrire les questions, les exemples et les appels dans `apps/web/src/context.ts` et `apps/web/src/api.ts`
- [ ] T006 [US1] Construire le parcours en étapes dans `apps/web/src/components/SpaceWizard.tsx` et l'ouvrir depuis `apps/web/src/pages/WorkspacesPage.tsx`
- [ ] T007 [US1] Tester le parcours (réponse manquante, retour, correction, annulation, nom pris, panne) dans `apps/web/src/App.test.tsx`

## Phase 4: User Story 2 - Faire évoluer le contexte (P1)

**Goal**: lire et modifier le contexte. **Independent Test**: compléter un espace existant, puis le modifier.

- [ ] T008 [US2] Tester la lecture, la modification, les claims et le cloisonnement dans `apps/api/test/workspaces.test.ts`
- [ ] T009 [US2] Ajouter la lecture du contexte et sa modification dans `apps/api/src/workspaces.ts` et `apps/api/src/workspace-routes.ts`
- [ ] T010 [US2] Afficher le contexte dans `apps/web/src/components/ContextPanel.tsx` et ajouter « Modifier le contexte » dans `apps/web/src/pages/WorkspacesPage.tsx`
- [ ] T011 [US2] Tester l'affichage, l'accord avant remplacement et l'invitation à compléter dans `apps/web/src/App.test.tsx`

## Phase 5: User Story 4 - Hériter du contexte du parent (P1)

**Goal**: héritage question par question. **Independent Test**: sous-espace qui complète une réponse.

- [ ] T012 [US4] Tester trois niveaux, un parent modifié, une correction conservée et un déplacement dans `apps/api/test/workspaces.test.ts`
- [ ] T013 [US4] Afficher les réponses héritées et les alertes dans `apps/web/src/components/SpaceWizard.tsx` et `apps/web/src/components/ContextPanel.tsx`
- [ ] T014 [US4] Tester les réponses héritées et les alertes dans `apps/web/src/App.test.tsx`

## Phase 6: User Story 3 - Reconnaître un espace (P2)

**Goal**: description, icône et couleur. **Independent Test**: un espace avec les propositions, un autre personnalisé.

- [ ] T015 [US3] Enregistrer et vérifier l'apparence dans `apps/api/src/workspace-routes.ts` et `apps/api/src/workspaces.ts`, avec les règles de data-model.md pour `workspace.description`, `workspace.icon` et `workspace.color`, et la tester dans `apps/api/test/workspaces.test.ts`
- [ ] T016 [P] [US3] Dessiner les icônes et choisir les couleurs dans `apps/web/src/appearance.tsx`, avec leurs champs dans `apps/web/src/components/AppearanceFields.tsx`
- [ ] T017 [US3] Montrer l'apparence dans la liste, les cartes et le titre dans `apps/web/src/pages/WorkspacesPage.tsx` et `apps/web/src/styles.css`, et la tester dans `apps/web/src/App.test.tsx`

## Phase 7: Polish

- [ ] T018 Étendre le parcours complet, clavier et axe compris, dans `e2e/comptes.e2e.ts`
- [ ] T019 Mettre à jour la section « Espaces de travail » de `README.md`
- [ ] T020 Suivre `specs/006-workspaces/quickstart.md`, puis vérifier l'écart avec la spécification

## Dependencies

T001 et T002 d'abord. US1, puis US2, puis US4, qui complète les écrans des deux premières. US3 ne
dépend que de T001 et du formulaire de T006.

## Parallel Example

T005 et T016 touchent des fichiers séparés et peuvent avancer pendant le travail sur l'API.

## Implementation Strategy

Première version utilisable : phases 2 et 3. Chaque phase suivante ajoute un résultat testable seul.
