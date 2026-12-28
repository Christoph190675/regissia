# Research: Connecteurs en plugins

Documentation lue et essai réalisé le 2026-12-28.

## Où sont les IA en dur aujourd'hui

`providers/index.ts`, la contrainte `connector_provider` et deux types de `schema.ts`, et l'objet
`providers` de `apps/web/src/assistants.ts`, lu par quatre écrans. Tout cela disparaît.

## Composants fournis

- **Decision**: un dossier par IA dans `src/providers/`, dont `index.ts` exporte le composant par défaut. Le serveur lit les dossiers au démarrage et vérifie chaque composant.
- **Rationale**: ajouter un dossier suffit. Le backend est exécuté par Node sans compilation, donc la lecture du dossier fonctionne en production.
- **Alternatives considered**: une liste d'imports, écartée car il faudrait la modifier à chaque ajout.

## Isoler les composants installés

- **Decision**: `quickjs-emscripten`, une machine neuve par action, dans un `Worker` de Node.
- **Rationale**: le code n'a accès qu'à ce qu'on lui donne, car QuickJS n'offre ni fichiers, ni réseau, ni `process`. WebAssembly borne sa mémoire. Le thread évite de bloquer l'application et peut être arrêté à tout moment.
- **Essai** (version 0.32.0, Node 22) : un appel asynchrone fourni par l'hôte fonctionne depuis un module. Une boucle sans fin est interrompue, un excès de mémoire donne une erreur, `import 'node:fs'` échoue, et ni `process`, ni `require`, ni `fetch` n'existent.
- **Alternatives considered**:
  - `node:vm` : ce n'est pas une protection contre un code hostile, selon la documentation de Node.
  - `isolated-vm` : isolement comparable, mais module natif (`gypfile`) à compiler ou à télécharger pour chaque système, dont Windows.
  - Un conteneur par composant : plus solide, mais demande un service de plus, à exploiter et à installer sur le PC de développement. À reconsidérer avant la mise en ligne.

## Appels vers l'IA

- **Decision**: une fonction `http` donnée au composant, exécutée par l'application avec `node:https`.
  - Adresses : noms de domaine exacts déclarés dans le composant, `https` et port 443 seulement, jamais une adresse IP.
  - Le nom est résolu par l'application, toute réponse non publique est refusée (`net.BlockList`), et la connexion se fait à l'adresse vérifiée, pour éviter un changement entre les deux.
  - Les redirections ne sont suivies que vers une adresse déclarée. La clé n'accompagne que les appels qui la demandent.
- **Clé** : le composant écrit `{{cle}}` dans un en-tête, et l'application le remplace au moment de l'envoi. La clé n'est remplacée ni dans l'adresse ni dans le corps, qui finissent plus facilement dans un journal.
- **Rationale**: sans cela, un ADMIN pourrait installer un composant qui renvoie la clé comme nom de modèle, alors que personne ne doit pouvoir la relire (007, FR-012).
- **Adresses liées à la clé** : un connecteur garde les adresses acceptées quand sa clé a été saisie. Si le composant en déclare une autre ensuite, la clé n'est plus utilisée et doit être saisie à nouveau. Un nouveau composant ne peut donc pas emporter une ancienne clé.

## Fichiers

- **Decision**: le composant ne reçoit que des références aux fichiers joints, qu'il place dans un appel (`file` ou `form`). Il peut garder la réponse d'un appel comme fichier produit, avec `saveAs`.
- **Rationale**: 50 Mo de fichiers n'ont pas à passer par la mémoire du composant, et l'écriture du composant est plus simple.

## Limites d'un composant installé

| Limite | Valeur |
| --- | --- |
| Fichier du composant | 1 Mo |
| Mémoire | 64 Mo |
| Calcul, hors attente | 10 secondes par action |
| Durée d'une action | 60 secondes, 30 minutes pour un lancement |
| Appels par action | 1 000 |
| Réponse lue comme texte | 10 Mo |
| Fichiers produits | 20 fichiers, 50 Mo, comme aujourd'hui |
| Actions simultanées par organisation | 10 |

`wait(ms)` permet d'attendre entre deux lectures d'un état, sans calcul.

## Gemini

- **Decision**: l'agent géré de Google, avec `@google/genai`. À chaque lancement : créer un environnement qui contient l'assistant (`.agents/skills/<nom>/SKILL.md`), y déposer les fichiers joints, lancer en arrière-plan, relire l'état, télécharger les fichiers produits, puis supprimer l'environnement.
- **Rationale**: c'est le seul moyen documenté de faire utiliser un skill à Gemini avec du code et la recherche web. Rien n'est conservé chez Google d'un lancement à l'autre, à part ce que son service garde de l'échange.
- **Pas d'envoi** : un agent enregistré fixe son modèle à la création et n'a pas de versions. Le changement de modèle d'un connecteur ne serait donc pas suivi par les assistants (007, histoire 4, scénario 8).
- **Modèles** : l'agent n'en accepte que quelques-uns, cités dans sa documentation. La liste proposée croise ceux du compte avec ceux-là.
- **Limites connues** : préversion, textes et images seulement en lecture. Google cite un coût habituel de 0,25 à 3,25 dollars par tâche, et jusqu'à 5 dollars environ.
- **À vérifier au moment du code** : l'effacement de l'échange lui-même, le dossier où l'agent range ses fichiers, et la forme des erreurs.
- Sources : https://ai.google.dev/gemini-api/docs/antigravity-agent, https://ai.google.dev/gemini-api/docs/agent-environment, https://ai.google.dev/gemini-api/docs/custom-agents

## Lancement sans envoi

- **Decision**: l'action d'envoi est facultative. Le contenu de l'assistant accompagne toujours la demande de lancement, et un composant qui l'a déjà envoyé l'ignore.
- **À l'écran** : l'état « Transmis à chaque lancement » remplace « À jour » et « À renvoyer ». L'information sur les données transmises et la facturation s'affiche au-dessus du lancement.

## Désigner un composant

- **Decision**: `provider` garde `anthropic` et `openai`. Un composant installé est désigné par `installe:` et son identifiant.
- **Rationale**: aucune donnée à convertir, et une IA fournie plus tard ne peut pas prendre la place d'un composant installé du même nom.
