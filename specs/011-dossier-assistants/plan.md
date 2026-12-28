# Implementation Plan: Usage du dossier par les assistants

**Branch**: `feat/#11-dossier-assistants` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

## Summary

Tout se passe dans le navigateur, qui a déjà accès au dossier de l'espace. Au lancement, il lit les
fichiers cochés et les envoie comme des fichiers joints. Pour ranger un résultat, il le télécharge puis
l'écrit dans le dossier. Le backend et la base de données ne changent pas.

Le code de la première version, retiré de la fonctionnalité 010, est repris et corrigé.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: existantes. Aucune dépendance ajoutée

**Storage**: aucun changement. Les fichiers choisis restent en mémoire jusqu'au lancement. Voir [data-model.md](./data-model.md)

**Testing**: Vitest avec un dossier en mémoire. Playwright et axe, avec un vrai dossier privé du navigateur et la fausse IA existante

**Target Platform**: inchangée. Chrome, Edge et proches ; dans Firefox et Safari, tout reste comme aujourd'hui

**Project Type**: Application web (`apps/web`, `e2e`)

**Performance Goals**: un dossier de 1 000 fichiers s'affiche en moins de 2 secondes

**Constraints**: rien n'est lu avant le lancement, rien n'est remplacé ni supprimé dans le dossier

**Scale/Scope**: limites existantes, 5 fichiers de 10 Mo par lancement, 20 fichiers et 50 Mo par résultat

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée par Christoph le 2026-12-28. Le code attend son accord sur ce plan |
| II. Cloisonnement et droits | Aucune route nouvelle ni modifiée. Celles utilisées vérifient déjà `ASSISTANT:EXPORT`, `ASSISTANT:READ` et `WORKSPACE:READ`, avec leurs tests de refus et de cloisonnement |
| III. Aucun secret | Aucun réglage ajouté. Ni le nom du dossier ni l'emplacement d'un fichier n'est envoyé |
| IV. Tests | Un test par scénario et par cas limite, parcours dans les trois navigateurs |
| V. Interface | On dit « dossier ». Textes exacts sur ce qui part et qui le voit. Téléphone, clavier, axe |
| VI. Simplicité | Code existant repris. Ni dépendance, ni table, ni route, ni mémoire des choix |

Vérifié à nouveau après la conception : aucun écart.

## Project Structure

### Documentation (this feature)

```text
specs/011-dossier-assistants/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

Pas de dossier `contracts/` : aucune interface n'est créée ni modifiée.

### Source Code (repository root)

```text
apps/web/src/
├── folders/local.ts              # lire les fichiers, écrire sous un nom libre
├── folders/names.ts              # numéroter, garder l'extension
├── folders/fake-directory.ts     # fichiers du dossier de test
├── components/FilePicker.tsx     # nouveau : parcourir et cocher
├── components/FolderFiles.tsx    # nouveau : ce qui s'affiche selon l'état du dossier
├── components/StoreRun.tsx       # nouveau : « Ranger dans le dossier »
├── components/RunPanel.tsx       # modifié : lancement et résultats
├── components/FolderPanel.tsx    # modifié : textes devenus faux
├── pages/AssistantPage.tsx       # modifié : trouve le dossier de l'espace
├── assistants.ts, styles.css     # modifiés
└── folders.test.tsx

e2e/repertoires.e2e.ts
README.md
```

**Structure Decision**: structure existante conservée. Les nouveaux écrans ont leur fichier, car
`RunPanel.tsx` est déjà long.

## Ordre de réalisation

1. Lire et écrire des fichiers dans le dossier, avec leurs tests.
2. Choisir des fichiers au lancement (US1).
3. Ranger un résultat (US2).
4. États sans dossier utilisable, et textes de l'espace (US3).
5. Parcours complets, puis **essai par Christoph sur son PC**.

## Ce qui change par rapport à la première version

- Deux fichiers du même nom sont numérotés avant l'envoi.
- L'écran dit que les fichiers envoyés seront visibles des collègues qui consultent l'assistant.
- Une personne qui consulte sans pouvoir lancer voit aussi pourquoi le rangement n'est pas possible.
- L'invitation à associer un dossier ne s'affiche plus pendant le chargement, ni quand les espaces n'ont pas pu être lus.
- Un fichier refusé par la protection du navigateur est expliqué.

## Risques

- **Fichier vide après une panne** : si le disque est plein, un fichier vide peut rester au nom prévu. Regissia ne le supprime pas, car il ne supprime jamais rien dans le dossier, mais le message le nomme.
- **Écriture par un autre logiciel au même instant** : le nom libre est vérifié juste avant d'écrire. Un risque infime demeure, le navigateur n'offrant pas de création exclusive.
- **Vraie IA** : l'envoi à Claude, ChatGPT ou Gemini n'a encore été essayé qu'avec une IA simulée. L'essai de Christoph avec sa clé d'API sera le premier.
