# API: compétences

Refus communs : `401 signed_out`, `403 forbidden`, `404 not_found` pour ce qui n'est pas dans
l'organisation, `400 invalid_request`.

## Compétences

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/competences` | `ASSISTANT:READ` | Liste : `id`, `name`, `description`, `complete`, nombre d'assistants |
| `GET /api/competences/:id` | `ASSISTANT:READ` | Les six textes, `text` (consignes reçues par l'IA) et les assistants qui l'utilisent (`id`, `name`, espace) |
| `POST /api/competences/preview` | `ASSISTANT:READ` | Compose `text` à partir des six textes, sans rien enregistrer |
| `POST /api/competences` | `ASSISTANT:CREATE` | Crée. Les six textes sont obligatoires |
| `PATCH /api/competences/:id` | `ASSISTANT:WRITE` | Change les champs envoyés et eux seuls |
| `DELETE /api/competences/:id` | `ASSISTANT:DELETE` | Supprime, et la retire des assistants |
| `GET /api/competences/:id/skill` | `ASSISTANT:EXPORT` | Télécharge le ZIP |

Refus propres : `409 name_taken`, `422 missing_answer`, `422 too_many_competences`.

`PATCH` est refusé avec `missing_answer` si la compétence obtenue a encore un texte vide.

## Assistants

- `POST /api/workspaces/:id/assistants` et `PATCH /api/assistants/:id` : `competenceIds`, de 0 à 20 identifiants différents, remplace `answers` et `mission`. Une compétence supprimée ou d'une autre organisation donne `422 unknown_competence`, et rien n'est enregistré.
- `GET /api/assistants/:id` : `competences` (`id`, `name`, `description`, `complete`) remplace `answers`, `mission` et `correctedFrom`.
- `GET /api/assistants/:id/skill`, `POST …/upload` et `POST …/runs` : `422 no_competence` pour un assistant sans compétence.
- `POST /api/assistants/mission` est retirée.
