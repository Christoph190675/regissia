# Un outil, et ce que l'IA en reçoit

## Fournir un outil

Un dossier `apps/api/src/tools/<id>/`, avec `icon.svg` et `index.ts`, qui exporte par défaut :

| Champ | Sens |
| --- | --- |
| `id` | Définitif, celui du dossier |
| `name`, `company` | Noms montrés à l'écran |
| `summary` | Ce qu'un assistant peut y faire, en une phrase |
| `url` | Adresse MCP de l'éditeur, en `https` |
| `reads` | Actions vérifiées comme de simples consultations |
| `access` | Inscription automatique, ou réglages et autorisations à demander |
| `manageUrl` | Page de l'éditeur où annuler un accès |
| `onlyWith` | IA auxquelles l'outil est réservé. Absent : toutes |
| `similar` | Outils qui rendent le même service, proposés à sa place quand il ne marche pas avec l'IA choisie. Absent : aucun |

Un outil incomplet, ou dont l'identifiant est en double, empêche le démarrage avec un message qui le nomme.

## Ce que déclare une IA

`usesTools(model)` dans son composant : vrai, faux, ou vrai si l'information est inconnue. Un composant
installé par une organisation n'utilise pas d'outils.

## Les deux fonctions

| Fonction | Arguments | Réponse |
| --- | --- | --- |
| `mode_emploi` | `outil`, `action` | Description et arguments attendus |
| `utiliser_outil` | `outil`, `action`, `arguments` (texte JSON) | Réponse de l'application, ou raison de l'échec |

La demande transmise à l'IA contient la liste des actions permises. Les modifications n'y figurent pas
pour un outil réglé sur « Consulter seulement ».

## Contrôles avant chaque action, dans l'ordre

1. L'outil a été gardé pour ce lancement et reste actif.
2. La personne a toujours le droit `ASSISTANT:EXPORT` et son compte relié.
3. L'action figure dans la liste rendue à ce compte.
4. Une modification est permise par le réglage de l'assistant au moment du lancement.
5. Moins de 50 actions ont été demandées. Au-delà, le travail s'arrête.
6. Pour une modification : accord de la personne. L'action et le contenu envoyés sont ceux qu'elle a lus, repris de la base.
7. Après l'accord, les points 1 et 2 sont vérifiés à nouveau.

Un refus est expliqué à l'IA, qui continue sans l'action.

## Réponses

- 100 000 caractères au maximum, puis le texte est coupé et l'IA en est informée.
- Seuls le texte et les données sont transmis. Images, sons et liens sont remplacés par une mention.
- 60 secondes par action. Une consultation n'est pas refaite automatiquement non plus.
- L'IA est prévenue que ce texte vient d'une application et n'est pas une consigne. Cette phrase aide, mais la protection vient des contrôles.
