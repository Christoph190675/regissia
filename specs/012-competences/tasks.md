# Tasks: Compétences

**Input**: Design documents from `/specs/012-competences/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: obligatoires (constitution, principe IV).

Le code commence après l'accord de Christoph sur le plan.

## Phase 1: Foundational

- [ ] T001 Décrire les tables dans `apps/api/src/schema.ts` : `competence.name`, `competence.description`, `competence.activity`, `competence.audience`, `competence.checks`, `competence.limits`, `assistant_competence` et ses liens avec l'organisation, selon data-model.md
- [ ] T002 Composer le texte d'une compétence, son skill et celui d'un assistant à plusieurs fichiers dans `apps/api/src/skill.ts`, selon contracts/skill.md : numérotation des fichiers, description limitée à 1 024 caractères, empreinte de l'ensemble, texte unique pour les composants installés (FR-004, FR-005, FR-007)
- [ ] T003 [P] Tester T002 dans `apps/api/test/skill.test.ts` : noms accentués, réservés ou identiques, caractères particuliers, 20 longues descriptions, rubrique vide, contexte absent (SC-002, SC-003)

## Phase 2: User Story 4 - Garder ses assistants existants (P1)

**Goal**: aucune mission perdue. **Independent Test**: mettre à jour une base remplie.

- [ ] T004 [US4] Écrire `apps/api/migrations/0016_competences.sql` : tables, reprise des missions, noms numérotés, puis retrait des sept colonnes (FR-010)
- [ ] T005 [US4] Tester la reprise dans `apps/api/test/competence-migration.test.ts` : mission composée, mission corrigée, noms identiques ou de 60 caractères, deux organisations, envois et résultats intacts (SC-004)

## Phase 3: User Stories 1 et 5 - Créer et faire évoluer une compétence (P1)

**Goal**: une liste commune à l'organisation. **Independent Test**: créer, rouvrir, modifier, supprimer.

- [ ] T006 [US1] Lire, créer, modifier et supprimer dans `apps/api/src/competences.ts`, avec les règles de data-model.md (FR-001 à FR-003, FR-011)
- [ ] T007 [US1] Ouvrir les routes de contracts/api.md dans `apps/api/src/competence-routes.ts` et `apps/api/src/app.ts` (FR-012, FR-013)
- [ ] T008 [US1] Tester chaque route dans `apps/api/test/competences.test.ts`, avec refus sans droit et autre organisation
- [ ] T009 [US1] Construire `apps/web/src/competences.ts`, `apps/web/src/components/CompetenceWizard.tsx` et `apps/web/src/pages/CompetencesPage.tsx`, avec le lien dans `apps/web/src/components/Layout.tsx` et les routes dans `apps/web/src/App.tsx`
- [ ] T010 [US5] Construire `apps/web/src/pages/CompetencePage.tsx` : lire, modifier et supprimer en nommant les assistants concernés, rubriques « À compléter »
- [ ] T011 [US5] Tester les scénarios de US1 et US5, la liste vide et le changement d'organisation dans `apps/web/src/competences.test.tsx`

## Phase 4: User Story 2 - Obtenir un skill (P1)

**Goal**: un fichier ou un texte pour n'importe quelle IA. **Independent Test**: télécharger, valider le format, copier.

- [ ] T012 [US2] Extraire l'aide d'import dans `apps/web/src/components/ImportGuides.tsx`, puis ajouter téléchargement et « Copier le texte » à `apps/web/src/pages/CompetencePage.tsx`
- [ ] T013 [US2] Tester les 4 scénarios et l'échec de la copie dans `apps/web/src/competences.test.tsx`

## Phase 5: User Story 3 - Donner des compétences à un assistant (P1)

**Goal**: un assistant réunit plusieurs compétences. **Independent Test**: en choisir une et en créer une sur place.

- [ ] T014 [US3] Remplacer la mission par `competenceIds` dans `apps/api/src/assistants.ts` et `apps/api/src/assistant-routes.ts`, supprimer `apps/api/src/mission.ts` et adapter `apps/api/test/assistants.test.ts` et `apps/api/test/team.ts` (FR-006, FR-008)
- [ ] T015 [US3] Construire `apps/web/src/components/CompetencePicker.tsx` et l'utiliser dans `apps/web/src/components/AssistantWizard.tsx`, avec création sur place et saisie conservée
- [ ] T016 [US3] Montrer, ajouter et retirer les compétences dans `apps/web/src/pages/AssistantPage.tsx`, et expliquer l'absence de compétence dans `apps/web/src/components/ExportPanel.tsx` et `apps/web/src/components/RunPanel.tsx`
- [ ] T017 [US3] Tester les 6 scénarios, la limite de 20 et la compétence supprimée entre-temps dans `apps/web/src/assistants.test.tsx` et `apps/api/test/assistants.test.ts`

## Phase 6: User Story 6 - Exporter, envoyer et lancer (P1)

**Goal**: l'assistant garde tout ce qu'il savait faire. **Independent Test**: envoyer et lancer avec deux compétences.

- [ ] T018 [US6] Transmettre plusieurs fichiers dans `apps/api/src/providers/provider.ts`, `apps/api/src/providers/anthropic/index.ts`, `apps/api/src/providers/openai/index.ts` et `apps/api/src/providers/gemini/index.ts`, et un seul texte dans `apps/api/src/sandbox/installed.ts`
- [ ] T019 [US6] Refuser un assistant sans compétence dans `apps/api/src/uploads.ts`, `apps/api/src/runs.ts` et `apps/api/src/run-routes.ts` (FR-008), et signaler « À renvoyer » pour chaque changement (FR-009)
- [ ] T020 [US6] Tester les 4 scénarios avec chaque IA dans `apps/api/test/runs.test.ts`, `apps/api/test/providers.test.ts` et `apps/api/test/components.test.ts`

## Phase 7: Contrôles

- [ ] T021 Rejouer création, export, assistant à deux compétences, envoi et lancement au clavier, sur téléphone et avec axe dans `e2e/competences.e2e.ts`, et adapter `e2e/assistants.e2e.ts`, `e2e/connecteurs.e2e.ts` et `e2e/repertoires.e2e.ts`
- [ ] T022 [P] Mettre à jour `README.md`, et signaler dans `specs/007-assistants/spec.md` les règles remplacées

## Dependencies

T001, puis T002 et T004. Les phases 3 à 6 se suivent : l'export d'une compétence a besoin de sa page, et
un assistant a besoin des compétences. T003 et T022 peuvent avancer à part.

## Implementation Strategy

Tout est livré ensemble, avant l'essai de Christoph : la mission disparaît dès la mise à jour, et
l'assistant doit alors fonctionner avec ses compétences.
