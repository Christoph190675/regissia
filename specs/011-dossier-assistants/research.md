# Research: Usage du dossier par les assistants

Le choix de l'accès au dossier et ses limites sont dans
[010-repertoires/research.md](../010-repertoires/research.md). Vérifié le 2026-12-28.

## Où traiter les fichiers

- **Decision**: dans le navigateur. Les fichiers cochés rejoignent les fichiers joints dans la même demande, `POST /api/assistants/:id/runs`.
- **Rationale**: le serveur n'a pas accès au dossier. La route existante contrôle déjà le droit, le nombre et le poids des fichiers.
- **Alternatives considered**: donner à l'IA un outil pour demander des fichiers pendant son travail. Écarté par Christoph, qui veut cocher à chaque lancement, et impossible une fois la page fermée.

## Reprendre la première version

- **Decision**: repartir du code du commit `9c6e0e6`, retiré par `6bdc19a`, et le corriger.
- **Rationale**: il était testé et couvre l'essentiel de la spécification. Les écarts sont listés dans le plan.
- **Limite** : `FolderPanel.tsx`, `styles.css` et les tests ont changé depuis. Reprendre les morceaux utiles, sans annuler le commit.

## Lire un fichier au bon moment

- **Decision**: garder l'accès au fichier quand il est coché, et n'en lire une copie qu'au lancement.
- **Rationale**: c'est la version du moment qui part. Tous les fichiers sont lus et contrôlés avant l'envoi : un seul problème, et rien ne part.
- **Fichier illisible** : `NotFoundError` ou `NotReadableError`, y compris pour un fichier OneDrive non téléchargé. Le message le nomme.

## Deux fichiers du même nom

- **Constat** : l'emplacement n'est pas transmis, donc deux « devis.pdf » arriveraient sous le même nom. Le composant Gemini les numérote déjà, pas ceux de Claude et d'OpenAI. La documentation de Claude ne dit pas ce qui se passe dans ce cas.
- **Decision**: numéroter dans le navigateur avant l'envoi, sans tenir compte des majuscules.
- **Rationale**: vaut pour toutes les IA, composants installés compris, et le résultat affiche les mêmes noms.
- Source : https://platform.claude.com/docs/en/agents-and-tools/tool-use/code-execution-tool

## Écrire sans rien remplacer

- **Decision**: lire les noms présents, choisir un nom libre (« devis (2).pdf »), vérifier qu'il est absent, puis créer le fichier avec `createWritable()`.
- **Rationale**: le contenu n'apparaît qu'à la fermeture, donc une panne ne laisse pas un fichier à moitié écrit. Tout le résultat est téléchargé avant la première écriture.
- **Conséquence** : la création du nom précède l'écriture. Une panne peut laisser un fichier vide.
- **Refus du navigateur** : `AbortError` quand son contrôle de sécurité refuse un fichier.
- Source : https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable

## Trouver le dossier depuis un assistant

- **Decision**: lire `GET /api/workspaces` pour connaître les parents de l'espace, puis `useFolder`, déjà utilisé par la page des espaces.
- **Rationale**: le dossier d'un sous-espace se cherche depuis celui de l'espace de premier niveau.
- **Sans le droit de consulter les espaces**, ou si la lecture échoue : rien n'est affiché sur le dossier, et le reste fonctionne.
