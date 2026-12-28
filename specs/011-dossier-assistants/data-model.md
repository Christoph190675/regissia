# Data Model: Usage du dossier par les assistants

Aucune table, colonne ou donnée du navigateur n'est ajoutée. L'association du dossier reste décrite
dans [010-repertoires/data-model.md](../010-repertoires/data-model.md).

## En mémoire, dans la page de l'assistant

### `PickedFile`

| Champ | Règles |
| --- | --- |
| `path` | Emplacement depuis le dossier de l'espace. Unique dans la liste. Affiché, jamais envoyé |
| `handle` | Accès au fichier, lu seulement au lancement |

Vidé après un lancement réussi, conservé après un échec, oublié en quittant la page ou en changeant
d'organisation.

## Existant, inchangé

Un fichier transmis est conservé dans `run_file` avec `kind = 'input'`, sous son nom seul. Il est effacé
avec le résultat. Un fichier rangé dans le dossier n'est pas noté par Regissia.
