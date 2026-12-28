# Data Model: Connecteurs en plugins

Migration `0014_composants.sql`.

## `component` (nouvelle)

Composants installés. Ceux qui sont fournis ne sont pas en base.

| Champ | Type | Règles |
| --- | --- | --- |
| `organization_id` | lien | Supprimé avec l'organisation |
| `slug` | texte | Identifiant déclaré : minuscules, chiffres et tirets, 40 au maximum. Clé de la table avec l'organisation |
| `app`, `company` | texte | Noms de l'IA et du fournisseur, 60 caractères au maximum |
| `icon` | texte, facultatif | Image SVG, 10 000 caractères au maximum. À n'afficher que comme une image |
| `key_url` | texte | Adresse `https` où créer une clé |
| `hosts` | liste de textes | De 1 à 5 noms de domaine |
| `notice` | texte ou rien | Limite à signaler avant un lancement, 200 caractères au maximum |
| `keeps_assistants` | oui ou non | Le composant fournit l'envoi |
| `source` | texte | Le fichier, 1 Mo au maximum |
| `installed_at` | date | Installation ou dernier remplacement |

Les informations sont lues dans le fichier à l'installation, puis servies depuis la table : afficher une
liste n'exécute aucun code.

## `connector` (modifiée)

| Champ | Changement |
| --- | --- |
| `provider` | La contrainte qui limite à `anthropic` et `openai` est retirée. Un composant installé s'écrit `installe:<slug>` |
| `provider_app` | Nouveau. Nom de l'IA, pour l'afficher si le composant est absent. Mis à jour avec la clé |
| `accepted_hosts` | Nouveau, ou rien pour une IA fournie. Adresses acceptées à la saisie de la clé |

## `run` (modifiée)

`provider_app` et `provider_company`, nouveaux, copiés au lancement. Les lignes existantes sont remplies
avec les noms de Claude et de ChatGPT.

## `assistant_upload`

Inchangée. Aucune ligne pour une IA qui ne conserve pas les assistants.

## États

| Situation | Effet |
| --- | --- |
| Composant absent | État affiché « Plus pris en charge », déduit à la lecture. Rien n'est écrit dans le connecteur |
| Composant remplacé, mêmes adresses ou moins | Rien ne change |
| Composant remplacé, adresse ajoutée | Le connecteur s'affiche « Clé à ressaisir », tant que `accepted_hosts` ne contient pas toutes les adresses |
| Clé ressaisie | `accepted_hosts` reprend les adresses du composant |
| Composant retiré | Sa ligne est supprimée. Connecteurs, envois et résultats restent |
| Composant réinstallé | Les connecteurs revivent, si les adresses sont acceptées |
