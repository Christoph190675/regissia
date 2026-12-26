# Regissia

Le projet suit le développement piloté par les spécifications (SDD) avec Spec Kit. Les règles sont
dans `.specify/memory/constitution.md` : les lire avant toute modification. L'architecture et les
commandes sont dans `README.md`.

- Nouvelle fonctionnalité : `/speckit-specify`, puis `/speckit-clarify`. Attendre la validation de
  Christoph, puis `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement` et
  `/speckit-converge`.
- Créer la spécification dans le dossier au numéro de la branche : pour `feat/#6-exemple`,
  `SPECIFY_FEATURE_DIRECTORY=specs/006-exemple`.
- Spec Kit retient la fonctionnalité en cours dans `.specify/feature.json`, ignoré par Git. Sur un
  nouveau clone ou après un changement de branche, le recréer :
  `{"feature_directory":"specs/006-exemple"}`.
- Le dépôt est public : aucun secret ni donnée personnelle, y compris dans `specs/`.
