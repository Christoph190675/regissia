# Data Model: Apparence et contexte des espaces de travail

## `workspace` (colonnes ajoutées)

| Champ | Type | Règles |
| --- | --- | --- |
| `description` | texte | Facultatif, vide par défaut. 200 caractères au maximum, sur une ligne |
| `icon` | texte | Une des icônes connues, `folder` par défaut (apparence neutre) |
| `color` | texte | Une des couleurs connues, `plum` par défaut (apparence neutre) |
| `answer_identity` | texte | Réponse propre à la question 1, vide si aucune. 500 caractères au maximum |
| `answer_audience` | texte | Réponse propre à la question 2, mêmes règles |
| `answer_priority` | texte | Réponse propre à la question 3, mêmes règles |
| `instructions` | texte ou rien | Texte corrigé à la main, jamais vide, 20 000 caractères au maximum. Rien si le texte composé convient |
| `instructions_base` | texte ou rien | Texte composé au moment de la correction. Rempli si et seulement si `instructions` l'est |

Les limites de longueur sont vérifiées à l'entrée de l'API.

## Contexte calculé

- **Réponses héritées** : pour chaque question, les réponses non vides des espaces parents, de la racine au plus proche.
- **Texte composé** : pour chaque question répondue, son titre puis les réponses héritées et la réponse propre, une par ligne.
- **Instructions** : `instructions` si présent, sinon le texte composé.
- **Complet** : chaque question a au moins une réponse, héritée ou propre.
- **À revoir** : `instructions_base` est différent du texte composé actuel.

## Changements d'état

| Situation | Effet |
| --- | --- |
| Espace existant avant la migration | Aucune réponse, apparence neutre |
| Création | Refusée si le contexte n'est pas complet |
| Contexte modifié | Refusé s'il n'est pas complet. Le texte est gardé comme correction s'il diffère du texte composé |
| Réponse d'un parent modifiée, ou espace déplacé | Rien n'est écrit : le texte composé change, une correction devient « à revoir » |
| Espace supprimé | Tout disparaît avec lui |
