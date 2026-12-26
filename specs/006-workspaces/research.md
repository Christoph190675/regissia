# Research: Apparence et contexte des espaces de travail

## Suivre les changements des parents

- **Decision**: enregistrer les réponses propres à chaque espace, et composer le texte à chaque lecture. N'enregistrer que les textes corrigés à la main, avec le texte composé au moment de la correction.
- **Rationale**: un changement ou un déplacement dans un parent se voit aussitôt partout, sans mise à jour en cascade ni risque d'oubli. Un texte corrigé est à revoir quand le texte composé n'est plus celui qui a servi de base.
- **Alternatives considered**: enregistrer chaque texte et réécrire tous les descendants à chaque changement, ce qui est plus long et plus fragile.
- **Conséquence**: si une version future change le modèle de texte, les textes corrigés seront signalés comme à revoir.

## Où composer le texte

- **Decision**: dans le backend seulement. L'écran lui envoie les réponses et affiche le texte reçu.
- **Rationale**: les agents liront ce texte depuis le backend. Une seconde version du modèle dans le navigateur finirait par différer.
- **Alternatives considered**: code partagé entre les deux applications, écarté car il n'existe pas de module commun et le besoin est d'une fonction.

## Où ranger les données

- **Decision**: des colonnes dans `workspace`.
- **Rationale**: un espace a un seul contexte, qui disparaît avec lui.
- **Alternatives considered**: une table `workspace_context`, qui n'apporterait qu'une jointure.

## Lire le contexte

- **Decision**: une route à part pour l'espace ouvert. La liste ne renvoie que l'apparence.
- **Rationale**: la liste contient jusqu'à 1 000 espaces, leurs textes la rendraient très lourde.

## Icônes et couleurs

- **Decision**: 12 icônes SVG dessinées dans le code et 9 couleurs assez foncées pour un texte blanc.
- **Rationale**: aucun fichier ni service externe, et le même rendu partout, contrairement aux emojis.
- **Proposition d'office**: l'apparence du parent pour un sous-espace. À la racine, le dossier et une couleur qui change d'un espace à l'autre.

## Alerte sur les contradictions

- **Decision**: l'afficher dès qu'une question a une réponse héritée et une réponse propre, dans le parcours et dans l'espace ouvert.
- **Rationale**: un changement chez le parent peut créer une contradiction après la validation.
