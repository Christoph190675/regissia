# API: répertoires

Refus communs : `401 signed_out`, `403 forbidden`, `404 not_found` pour ce qui n'est pas dans
l'organisation ou dans le dossier de l'espace, `400 invalid_request`.

Le dossier local n'a aucune route : ses fichiers passent par le formulaire de lancement existant.

## Sous-espaces

| Route | Droit | Effet |
| --- | --- | --- |
| `POST /api/workspaces/:id/import` | `WORKSPACE:CREATE` | Crée les sous-espaces cochés, tous ou aucun |

Corps : `folders`, une liste de `{ name, children }`, avec `folderId` en plus pour un dossier cloud.
Un sous-espace du même nom qui existe déjà est repris, pas recréé. Réponse : les espaces concernés,
avec leur identifiant et leur chemin.

Refus propres : `422 too_deep`, `422 too_many_workspaces`, `422 missing_answer`. L'écran signale les
noms refusés avant l'envoi.

## Compte et dossier cloud

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/cloud/services` | `WORKSPACE:READ` | Services réglés sur ce serveur |
| `POST /api/workspaces/:id/cloud/:service` | `WORKSPACE:WRITE` | Donne l'adresse de connexion chez le service |
| `GET /api/cloud/:service/callback` | cookie de la demande, `WORKSPACE:WRITE` | Garde l'accès, puis revient à l'espace |
| `GET /api/cloud/accounts/:id/folders?parent=…` | l'avoir relié depuis moins de 10 minutes | Dossiers du compte OneDrive, pour choisir |
| `POST /api/cloud/accounts/:id/picker` | `WORKSPACE:WRITE`, et avoir relié ce compte | Accès de courte durée pour la fenêtre de Google |
| `POST /api/workspaces/:id/folder/shared` | `WORKSPACE:WRITE`, et avoir relié le compte | Contrôle les éléments désignés dans la fenêtre de Google |
| `PUT /api/workspaces/:id/folder` | `WORKSPACE:WRITE` | Associe : `accountId` et `folderId`. Espace de premier niveau seulement |
| `DELETE /api/workspaces/:id/folder` | `WORKSPACE:WRITE` | Dissocie l'espace et ses sous-espaces |

Refus propres : `409 to_renew`, `422 not_top_level`, `422 outside_folder`, `502 cloud_unavailable`.

`GET /api/workspaces` donne en plus, pour chaque espace, `folder` : `{ service, name, status }` ou `null`.

## Fichiers cloud

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/workspaces/:id/folder/items?parent=…` | `WORKSPACE:READ` | Sous-dossiers et fichiers : identifiant, nom, taille |
| `POST /api/workspaces/:id/folder/subfolder` | `WORKSPACE:CREATE` ou `WORKSPACE:WRITE` | Relie le sous-espace à un sous-dossier du parent, créé au besoin |
| `POST /api/assistants/:id/runs` | `ASSISTANT:EXPORT` | Existante. Accepte aussi `cloudFiles`, des identifiants. 5 fichiers au total |
| `POST /api/runs/:id/store` | `ASSISTANT:READ` | Range la réponse et les fichiers, et renvoie leurs noms |

Refus propres : `409 to_renew`, `409 still_running`, `409 file_missing` avec le nom du fichier,
`413 too_large`, `502 cloud_unavailable`, `507 cloud_full`.

## Interface commune aux dossiers (écran)

| Fonction | Effet |
| --- | --- |
| `list(path)` | Sous-dossiers et fichiers d'un niveau |
| `pick(file)` | Fichier à joindre, ou sa référence dans le cloud |
| `ensureFolder(name)` | Trouve ou crée un sous-dossier |
| `store(run)` | Range un résultat sans rien remplacer |

Aucune fonction ne supprime, ne déplace ni ne remplace.
