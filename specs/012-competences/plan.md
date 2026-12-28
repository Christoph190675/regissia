# Implementation Plan: Compétences

**Branch**: `feat/#12-competences` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

## Summary

Une compétence devient une table à part, reliée aux assistants de la même organisation. La mission et
ses six questions disparaissent : une migration en fait la première compétence de chaque assistant.

Le skill d'un assistant passe d'un fichier à plusieurs : `SKILL.md` présente l'assistant, le contexte de
son espace et la liste de ses compétences, et chaque compétence a son propre fichier. L'IA n'ouvre que
ceux dont elle a besoin. Une compétence seule s'exporte en un skill d'un fichier.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: existantes. Aucune dépendance ajoutée

**Storage**: PostgreSQL. Deux tables ajoutées, sept colonnes retirées de `assistant`. Voir [data-model.md](./data-model.md)

**Testing**: Vitest avec une vraie base, dont un test de la migration. Playwright et axe avec la fausse IA existante

**Target Platform**: inchangée

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: une liste de 500 compétences s'affiche en moins de 2 secondes

**Constraints**: format ouvert des skills respecté pour tout texte saisi ; composants d'IA déjà installés compatibles sans modification

**Scale/Scope**: 500 compétences par organisation, 20 par assistant

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée par Christoph le 2026-12-28. Le code attend son accord sur ce plan |
| II. Cloisonnement et droits | Droits `ASSISTANT:*` vérifiés sur chaque route. Les liens portent aussi sur l'organisation : la base refuse elle-même un lien vers une autre |
| III. Aucun secret | Aucun réglage ajouté |
| IV. Tests | Un test par scénario et par cas limite, refus sans droit et cloisonnement pour chaque route, migration testée sur une base remplie |
| V. Interface | On dit « compétence », jamais « skill », sauf dans l'aide d'import des IA. Téléphone, clavier, axe |
| VI. Simplicité | Ni dépendance, ni nouveau droit, ni historique des versions. L'aperçu, la copie et l'export utilisent le même texte |

Vérifié à nouveau après la conception : aucun écart.

## Project Structure

### Documentation (this feature)

```text
specs/012-competences/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── api.md
│   └── skill.md        # forme exacte des fichiers exportés
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0016_competences.sql   # nouveau : tables, reprise des missions, colonnes retirées
├── src/schema.ts                     # modifié
├── src/competences.ts                # nouveau : lire, créer, modifier, supprimer
├── src/competence-routes.ts          # nouveau
├── src/skill.ts                      # modifié : skill d'une compétence, skill d'un assistant
├── src/assistants.ts, assistant-routes.ts   # modifiés : compétences à la place de la mission
├── src/runs.ts, uploads.ts           # modifiés : assistant sans compétence refusé
├── src/providers/*/index.ts          # modifiés : plusieurs fichiers par skill
├── src/sandbox/installed.ts          # modifié : tout dans un seul texte, comme avant
├── src/mission.ts                    # supprimé
└── test/

apps/web/src/
├── competences.ts                         # nouveau : types, limites, exemples
├── pages/CompetencesPage.tsx              # nouveau : liste et recherche
├── pages/CompetencePage.tsx               # nouveau : lire, exporter, modifier, supprimer
├── components/CompetenceWizard.tsx        # nouveau : six champs, puis relecture
├── components/CompetencePicker.tsx        # nouveau : chercher, lire, cocher
├── components/ImportGuides.tsx            # extrait de ExportPanel : aide d'import de chaque IA
├── components/AssistantWizard.tsx         # modifié : l'assistant, puis ses compétences
├── components/ExportPanel.tsx, RunPanel.tsx, Layout.tsx   # modifiés
├── pages/AssistantPage.tsx, App.tsx       # modifiés
└── assistants.ts                          # modifié : questions retirées

e2e/assistants.e2e.ts, e2e/competences.e2e.ts
README.md
```

**Structure Decision**: structure existante conservée. Dans le code, « skill » reste le format exporté et
« competence » la donnée de Regissia, pour ne pas donner deux sens au même mot.

## Ordre de réalisation

1. Tables et migration, avec son test sur des assistants existants (US4).
2. Compétences : routes, page, création et modification (US1, US5).
3. Export d'une compétence et copie du texte (US2).
4. Compétences dans les assistants (US3).
5. Export, envoi et lancement à plusieurs fichiers (US6).
6. Parcours complets, puis **essai par Christoph sur son PC**.

L'application n'est utilisable qu'une fois l'étape 5 finie, car la mission disparaît à la première : les
étapes sont livrées ensemble.

## Risques

- **Retour en arrière** : la migration retire les anciennes colonnes. Quand une mission avait été corrigée à la main, le texte corrigé est repris, mais les réponses de départ, qui ne servaient plus, disparaissent. Une copie de la base avant la mise à jour est conseillée.
- **Assistants déjà envoyés** : tous passent à « À renvoyer » une fois, car leur contenu change de forme.
- **Choix par l'IA** : elle doit ouvrir le fichier de la bonne compétence. `SKILL.md` le demande clairement, mais seul un essai avec une vraie clé d'API le confirmera. L'essai de Christoph sera le premier.
- **Composants installés** : ils reçoivent tout dans un seul texte, qui peut être long avec beaucoup de compétences.
