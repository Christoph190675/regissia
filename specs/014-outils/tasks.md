# Tasks: Outils des assistants

**Input**: Design documents from `/specs/014-outils/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: obligatoires (constitution, principe IV).

Le code commence après l'accord de Christoph sur le plan.

## Phase 1: Setup

- [ ] T001 Ajouter `@modelcontextprotocol/client` à `apps/api/package.json`, et les réglages facultatifs de Google à `apps/api/src/config.ts` et `.env.example`, avec leurs tests dans `apps/api/test/config.test.ts`
- [ ] T002 [P] Ajouter à `apps/api/test/fake-ai.ts` une fausse application MCP et sa page d'autorisation : consultations, modifications, accès expiré, renouvellement unique, panne, réponse très longue, question en retour

## Phase 2: Foundational

- [ ] T003 Décrire dans `apps/api/src/schema.ts` et `apps/api/migrations/0017_outils.sql` les six tables de data-model.md, dont les contraintes de `tool_account.status`, `assistant_tool.mode`, `run_action.status` et `run_action.content`
- [ ] T004 Définir un outil dans `apps/api/src/tools/tool.ts`, lire les dossiers dans `apps/api/src/tools/index.ts` et créer les cinq outils avec leur icône et leurs consultations vérifiées (FR-001 à FR-003), selon contracts/outil.md
- [ ] T005 Lister et appeler les actions dans `apps/api/src/tool-client.ts`, avec délai, réponse coupée et contenus non textuels remplacés (FR-011)
- [ ] T006 [P] Tester tous les outils du catalogue et le client dans `apps/api/test/tools.test.ts` : outil incomplet, action inconnue traitée comme une modification, panne, réponse longue, question en retour

## Phase 3: User Story 1 - Choisir les outils de l'organisation (P1)

**Goal**: l'ADMIN décide des applications. **Independent Test**: activer, puis vérifier dans une autre organisation.

- [ ] T007 [US1] Activer et désactiver dans `apps/api/src/organization-tools.ts`, avec les routes de `apps/api/src/tool-routes.ts` et `apps/api/src/app.ts` (FR-001, FR-018)
- [ ] T008 [US1] Construire `apps/web/src/tools.ts` et `apps/web/src/pages/ToolsPage.tsx`, avec le lien dans `apps/web/src/components/Layout.tsx` et la route dans `apps/web/src/App.tsx`
- [ ] T009 [US1] Tester les 4 scénarios, l'outil non configuré, le refus sans droit et le cloisonnement dans `apps/api/test/organization-tools.test.ts` et `apps/web/src/tools.test.tsx`

## Phase 4: User Story 2 - Relier son compte (P1)

**Goal**: un accès personnel, sans mot de passe confié. **Independent Test**: relier, vérifier avec un collègue, retirer.

- [ ] T010 [US2] Chiffrer les accès avec une clé propre dans `apps/api/src/secret-box.ts`, et relier, renouveler sous verrou et retirer dans `apps/api/src/tool-accounts.ts`, selon `tool_account.label`, `tool_account.status`, `tool_link.expires_at` et `tool_client` de data-model.md (FR-004 à FR-007)
- [ ] T011 [US2] Ouvrir les routes des comptes reliés dans `apps/api/src/tool-routes.ts` et effacer les liaisons expirées dans `apps/api/src/maintenance.ts`
- [ ] T012 [US2] Construire `apps/web/src/pages/LinkAccountPage.tsx` et `apps/web/src/components/LinkedAccounts.tsx`, affiché dans `apps/web/src/pages/AccountPage.tsx`
- [ ] T013 [US2] Tester les 6 scénarios dans `apps/api/test/tool-accounts.test.ts` et `apps/web/src/tools.test.tsx` : refus, autorisation décochée, liaison rejouée, autre personne, autre organisation, SUPER_ADMIN qui en change, deux renouvellements simultanés, absence d'accès dans les réponses et le journal (SC-004, SC-005)

## Phase 5: User Stories 3 et 4 - Donner des outils, et savoir s'ils fonctionnent (P1)

**Goal**: des outils choisis en connaissance de cause. **Independent Test**: régler deux outils, puis changer d'IA.

- [ ] T014 [US3] Enregistrer et rendre `tools` dans `apps/api/src/assistants.ts` et `apps/api/src/assistant-routes.ts`, selon `assistant_tool.mode` de data-model.md (FR-008, FR-018, FR-020)
- [ ] T015 [US4] Déclarer `usesTools` dans `apps/api/src/providers/provider.ts` et ses composants, et l'exposer dans `apps/api/src/components.ts`, `apps/api/src/connectors.ts` et `apps/api/src/connector-routes.ts` (FR-013)
- [ ] T016 [US3] Construire `apps/web/src/components/ToolPicker.tsx` et l'utiliser dans `apps/web/src/components/AssistantWizard.tsx` et `apps/web/src/pages/AssistantPage.tsx`
- [ ] T017 [US4] Griser avec la raison, avertir au changement de connecteur en proposant un équivalent actif s'il existe, et au changement de modèle, dans `apps/web/src/components/ToolPicker.tsx`, `apps/web/src/components/AssistantWizard.tsx` et `apps/web/src/pages/ConnectorsPage.tsx` (FR-014)
- [ ] T018 [US4] Tester les 5 scénarios de chaque histoire, avec une IA sans outils et un outil réservé, dans `apps/api/test/assistants.test.ts`, `apps/api/test/connectors.test.ts` et `apps/web/src/tools.test.tsx`

## Phase 6: User Story 5 - Lancer avec ses outils (P1)

**Goal**: l'assistant consulte les applications. **Independent Test**: même demande avec les trois IA.

- [ ] T019 [US5] Contrôler et noter chaque action dans `apps/api/src/tool-session.ts`, dans l'ordre de contracts/outil.md et selon `run_action.status`, `run_action.content` et la limite par travail de data-model.md (FR-010, FR-012, FR-017)
- [ ] T020 [US5] Donner les deux fonctions aux IA dans `apps/api/src/providers/provider.ts`, `apps/api/src/providers/anthropic/index.ts`, `apps/api/src/providers/openai/index.ts` et `apps/api/src/providers/gemini/index.ts` (FR-009)
- [ ] T021 [US5] Vérifier les outils au lancement et rendre les actions dans `apps/api/src/runs.ts` et `apps/api/src/run-routes.ts` (FR-014)
- [ ] T022 [US5] Montrer les outils, les décocher, relier sans perdre sa saisie et rappeler le coût dans `apps/web/src/components/RunPanel.tsx`, et lister les actions dans `apps/web/src/components/RunActions.tsx`
- [ ] T023 [US5] Tester les 6 scénarios avec chaque IA, la limite de 50, et l'outil, le droit ou le compte retiré pendant le travail, dans `apps/api/test/tool-runs.test.ts`, `apps/api/test/providers.test.ts` et `apps/web/src/tools.test.tsx` (SC-002, SC-006)

## Phase 7: User Story 6 - Accepter ou refuser (P1)

**Goal**: rien ne change sans accord. **Independent Test**: refuser, puis accepter un brouillon.

- [ ] T024 [US6] Attendre l'accord dans `apps/api/src/tool-session.ts`, sans compter l'attente dans la durée du travail, et marquer les demandes au démarrage dans `apps/api/src/runs.ts` (FR-015, FR-016)
- [ ] T025 [US6] Recevoir la réponse dans `apps/api/src/run-routes.ts`, et signaler l'attente en premier dans « Aujourd'hui »
- [ ] T026 [US6] Construire `apps/web/src/components/ApprovalRequest.tsx`, l'utiliser dans `apps/web/src/components/RunPanel.tsx`, et signaler l'attente dans `apps/web/src/pages/WorkspacesPage.tsx`
- [ ] T027 [US6] Tester les 7 scénarios dans `apps/api/test/tool-runs.test.ts` et `apps/web/src/tools.test.tsx` : double réponse, autre personne, délai dépassé, redémarrage, réponse perdue, contenu piégé qui demande de se passer d'accord (SC-003)

## Phase 8: User Story 7 - Exporter (P2)

**Goal**: un export juste. **Independent Test**: deux outils cités, aucun accès.

- [ ] T028 [US7] Citer les outils et leur réglage dans `apps/api/src/skill.ts`, sans changer l'empreinte d'un assistant sans outil, et compléter `apps/web/src/components/ExportPanel.tsx` et `apps/web/src/components/ImportGuides.tsx` (FR-019, FR-020)
- [ ] T029 [US7] Tester les 3 scénarios dans `apps/api/test/skill.test.ts`, `apps/api/test/assistants.test.ts` et `apps/web/src/assistants.test.tsx`

## Phase 9: Contrôles

- [ ] T030 Rejouer activation, liaison, choix, consultation, refus et accord au clavier, sur téléphone et avec axe dans `e2e/outils.e2e.ts` (SC-007)
- [ ] T031 [P] Mettre à jour `README.md` : outils, réglages Google, fournir un outil

## Dependencies

T001 à T006 d'abord. Les phases 3 à 7 se suivent. La phase 8 ne dépend que de la phase 5. T002, T006 et
T031 peuvent avancer à part.

## Implementation Strategy

La consultation (phases 1 à 6) forme un premier ensemble complet : les modifications y sont refusées.
L'accord s'ajoute ensuite. Tout est livré avant l'essai de Christoph.
