# Implementation Plan: Répertoire d'un espace de travail

**Branch**: `feat/#10-repertoires` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

## Summary

Le dossier local est géré entièrement dans le navigateur : il garde l'accès au dossier choisi, et le
serveur n'en sait rien. Le dossier cloud est géré entièrement par le backend, qui garde un accès
chiffré et sert d'intermédiaire. Les écrans utilisent les deux par une même interface : lister, lire,
créer un sous-dossier, écrire. Le local est livré et essayé en premier.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: existantes. Aucune dépendance ajoutée

**Storage**: PostgreSQL 18, deux tables ajoutées pour le cloud. IndexedDB du navigateur pour le local. Voir [data-model.md](./data-model.md)

**Testing**: Vitest avec une vraie base et un faux service cloud. Playwright et axe, avec un vrai dossier privé du navigateur à la place de la fenêtre de choix. Aucun test n'appelle Google ou Microsoft

**Target Platform**: inchangée. Dossier local dans Chrome, Edge et proches, repli dans Firefox et Safari

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: Le contenu d'un dossier de 1 000 fichiers s'affiche en moins de 2 secondes

**Constraints**: Dépôt public. Aucun nom ni contenu d'un dossier local envoyé au serveur, sauf les sous-dossiers cochés et les fichiers choisis

**Scale/Scope**: Limites existantes : 10 niveaux, 1 000 espaces, 5 fichiers de 10 Mo par lancement

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée par Christoph le 2026-12-28. Le code attend son accord sur ce plan |
| II. Cloisonnement et droits | Les deux tables sont filtrées sur `actor.organization.id`. Chaque route vérifie son claim |
| III. Aucun secret | Réglages des services dans `.env`, ajoutés à `.env.example`. Accès cloud chiffré, jamais renvoyé |
| IV. Tests | Un test par scénario. Refus sans droit, cloisonnement, et tentative de sortir du dossier sur chaque route cloud |
| V. Interface | On dit « dossier ». Repli expliqué dans Firefox et Safari. Téléphone, clavier, axe |
| VI. Simplicité | Aucune dépendance ni service ajouté. Pas de synchronisation ni de surveillance du dossier |

Vérifié à nouveau après la conception : aucun écart.

## Project Structure

### Documentation (this feature)

```text
specs/010-repertoires/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── tasks.md            # après validation de ce plan
```

### Source Code (repository root)

```text
apps/web/src/
├── folders/
│   ├── folder.ts              # interface commune et erreurs
│   ├── local.ts               # accès du navigateur, association dans IndexedDB
│   ├── cloud.ts               # mêmes actions, par les routes du backend
│   ├── store.ts               # nom de fichier libre, rangement d'un résultat
│   └── useFolder.ts           # dossier d'un espace, déduit de celui de son parent
├── components/FolderPanel.tsx       # associer, état, changer, dissocier
├── components/SubfolderImport.tsx   # cocher les sous-dossiers à reprendre
├── components/GooglePicker.tsx      # fenêtre de Google, chargée à la demande
├── components/FilePicker.tsx        # parcourir et cocher des fichiers
└── components/RunPanel.tsx, pages/WorkspacesPage.tsx, pages/AssistantPage.tsx   # modifiés

apps/api/
├── migrations/0016_dossiers-cloud.sql
├── src/workspaces.ts, workspace-routes.ts   # création de plusieurs sous-espaces en une fois
├── src/cloud/service.ts          # contrat commun aux services cloud
├── src/cloud/onedrive.ts
├── src/cloud/google-drive.ts     # accès limité aux éléments créés ou désignés
├── src/cloud-accounts.ts         # connexion, renouvellement et retrait de l'accès
├── src/cloud-folders.ts, cloud-routes.ts
├── src/secret-box.ts, config.ts, run-routes.ts, schema.ts   # modifiés
└── test/                         # workspace-import, cloud, fake-cloud

e2e/repertoires.e2e.ts
```

**Structure Decision**: structure existante conservée. Une seule interface côté écran évite d'écrire deux
fois le choix des fichiers, le rangement et la reprise des sous-dossiers.

## Ordre de réalisation

1. Associer un dossier local, avec son état et le repli sans dossier (US1, US6).
2. Reprise des sous-dossiers et arborescence (US2).
3. Choix des fichiers au lancement (US3), puis rangement des résultats (US4).
4. **Essai par Christoph sur son PC.** Le dossier local est complet.
5. Connexion à un compte cloud et OneDrive (US5).
6. Google Drive en accès limité (US5).

## Décision de Christoph

**Google Drive en accès limité** (2026-12-28). Pas d'audit de sécurité. En contrepartie, Regissia ne voit
que ce qu'il a créé et ce que la personne lui désigne dans la fenêtre de Google.

## Risques

- **Google Drive partiel** : une personne peut croire que ses fichiers ont disparu. L'écran le dit à chaque endroit où le dossier s'affiche.
- **Script de Google** : la fenêtre de choix est un script chargé chez Google. Il n'est chargé qu'après un clic, et la politique de sécurité des pages n'autorise que ses adresses.
- **Accès large chez Microsoft** : l'accord donné par la personne porte sur tous ses fichiers. Regissia doit donc vérifier à chaque appel que l'élément demandé est dans le dossier associé. C'est la partie la plus testée.
- **Comptes professionnels Microsoft** : une organisation peut refuser une application dont l'éditeur n'est pas vérifié. La vérification est gratuite, mais demande un compte partenaire Microsoft et un nom de domaine.
- **Fenêtre de choix du navigateur** : les tests automatiques ne peuvent pas la piloter. Christoph vérifie ce point, en suivant [quickstart.md](./quickstart.md).
- **Navigateur** : Chrome peut redemander l'accord à chaque visite. Un clic suffit alors.
- **Aucun essai avec un vrai compte cloud pendant le développement** : il faut les réglages de Christoph.
