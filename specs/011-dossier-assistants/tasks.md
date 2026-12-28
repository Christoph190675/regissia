# Tasks: Usage du dossier par les assistants

**Input**: Design documents from `/specs/011-dossier-assistants/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md

**Tests**: obligatoires (constitution, principe IV).

Le code de départ se lit avec `git show 9c6e0e6:<fichier>`. Le code attend l'accord de Christoph sur le plan.

## Phase 1: Foundational

- [ ] T001 [P] Numéroter un nom et garder l'extension d'un nom raccourci dans `apps/web/src/folders/names.ts`, avec leurs tests dans `apps/web/src/folders.test.tsx`
- [ ] T002 Lire les fichiers d'un dossier, copier un fichier et écrire sous un nom libre dans `apps/web/src/folders/local.ts`, avec les raisons d'échec (accord retiré, disque plein, fichier refusé par le navigateur), et compléter `apps/web/src/folders/fake-directory.ts`
- [ ] T003 Trouver le dossier de l'espace de l'assistant dans `apps/web/src/pages/AssistantPage.tsx` et le passer à `apps/web/src/components/RunPanel.tsx`, sans rien afficher avant de connaître les parents de l'espace (FR-012)

## Phase 2: User Story 1 - Confier des fichiers du dossier (P1)

**Goal**: seuls les fichiers cochés partent. **Independent Test**: lancer avec deux fichiers, dont un dans un sous-dossier.

- [ ] T004 [US1] Parcourir et cocher dans `apps/web/src/components/FilePicker.tsx`, selon `PickedFile.path` et `PickedFile.handle` de data-model.md, sans pouvoir remonter au-dessus du dossier (FR-001), avec les styles dans `apps/web/src/styles.css`
- [ ] T005 [US1] Lire, contrôler, numéroter et envoyer les fichiers dans `apps/web/src/components/RunPanel.tsx`, conserver la saisie après un échec, et dire qui verra les fichiers (FR-002 à FR-004, FR-009, FR-010)
- [ ] T006 [US1] Tester les 8 scénarios, deux fichiers du même nom, un dossier vide, un dossier de 1 000 fichiers, le changement d’organisation et l’absence d’envoi à l’ouverture du dossier dans `apps/web/src/folders.test.tsx`

## Phase 3: User Story 2 - Ranger un résultat (P1)

**Goal**: ranger en un clic sans rien remplacer. **Independent Test**: ranger deux fois le même résultat.

- [ ] T007 [US2] Construire `apps/web/src/components/StoreRun.tsx` et le placer dans les résultats de `apps/web/src/components/RunPanel.tsx`, en gardant le téléchargement (FR-005 à FR-008)
- [ ] T008 [US2] Tester les 7 scénarios, un nom interdit et un assistant renommé dans `apps/web/src/folders.test.tsx`

## Phase 4: User Story 3 - Travailler sans dossier (P1)

**Goal**: rien n'est perdu sans dossier. **Independent Test**: lancer et télécharger dans Firefox, puis dans Chrome sans dossier.

- [ ] T009 [US3] Afficher l'action ou l'explication propre à chaque état du dossier, sans jamais bloquer le reste (FR-013), dans `apps/web/src/components/FolderFiles.tsx`, aussi pour une personne qui consulte sans pouvoir lancer
- [ ] T010 [US3] Corriger les textes devenus faux dans `apps/web/src/components/FolderPanel.tsx`, `apps/web/src/components/RunPanel.tsx` et `apps/web/src/assistants.ts` (FR-011)
- [ ] T011 [US3] Tester les 5 scénarios, l'échec de lecture des espaces et la demande conservée après l'accord dans `apps/web/src/folders.test.tsx`

## Phase 5: Contrôles

- [ ] T012 Rejouer choix, lancement et double rangement dans Chrome, et le lancement sans dossier dans Firefox et Safari, au clavier et avec axe, dans `e2e/repertoires.e2e.ts`
- [ ] T013 [P] Mettre à jour la partie « Dossier de l'ordinateur » de `README.md`, et signaler dans `specs/010-repertoires/spec.md` que FR-014 est complétée par cette fonctionnalité

## Dependencies

T001, puis T002 et T003. US1 et US2 en dépendent, mais pas l'une de l'autre. US3 vient après elles, car
elle règle ce qu'elles affichent. Elles partagent `RunPanel.tsx` et `folders.test.tsx` : les faire dans
l'ordre. T013 peut avancer à part.

## Implementation Strategy

US1 seule est déjà utile. Les trois sont livrées ensemble, avant l'essai de Christoph.
