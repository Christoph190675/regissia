# API: assistants et connecteurs

Refus communs : `401 signed_out`, `403 forbidden`, `404 not_found` pour ce qui n'est pas dans
l'organisation, `400 invalid_request`.

## Assistants

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/workspaces/:id/assistants` | `ASSISTANT:READ` | Cartes de l'espace : nom, description, état de l'envoi |
| `GET /api/assistants/:id` | `ASSISTANT:READ` | Réponses, mission, contexte hérité, connecteur, état de l'envoi |
| `POST /api/assistants/mission` | `ASSISTANT:READ` | Compose une mission à partir de six réponses, sans rien enregistrer |
| `POST /api/workspaces/:id/assistants` | `ASSISTANT:CREATE` | Crée un assistant |
| `PATCH /api/assistants/:id` | `ASSISTANT:WRITE` | Change les champs envoyés et eux seuls |
| `DELETE /api/assistants/:id` | `ASSISTANT:DELETE` | Supprime l'assistant et ses résultats |
| `GET /api/assistants/:id/skill` | `ASSISTANT:EXPORT` | Télécharge le ZIP |
| `POST /api/assistants/:id/upload` | `ASSISTANT:EXPORT` | Envoie ou renvoie l'assistant avec son connecteur |

Corps de création : `name`, `description`, `connectorId` (ou `null`), `answers` et `mission`
(`null` pour garder le texte composé). `answers` a toujours six champs : `when`, `task`, `result`,
`sources`, `storage`, `delivery`.

Refus propres : `409 name_taken`, `422 missing_answer`, `422 too_many_assistants`, `422 no_connector`, `422 invalid_key`, `409 upload_running`, `502 provider_unavailable`.

La suppression d'un espace (`DELETE /api/workspaces/:id`) refuse aussi un espace qui contient des
assistants, avec `409 not_empty`, tant que `withChildren` n'est pas demandé. `GET /api/workspaces` donne leur nombre dans `assistants`.

## Travaux et résultats

| Route | Droit | Effet |
| --- | --- | --- |
| `POST /api/assistants/:id/runs` | `ASSISTANT:EXPORT` | Lance un travail. Formulaire : `request` et jusqu'à 5 `files`. Répond `202` avec son identifiant |
| `GET /api/assistants/:id/runs` | `ASSISTANT:READ` | 20 derniers travaux, avec leurs fichiers sans contenu |
| `GET /api/workspaces/:id/runs?since=…` | `ASSISTANT:READ` | Travaux de l'espace depuis cette date, pour « Aujourd'hui » |
| `GET /api/runs/:id/files/:fileId` | `ASSISTANT:READ` | Télécharge un fichier, toujours en pièce jointe |
| `DELETE /api/runs/:id` | `ASSISTANT:READ`, et en être l'auteur ou avoir `ASSISTANT:DELETE` | Efface un travail terminé |

Refus propres : `409 not_uploaded`, `409 outdated`, `409 still_running`, `413 too_large`,
`429 too_many_runs`.

## Connecteurs

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/connectors` | ADMIN | Tous les détails sauf la clé, et le nombre d'assistants liés |
| `GET /api/connectors/choices` | `ASSISTANT:READ` | Nom, IA, modèle et état, pour choisir un connecteur |
| `POST /api/connectors/models` | ADMIN | Liste des modèles pour `provider` et `key`, ou pour un `connectorId` existant. N'enregistre rien |
| `POST /api/connectors` | ADMIN | Crée : `name`, `provider`, `key`, `model` |
| `PATCH /api/connectors/:id` | ADMIN | Change `name`, `model` ou `key` |
| `POST /api/connectors/:id/check` | ADMIN | Teste la clé et le modèle |
| `DELETE /api/connectors/:id` | ADMIN | Supprime le connecteur et sa clé |

« ADMIN » comprend SUPER_ADMIN, dans l'organisation choisie. Aucune réponse ne contient de clé, même
chiffrée. Seul `keyHint` donne ses quatre derniers caractères.

Refus propres : `409 name_taken`, `422 invalid_key`, `422 unknown_model`, `422 too_many_connectors`,
`502 provider_unavailable`.

## Interface commune aux IA (interne)

| Fonction | Effet |
| --- | --- |
| `listModels(key)` | Modèles proposés, avec leur nom |
| `upload(key, skill, existing?)` | Crée le skill ou sa nouvelle version |
| `exists(key, remoteId)` | Le skill est-il dans ce compte ? |
| `run(key, { model, upload, request, files, signal })` | Réponse et fichiers produits |

Chaque erreur d'un fournisseur est traduite en une des raisons de `run.failure`.
