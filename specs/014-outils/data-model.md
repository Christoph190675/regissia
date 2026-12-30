# Data Model: Outils des assistants

`tool` est partout l'identifiant définitif d'un outil du catalogue (`notion`, `gmail`, `google-drive`,
`google-sheets`, `google-agenda`). Le catalogue est dans le code, pas en base. Si un outil en est retiré,
il est indiqué comme indisponible.

## `organization_tool`

Outil activé par un ADMIN. Clé : `organization_id`, `tool`. Champ : `activated_at`. Effacé avec
l'organisation. La désactivation efface la ligne, les comptes reliés et les liaisons commencées.

## `tool_account`

| Champ | Type | Règles |
| --- | --- | --- |
| `organization_id`, `user_id`, `tool` | liens, texte | Clé de la table. Un seul compte par outil |
| `id` | identifiant | Lié au chiffrement des accès |
| `label` | texte | Compte dans l'application, si elle l'indique, 200 au maximum. Visible de la personne seule |
| `encrypted_tokens` | octets | Accès, renouvellement et expiration, chiffrés |
| `status` | texte | `linked` ou `to_relink` |
| `linked_at` | date | |

Effacé avec la personne, l'organisation ou la désactivation de l'outil.

## `tool_link`

Liaison commencée : `state_hash` (clé), `organization_id`, `user_id`, `tool`, `encrypted_verifier`,
`expires_at` (10 minutes). Effacée dès qu'elle sert, et par l'entretien existant quand elle expire.

## `tool_client`

Inscription de Regissia chez un éditeur qui la permet : `tool` (clé), `encrypted_client`, `created_at`.
Commune à toute l'application, sans donnée de client.

## `assistant_tool`

| Champ | Type | Règles |
| --- | --- | --- |
| `assistant_id`, `tool` | lien, texte | Clé de la table. Effacé avec l'assistant |
| `organization_id` | lien | Celui de l'assistant |
| `mode` | texte | `read` (réglage de départ) ou `approve` |

5 au maximum par assistant. La ligne reste si l'outil est désactivé, pour le signaler.

## `run_action`

| Champ | Type | Règles |
| --- | --- | --- |
| `id`, `organization_id`, `run_id` | identifiant, liens | Effacée avec le résultat |
| `tool`, `tool_name`, `action`, `action_title` | textes | Noms de l'outil et de l'action copiés, pour rester lisibles. `action` vaut `liste` quand la liste des actions n'a pas pu être lue |
| `changes` | booléen | Modification, ou simple consultation |
| `content` | JSON, dans son ordre d'origine | Contenu proposé, 100 Ko au maximum. Rempli pour une modification seulement |
| `status` | texte | Voir plus bas |
| `created_at`, `answered_at`, `finished_at` | dates | |

50 au maximum par travail. Lire le mode d'emploi d'une action ne compte pas et n'est pas noté. Ce que
l'application a répondu n'est jamais enregistré ici.

| État | Sens | Suite possible |
| --- | --- | --- |
| `waiting` | Accord demandé | `running`, `refused`, `expired`, `cancelled` |
| `running` | Demande envoyée à l'application | `done`, `failed`, `uncertain`, ou `cancelled` si un droit, un compte ou l'outil est retiré juste avant l'envoi |
| `done` | Réussie | |
| `failed` | Refusée par l'application ou injoignable | |
| `uncertain` | Modification sans réponse claire, à vérifier dans l'application | |
| `refused` | Refusée par la personne | |
| `expired` | Sans réponse après 15 minutes | |
| `cancelled` | Droit, compte ou outil retiré, ou travail interrompu | |

Au démarrage du serveur, `waiting` devient `cancelled`. `running` devient `uncertain` pour une
modification et `failed` pour une consultation.

## Tables existantes

`run` ne change pas : un travail qui attend un accord reste `running`, et l'attente se lit dans
`run_action`. L'empreinte d'un assistant sans outil ne change pas : il n'est pas à renvoyer.
