# Tasks: Assistants

**Input**: Design documents from `/specs/007-assistants/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

**Tests**: obligatoires (constitution, principe IV).

## Phase 1: Setup

- [x] T001 Ajouter `@anthropic-ai/sdk`, `openai` et `fflate` dans `apps/api/package.json`
- [x] T002 Lire `CONNECTOR_SECRET` et `AI_TEST_URL` dans `apps/api/src/config.ts`, avec `.env.example`, `.github/workflows/ci.yml` et `apps/api/test/config.test.ts`

## Phase 2: Foundational

- [x] T003 Créer les tables de data-model.md dans `apps/api/src/schema.ts` et `apps/api/migrations/0013_assistants.sql`

## Phase 3: User Story 7 - Parler partout d'« assistants » (P1)

**Goal**: un seul mot, mêmes droits. **Independent Test**: comparer les droits avant et après la migration.

- [x] T004 [US7] Remplacer le rôle `AGENT` dans `apps/api/migrations/0012_role-assistant.sql` et `apps/api/src/roles.ts`, et vérifier dans `apps/api/test/role-migration.test.ts` que chaque compte garde ses droits
- [x] T005 [US7] Remplacer « agent » dans `apps/web/src`, `e2e`, `README.md` et la phrase de présentation de `.specify/memory/constitution.md`

## Phase 4: User Story 1 et 2 - Créer et faire évoluer un assistant (P1)

**Goal**: assistants enregistrés dans leur espace. **Independent Test**: créer, corriger, changer le contexte, supprimer.

- [x] T006 [US1] Composer la mission dans `apps/api/src/mission.ts` et le contenu du skill dans `apps/api/src/skill.ts`
- [x] T007 [US1] Enregistrer, lire, modifier et supprimer dans `apps/api/src/assistants.ts` et `apps/api/src/assistant-routes.ts`
- [x] T008 [US2] Compter les assistants dans la liste des espaces et refuser une suppression non confirmée dans `apps/api/src/workspaces.ts`
- [x] T009 [US1] Tester les scénarios, les droits et le cloisonnement dans `apps/api/test/assistants.test.ts`
- [x] T010 [US1] Construire le parcours dans `apps/web/src/components/AssistantWizard.tsx` et `apps/web/src/assistants.ts`
- [x] T011 [US2] Afficher les cartes dans `apps/web/src/pages/WorkspacesPage.tsx` et un assistant dans `apps/web/src/pages/AssistantPage.tsx`
- [x] T012 [US2] Tester ces écrans dans `apps/web/src/assistants.test.tsx`

## Phase 5: User Story 3 - Télécharger un assistant (P1)

**Goal**: un ZIP accepté par les IA. **Independent Test**: ouvrir le ZIP et contrôler son contenu.

- [x] T013 [US3] Produire le ZIP dans `apps/api/src/skill.ts` et sa route dans `apps/api/src/assistant-routes.ts`, testés dans `apps/api/test/assistants.test.ts`
- [x] T014 [US3] Ajouter le téléchargement et le mode d'emploi dans `apps/web/src/components/ExportPanel.tsx`

## Phase 6: User Story 4 - Gérer les connecteurs (P1)

**Goal**: connecteurs de l'organisation. **Independent Test**: ajouter, tester, remplacer la clé, supprimer.

- [x] T015 [US4] Écrire une IA simulée, qui répond comme les API de Claude et d'OpenAI, dans `apps/api/test/fake-ai.ts`
- [x] T016 [US4] Écrire les deux fournisseurs dans `apps/api/src/providers/`
- [x] T017 [US4] Chiffrer les clés dans `apps/api/src/secret-box.ts`, gérer les connecteurs dans `apps/api/src/connectors.ts` et `apps/api/src/connector-routes.ts`
- [x] T018 [US4] Tester les scénarios, le rôle ADMIN, le cloisonnement et l'absence de clé dans les réponses et le journal dans `apps/api/test/connectors.test.ts`
- [x] T019 [US4] Construire `apps/web/src/pages/ConnectorsPage.tsx` et son lien dans `apps/web/src/components/Layout.tsx`, testés dans `apps/web/src/assistants.test.tsx`

## Phase 7: User Story 5 - Envoyer un assistant (P2)

**Goal**: envoi sans fichier. **Independent Test**: envoyer, modifier, renvoyer.

- [x] T020 [US5] Envoyer et suivre l'état dans `apps/api/src/uploads.ts`, testé dans `apps/api/test/runs.test.ts`
- [x] T021 [US5] Ajouter l'envoi dans `apps/web/src/components/ExportPanel.tsx`

## Phase 8: User Story 6 - Lancer et récupérer le résultat (P2)

**Goal**: résultats dans Regissia. **Independent Test**: lancer avec un fichier, lire, télécharger.

- [x] T022 [US6] Lancer, suivre, interrompre et effacer dans `apps/api/src/runs.ts` et `apps/api/src/run-routes.ts`, testés dans `apps/api/test/runs.test.ts`
- [x] T023 [US6] Construire `apps/web/src/components/RunPanel.tsx` et « Aujourd'hui » dans `apps/web/src/pages/WorkspacesPage.tsx`, testés dans `apps/web/src/assistants.test.tsx`

## Phase 9: Polish

- [x] T024 Écrire le parcours complet, clavier et axe compris, dans `e2e/assistants.e2e.ts`
- [x] T025 Mettre à jour `README.md`
- [x] T026 Vérifier l'écart avec la spécification et suivre `specs/007-assistants/quickstart.md`

## Dependencies

T001 à T003 d'abord. US7, puis US1 et US2, puis US3 et US4, puis US5 et US6, qui ont besoin d'un connecteur.

## Implementation Strategy

Première version utilisable : phases 1 à 5. Chaque phase suivante ajoute un résultat testable seul.
