# Data Model: Compétences

Comme pour les autres tables, chaque lien porte aussi sur `organization_id` : relier une compétence à un
assistant d'une autre organisation est impossible, même en cas d'erreur dans le code.

## `competence`

| Champ | Type | Règles |
| --- | --- | --- |
| `organization_id` | lien | Supprimée avec l'organisation |
| `name` | texte | Une ligne, 60 caractères au maximum, unique dans l'organisation sans tenir compte de la casse |
| `description` | texte | « Quand l'utiliser ? », 1 000 |
| `activity` | texte | 20 000 |
| `audience` | texte | Destinataires, 2 000 |
| `checks` | texte | Vérifications, 2 000 |
| `limits` | texte | Limites, 2 000 |
| `created_at`, `updated_at` | dates | |

`audience`, `checks` et `limits` ne peuvent être vides que pour une compétence issue d'une mission. Une
création ou une modification qui laisserait un champ vide est refusée.

500 compétences au maximum par organisation.

## `assistant_competence`

| Champ | Type | Règles |
| --- | --- | --- |
| `assistant_id`, `competence_id` | liens | Clé de la table. Effacé avec l'un ou l'autre |
| `organization_id` | lien | Le même pour les deux |

20 au maximum par assistant. L'ordre d'affichage et d'export est celui des noms.

## `assistant`

Retirés : `answer_when`, `answer_task`, `answer_result`, `answer_sources`, `answer_storage`,
`answer_delivery` et `mission`.

## Reprise de l'existant

Pour chaque assistant :

| Compétence | Valeur |
| --- | --- |
| `name` | Nom de l'assistant, numéroté s'il est déjà pris (« Devis (2) ») |
| `description` | `answer_when` |
| `activity` | `mission`, ou le texte composé avec les six réponses |
| `audience`, `checks`, `limits` | vides, affichés « À compléter » |

`assistant_upload`, `run` et `run_file` ne changent pas.

## Changements d'état

| Situation | Effet |
| --- | --- |
| Compétence modifiée, ajoutée, retirée ou supprimée | L'empreinte des assistants concernés diffère : ils sont à renvoyer |
| Dernière compétence retirée | L'assistant est conservé, mais ne peut plus être téléchargé, envoyé ni lancé |
| Travail en cours | Il continue avec les compétences du moment de son lancement |
