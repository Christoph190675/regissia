# Tasks: Répertoire d'un espace de travail

**Input**: Design documents from `/specs/010-repertoires/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

**Tests**: obligatoires (constitution, principe IV).

Christoph a demandé le code du dossier local le 2026-12-28. Les phases 8 et 9 (cloud) attendent son
essai, puis son accord.

## Phase 1: Foundational

- [x] T001 Renvoyer l'identifiant du compte dans `GET /api/account/me` (`apps/api/src/accounts.ts`, `apps/web/src/session.tsx`), pour réserver l'association au compte qui l'a faite
- [x] T002 Garder l'association dans IndexedDB dans `apps/web/src/folders/storage.ts`, et nettoyer les noms dans `apps/web/src/folders/names.ts`

## Phase 2: User Story 1 - Associer un dossier local (P1)

**Goal**: un dossier par espace de premier niveau. **Independent Test**: associer, recharger, changer, dissocier.

- [x] T003 [US1] Trouver le dossier d'un espace et son état dans `apps/web/src/folders/local.ts` et `apps/web/src/folders/useFolder.ts`
- [x] T004 [US1] Construire `apps/web/src/components/FolderPanel.tsx` et le placer dans `apps/web/src/pages/WorkspacesPage.tsx`, avec le rappel à la suppression d'un espace

## Phase 3: User Story 6 - Travailler sans dossier (P1)

- [x] T005 [US6] Expliquer la limite du navigateur dans `apps/web/src/components/FolderPanel.tsx`, sans bouton

## Phase 4: User Story 2 - Suivre l'arborescence (P1)

**Goal**: un sous-espace = un sous-dossier. **Independent Test**: cocher deux sous-dossiers sur trois, puis créer un sous-espace.

- [x] T006 [US2] Créer plusieurs sous-espaces en une fois dans `apps/api/src/workspaces.ts` et `apps/api/src/workspace-routes.ts`
- [x] T007 [US2] Tester droits, cloisonnement, limites et reprise dans `apps/api/test/workspaces.test.ts`
- [x] T008 [US2] Construire `apps/web/src/components/SubfolderImport.tsx`
- [x] T009 [US2] Créer le sous-dossier avec le sous-espace, et relier après un renommage ou un déplacement, dans `apps/web/src/pages/WorkspacesPage.tsx` et `apps/web/src/components/FolderPanel.tsx`

## Phase 5: User Story 3 - Confier des fichiers (P1)

- [x] T010 [US3] Parcourir et cocher dans `apps/web/src/components/FilePicker.tsx`, et joindre au lancement dans `apps/web/src/components/RunPanel.tsx`

## Phase 6: User Story 4 - Ranger un résultat (P1)

- [x] T011 [US4] Écrire sans rien remplacer dans `apps/web/src/folders/local.ts`, avec le bouton dans `apps/web/src/components/RunPanel.tsx`

## Phase 7: Contrôles du dossier local

- [x] T012 Tester chaque scénario et cas limite dans `apps/web/src/folders.test.tsx`
- [x] T013 Rejouer le parcours dans `e2e/repertoires.e2e.ts` : un vrai dossier dans Chrome, le repli dans Firefox et Safari, avec axe
- [x] T014 Expliquer le dossier local dans `README.md`

## Phase 8: User Story 5 - OneDrive (P2), en attente

- [ ] T015 [US5] Créer `cloud_account` et `workspace_folder` dans `apps/api/src/schema.ts` et `apps/api/migrations/0016_dossiers-cloud.sql`, selon data-model.md
- [ ] T016 [US5] Relier, renouveler et effacer un accès dans `apps/api/src/cloud-accounts.ts`, avec `apps/api/src/secret-box.ts` et `apps/api/src/config.ts`
- [ ] T017 [US5] Écrire le contrat et OneDrive dans `apps/api/src/cloud/service.ts` et `apps/api/src/cloud/onedrive.ts`
- [ ] T018 [US5] Servir le dossier sans jamais en sortir dans `apps/api/src/cloud-folders.ts` et `apps/api/src/cloud-routes.ts`
- [ ] T019 [US5] Joindre et ranger depuis le cloud dans `apps/api/src/run-routes.ts`
- [ ] T020 [US5] Tester avec un faux service dans `apps/api/test/cloud.test.ts` et `apps/api/test/fake-cloud.ts`
- [ ] T021 [US5] Brancher les écrans avec `apps/web/src/folders/cloud.ts`, et citer le cloud dans le repli (US6)

## Phase 9: User Story 5 - Google Drive en accès limité (P2), en attente

- [ ] T022 [US5] Écrire `apps/api/src/cloud/google-drive.ts` et `apps/web/src/components/GooglePicker.tsx`, avec les adresses de Google dans la politique de sécurité de `apps/api/src/app.ts`
- [ ] T023 [US5] Signaler ce qui n'est pas visible, et tester les éléments désignés hors du dossier dans `apps/api/test/cloud.test.ts`
- [ ] T024 [US5] Expliquer l'inscription chez Microsoft et Google dans `README.md` et `.env.example`

## Dependencies

T001 et T002, puis US1, qui précède US2, US3, US4 et US6. US3 et US4 sont indépendantes. Le cloud
demande tout ce qui précède, et Google Drive demande OneDrive.
