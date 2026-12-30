# API: outils

Refus communs : `401 signed_out`, `403 forbidden`, `404 not_found` pour ce qui n'est pas dans
l'organisation, `400 invalid_request`. Aucune réponse ne contient un accès, même chiffré.

## Outils de l'organisation

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/tools` | `ASSISTANT:READ` | Outils actifs : `id`, `name`, `company`, `icon`, `summary`, `onlyWith` (identifiant et nom de chaque IA), `similar`. Pour un ADMIN, tout le catalogue, avec `active`, `configured`, nombre d'assistants et de comptes reliés |
| `PUT /api/tools/:tool` | `ADMIN` | Active. `409 not_configured` si un réglage manque |
| `DELETE /api/tools/:tool` | `ADMIN` | Désactive, et efface les comptes reliés |

## Comptes reliés

Toujours ceux de la personne connectée, dans l'organisation affichée.

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/tool-accounts` | connecté | `tool`, `name`, `label`, `status`, `linkedAt` |
| `POST /api/tool-accounts/:tool/link` | `ASSISTANT:EXPORT` | Rend `url`, la page de l'application |
| `POST /api/tool-accounts/finish` | `ASSISTANT:EXPORT` | `state` et `code`, ou `error`, avec `iss` si l'éditeur le donne. Termine la liaison |
| `GET /api/tool-accounts/:tool/actions` | `ASSISTANT:EXPORT` | Actions à jour : `name`, `title`, `description`, `changes` |
| `DELETE /api/tool-accounts/:tool` | connecté | Efface, et annule chez l'éditeur si possible. `revoked` dit si c'est fait, sinon `manageUrl` indique où |

Refus propres : `409 tool_inactive`, `409 not_linked`, `409 to_relink`, `410 link_expired` (valeur
inconnue, déjà utilisée, expirée, d'une autre personne ou organisation), `422 access_denied` (refus),
`422 missing_scope` (autorisation décochée), `502 tool_unavailable`.

## Assistants et connecteurs

- `POST /api/workspaces/:id/assistants` et `PATCH /api/assistants/:id` : `tools`, de 0 à 5 `{ tool, mode }` différents. Ajouter un outil inactif donne `422 unknown_tool`, mais garder celui qui l'est devenu est permis.
- `GET /api/assistants/:id` : `tools`, avec `available`, `compatible`, `reason`, `onlyWith`, et `account` : état du compte de la personne connectée.
- Les connecteurs gagnent `usesTools` et, pour un ADMIN, `assistantsWithTools`. Les modèles proposés gagnent `usesTools`.

## Travaux

- `POST /api/assistants/:id/runs` : champ `tools`, répété pour chaque outil gardé pour ce lancement. Un outil que l'assistant n'a pas donne `400`. Refus propres : `409 tool_inactive`, `409 tool_incompatible`, `409 not_linked`, `409 to_relink`, avec `tool`. Rien n'est alors lancé.
- `GET /api/assistants/:id/runs` : chaque travail gagne `actions`. `content` n'est rendu qu'à la personne qui a lancé le travail.
- `GET /api/workspaces/:id/runs` : chaque travail gagne `waiting`. Ceux qui attendent sont en premier.
- `POST /api/runs/:id/actions/:actionId` : `{ accept }`, droit `ASSISTANT:EXPORT`. `403 forbidden` si la personne n'a pas lancé le travail, `409 already_answered` si la demande n'attend plus.
