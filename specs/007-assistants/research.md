# Research: Assistants

Documentation des fournisseurs lue le 2026-12-26.

## Format exporté

- **Decision**: un dossier avec un seul fichier `SKILL.md`. En tête, `name` et `description`. Dans le corps, le nom de l'assistant, le contexte de l'espace, puis la mission.
- **Rationale**: c'est le minimum du format ouvert (https://agentskills.io/specification), accepté par Claude, ChatGPT et Gemini.
- **Nom**: 64 caractères, minuscules sans accent, chiffres et tirets. « claude » et « anthropic » sont retirés, car Claude les refuse. S'il ne reste rien : `assistant-` et la fin de l'identifiant.
- **Description**: 1 024 caractères au maximum chez les fournisseurs. 200 pour la description, 700 pour « Quand faut-il l'utiliser ? » et la phrase de liaison tiennent dans cette limite, donc rien n'est coupé. Les chevrons `<` et `>` sont remplacés par « ‹ » et « › ».
- **Téléchargement**: un ZIP dont le dossier porte le même nom que l'assistant, ce que Claude exige.

## Mission et contexte

- **Decision**: même principe que le contexte des espaces. Les réponses sont enregistrées, le texte est composé à la lecture, et seul un texte corrigé à la main est gardé. Le contexte est lu avec `readContext` et n'est jamais copié dans l'assistant.
- **Rationale**: un changement de l'espace se voit aussitôt, sans mise à jour en cascade.

## Savoir si un envoi est à jour

- **Decision**: enregistrer à l'envoi l'empreinte (SHA-256) du contenu exporté, et la comparer à celle du contenu actuel.
- **Rationale**: tout changement est détecté, y compris dans un espace parent, sans rien surveiller.
- **Nom chez le fournisseur**: fixé au premier envoi et conservé, car une nouvelle version doit garder le même nom. Il contient la fin de l'identifiant, ce qui évite de confondre deux assistants homonymes.
- **Skill supprimé chez le fournisseur**: recréé au prochain envoi.

## Clés d'API

- **Decision**: chiffrement AES-256-GCM avec le module `crypto` de Node. La clé de chiffrement vient d'un nouveau réglage, `CONNECTOR_SECRET`, et l'identifiant du connecteur est lié au texte chiffré.
- **Rationale**: une copie de la base ne suffit pas à lire les clés, et une clé chiffrée ne peut pas être déplacée d'un connecteur à un autre.
- **Alternatives considered**: réutiliser `AUTH_SECRET`, écarté car le changer rendrait toutes les clés illisibles. Un coffre-fort externe, écarté car il ajoute un service.
- **Journal**: les erreurs des bibliothèques ne sont jamais journalisées telles quelles. Seuls le type, le code et l'identifiant de la demande sont gardés.

## Liste des modèles

- **Decision**: demandée au fournisseur avec la clé saisie, au moment de l'ajout ou de la modification. Rien n'est enregistré à cette étape. À l'enregistrement, la clé et le modèle sont vérifiés à nouveau.
- **Claude**: la liste donne un nom lisible et des capacités, utilisées pour filtrer quand elles sont connues.
- **OpenAI**: la liste ne donne que des identifiants. Les familles sans rapport (images, voix, recherche sémantique, modération) sont écartées.

## Lancer un assistant

- **Decision**: le backend transmet la demande avec le skill envoyé, l'exécution de code et la recherche web du fournisseur. La demande nomme l'assistant à utiliser et demande une réponse en texte simple.
  - **Claude**: une réponse en flux continu, reprise quand l'IA fait une pause, 10 fois au maximum.
  - **OpenAI**: une réponse en arrière-plan, dont l'état est relu régulièrement.
- **Limites**: 30 minutes par travail, 5 travaux à la fois par organisation, pour borner la dépense en cas d'erreur.
- **Où tourne le travail**: dans le serveur de l'application, avec son état en base. Une file d'attente séparée serait un service de plus pour un seul serveur. Au démarrage, un travail resté « en cours » est marqué comme interrompu.
- **Suivi à l'écran**: la page relit l'état toutes les 3 secondes tant qu'un travail est en cours.

## Fichiers

- **Decision**: gardés en base, dans une table à part. 5 fichiers joints de 10 Mo au maximum, 20 fichiers produits et 50 Mo par résultat.
- **Rationale**: aucun stockage à installer, et ils disparaissent avec l'assistant. À revoir si le volume grandit.
- **Dépassement**: un fichier trop gros n'est pas gardé, et le résultat le dit.
- **Réception**: le formulaire est lu avec les fonctions de Node, sans dépendance.
- **Téléchargement**: toujours en pièce jointe, jamais ouvert dans la page, car le contenu vient d'une IA.
- **Chez le fournisseur**: les fichiers joints et produits y sont effacés après récupération. Un échec d'effacement est journalisé sans bloquer le résultat.

## Passage d'« agent » à « assistant »

- **Decision**: une migration crée le rôle `ASSISTANT`, y recopie les claims possibles et ceux de chaque compte, puis supprime `AGENT`.
- **Rationale**: une copie est plus sûre qu'un renommage, car la table des claims dépend du rôle par deux chemins à la fois.

## Tests sans vraie IA

- **Decision**: `AI_TEST_URL` dirige les appels vers une fausse IA locale, `apps/api/test/fake-ai.ts`, qui répond comme les API de Claude et d'OpenAI. Elle sert aux tests de l'API et aux parcours, et passe par les vraies bibliothèques. L'application refuse de démarrer si ce réglage est présent en production.
