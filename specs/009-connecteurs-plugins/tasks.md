# Tasks: Connecteurs en plugins

**Input**: Design documents from `/specs/009-connecteurs-plugins/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/composant.md

**Tests**: obligatoires (constitution, principe IV).

## Phase 1: Setup

- [x] T001 Ajouter `quickjs-emscripten` et `@google/genai` dans `apps/api/package.json`

## Phase 2: Foundational

- [x] T002 Créer `component` et compléter `connector` et `run` dans `apps/api/src/schema.ts` et `apps/api/migrations/0014_composants.sql`, selon data-model.md (`component.slug`, `component.app`, `component.company`, `component.key_url`, `component.hosts`, `component.notice`, `component.keeps_assistants`, `component.source`, `connector.provider`, `connector.provider_app`, `connector.accepted_hosts`, `run.provider_app`, `run.provider_company`)
- [x] T003 Tester que la migration conserve connecteurs, envois et résultats dans `apps/api/test/component-migration.test.ts`

## Phase 3: User Story 1 - Faire de chaque IA un composant (P1)

**Goal**: aucune IA citée hors de son composant. **Independent Test**: ajouter une IA fictive sans modifier l'application.

- [x] T004 [US1] Écrire le contrat dans `apps/api/src/providers/provider.ts` et la découverte des dossiers dans `apps/api/src/providers/index.ts`
- [x] T005 [US1] Déplacer Claude et ChatGPT dans `apps/api/src/providers/anthropic/index.ts` et `apps/api/src/providers/openai/index.ts`
- [x] T006 [US1] Réunir composants fournis et installés dans `apps/api/src/components.ts`, et s'en servir dans `connectors.ts`, `assistants.ts`, `uploads.ts` et `runs.ts` de `apps/api/src/`
- [x] T007 [US1] Recevoir les noms du backend dans `apps/web/src/assistants.ts`, `apps/web/src/pages/ConnectorsPage.tsx` et `apps/web/src/components/`
- [x] T008 [US1] Tester tous les composants fournis avec la même série, et une IA fictive, dans `apps/api/test/providers.test.ts`

## Phase 4: User Story 2 - Utiliser Gemini (P1)

**Goal**: une troisième IA, sans étape d'envoi. **Independent Test**: lancer un assistant avec un fichier texte.

- [x] T009 [US2] Lancer sans envoi dans `apps/api/src/runs.ts`, avec l'état `not_needed` dans `apps/api/src/assistants.ts`
- [x] T010 [US2] Écrire `apps/api/src/providers/gemini/index.ts` et sa simulation dans `apps/api/test/fake-ai.ts`
- [x] T011 [US2] Tester Gemini dans `apps/api/test/runs.test.ts`, et afficher la transmission et la limite dans `apps/web/src/components/ExportPanel.tsx` et `RunPanel.tsx`

## Phase 5: User Story 4 - Rester protégé d'un composant (P1)

**Goal**: isolement prouvé avant toute installation. **Independent Test**: chaque tentative interdite échoue.

- [x] T012 [US4] Exécuter le code dans `apps/api/src/sandbox/worker.ts` et `apps/api/src/sandbox/sandbox.ts`, avec les limites de research.md
- [x] T013 [US4] Contrôler les appels et y ajouter la clé dans `apps/api/src/sandbox/outbound.ts`
- [x] T014 [US4] Tester chaque tentative interdite dans `apps/api/test/sandbox.test.ts`

## Phase 6: User Story 3 et 5 - Installer, remplacer, retirer (P1, P2)

**Goal**: un ADMIN gère les composants de son organisation. **Independent Test**: installer, lancer, remplacer, retirer, remettre.

- [x] T015 [US3] Écrire le modèle dans `apps/api/src/modele-composant.js` et la fausse IA qui lui répond dans `apps/api/test/fake-ai.ts`
- [x] T016 [US3] Lire, vérifier et enregistrer un fichier dans `apps/api/src/components.ts` et `apps/api/src/component-routes.ts`
- [x] T017 [US3] Construire l'écran dans `apps/web/src/components/ComponentsPanel.tsx`
- [x] T018 [US5] Signaler un composant absent et une clé à ressaisir dans `apps/api/src/connectors.ts` et les écrans de `apps/web/src/`
- [x] T019 [US3] Tester installation, droits, cloisonnement, remplacement et retrait dans `apps/api/test/components.test.ts` et `apps/web/src/components.test.tsx`

## Phase 7: Polish

- [x] T020 Rejouer le parcours complet dans `e2e/connecteurs.e2e.ts`, avec axe
- [x] T021 Expliquer comment écrire, fournir et installer un composant dans `README.md`

## Phase 8: Icônes (demande pendant l'essai)

- [x] T022 Ajouter `icon` au contrat, aux composants fournis (`apps/api/src/providers/*/icon.svg`), à `component.icon` (`apps/api/migrations/0015_icone_composant.sql`) et au modèle
- [x] T023 Afficher l'icône ou l'initiale avec `apps/web/src/components/AiIcon.tsx`, et tester qu'elle n'est jamais insérée dans la page

## Dependencies

T001, T002, puis US1, qui précède toutes les autres. US2 et US4 sont indépendantes. US3 demande US4. US5 demande US3.
