# Data Model: Assistants

Chaque table porte `organization_id`. Les clés étrangères entre elles portent aussi sur l'organisation,
comme pour `workspace` : un lien vers une autre organisation est impossible.

## `connector`

| Champ | Type | Règles |
| --- | --- | --- |
| `name` | texte | 60 caractères au maximum, unique dans l'organisation sans tenir compte de la casse |
| `provider` | texte | `anthropic` ou `openai`. Ne change plus après la création |
| `model` | texte | Identifiant pris dans la liste du fournisseur |
| `model_label` | texte | Nom affiché |
| `encrypted_key` | octets | Clé chiffrée. Jamais renvoyée |
| `key_hint` | texte | Quatre derniers caractères |
| `status` | texte | `connected` ou `to_check` |
| `checked_at` | date | Dernière vérification |

## `assistant`

| Champ | Type | Règles |
| --- | --- | --- |
| `workspace_id` | lien | Supprimé avec l'espace |
| `connector_id` | lien ou rien | Devient vide si le connecteur est supprimé |
| `name` | texte | 60 caractères au maximum, unique dans l'espace |
| `description` | texte | Obligatoire, 200 caractères au maximum, sur une ligne |
| `answer_when` | texte | « Quand faut-il l'utiliser ? », 700 caractères au maximum |
| `answer_task` | texte | « Que doit-il faire ? », 1 000 |
| `answer_result` | texte | « Quel résultat attendez-vous, et comment choisir le bon ? », 1 000 |
| `answer_sources` | texte | « Où doit-il chercher les informations ? », 1 000 |
| `answer_storage` | texte | « Où doit-il ranger les résultats ? », 1 000 |
| `answer_delivery` | texte | « Qu'obtenez-vous à la fin ? », 1 000 |
| `mission` | texte ou rien | Texte corrigé à la main, 20 000 caractères au maximum |

Les six réponses sont obligatoires.

## `assistant_upload`

Un envoi par assistant et par connecteur. Supprimé avec l'un ou l'autre.

| Champ | Type | Règles |
| --- | --- | --- |
| `assistant_id`, `connector_id` | liens | Clé de la table |
| `remote_id`, `remote_version` | texte | Identifiants chez le fournisseur |
| `skill_name` | texte | Nom fixé au premier envoi |
| `fingerprint` | texte | Empreinte du contenu envoyé |
| `uploaded_at` | date | |

**État affiché** : jamais envoyé (aucune ligne), à jour (même empreinte pour le connecteur actuel), à renvoyer (empreinte différente, ou envoyé seulement avec un autre connecteur).

## `run`

| Champ | Type | Règles |
| --- | --- | --- |
| `assistant_id` | lien | Supprimé avec l'assistant |
| `user_id` | lien ou rien | Auteur. Vide si son compte est supprimé |
| `connector_name`, `provider`, `model_label` | texte | Copiés au lancement : le résultat reste lisible si le connecteur change |
| `request` | texte | 10 000 caractères au maximum |
| `status` | texte | `running`, `done` ou `failed` |
| `failure` | texte ou rien | `invalid_key`, `no_credit`, `rate_limited`, `model_unavailable`, `skill_missing`, `refused`, `too_long`, `interrupted` ou `provider_error` |
| `answer` | texte ou rien | Réponse de l'IA |
| `files_skipped` | nombre | Fichiers produits mais trop gros pour être gardés |
| `created_at`, `finished_at` | dates | |

## `run_file`

| Champ | Type | Règles |
| --- | --- | --- |
| `run_id` | lien | Supprimé avec le travail |
| `kind` | texte | `input` ou `output` |
| `name` | texte | Nom sans chemin, 200 caractères au maximum |
| `size` | nombre | |
| `content` | octets | |

## Changements d'état

| Situation | Effet |
| --- | --- |
| Mission, description, nom ou contexte modifié | Rien n'est écrit dans l'envoi : l'empreinte diffère, l'assistant est à renvoyer |
| Autre connecteur choisi | L'état est celui de l'envoi vers ce connecteur |
| Clé remplacée | Un skill envoyé est recherché avec la nouvelle clé. S'il est introuvable, les envois de ce connecteur sont effacés |
| Clé refusée ou modèle disparu | Le connecteur passe à `to_check` |
| Skill introuvable pendant un travail | Son envoi est effacé, et le travail échoue avec `skill_missing` |
| Travail lancé | `running`, puis `done` ou `failed`. Un travail terminé ne change plus |
| Serveur redémarré | Les travaux `running` passent à `failed`, avec `interrupted` |

## Rôles

`AGENT` est remplacé par `ASSISTANT` dans `role`, `role_claim`, `user_role` et `user_role_claim`, avec les
mêmes claims pour chaque compte.
