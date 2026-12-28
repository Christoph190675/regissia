# Data Model: Répertoire d'un espace de travail

## Dans le navigateur (dossier local)

Base IndexedDB `regissia`, table `folder`. Clé : `[userId, workspaceId]`.

| Champ | Règles |
| --- | --- |
| `handle` | Accès au dossier. Seulement pour un espace de premier niveau |
| `name` | Nom du dossier, ou du sous-dossier dans celui du parent |

Une ligne est effacée quand son espace n'existe plus, à la lecture de la liste complète des espaces de
son organisation. `organizationId` y figure donc aussi. Sous-espace déplacé : sa ligne est effacée.

## Migration `0016_dossiers-cloud.sql`

### `cloud_account` (nouvelle)

| Champ | Type | Règles |
| --- | --- | --- |
| `id` | identifiant | Unique avec `organization_id` |
| `organization_id` | lien | Supprimé avec l'organisation |
| `user_id` | lien | Personne qui l'a relié. Supprimé avec son compte |
| `service` | texte | `onedrive` ou `google-drive` |
| `token` | octets | Accès chiffré, lié à `id`. Jamais renvoyé |
| `status` | texte | `connected` ou `to_renew` |
| `created_at` | date | |

Supprimé dès qu'aucun espace ne l'utilise. Un compte relié sans dossier choisi est effacé après 10 minutes par l'entretien existant (`maintenance.ts`).

### `workspace_folder` (nouvelle)

| Champ | Type | Règles |
| --- | --- | --- |
| `workspace_id` | lien | Clé de la table. Supprimé avec l'espace |
| `organization_id` | lien | Les deux liens portent aussi sur l'organisation |
| `account_id` | lien | Supprimé avec le compte cloud |
| `remote_id` | texte | Identifiant du dossier chez le service |
| `name` | texte | Nom à afficher, mis à jour à la lecture |

Un sous-espace n'a de ligne que si son parent en a une, avec le même compte. Déplacer un sous-espace
supprime sa ligne et celles de ses descendants.

## États d'un dossier

| État | Local | Cloud |
| --- | --- | --- |
| Aucun | Pas de ligne pour l'espace de premier niveau | Pas de ligne |
| Disponible | Accord en cours, dossier trouvé | Dossier trouvé |
| Accord à redonner | `queryPermission` répond `prompt` ou `denied` | Compte `to_renew` |
| Introuvable | `NotFoundError` | Absent chez le service |
| Impossible | Navigateur sans `showDirectoryPicker` | Service non réglé dans `.env` |
