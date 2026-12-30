# Research: Outils des assistants

Documentation lue le 2026-12-30, parfois dans une copie plus ancienne. Rien n'a été essayé avec un vrai compte.

## Qui exécute les actions

- **Decision**: Regissia, à la demande de l'IA. Les branchements MCP propres à chaque IA ne sont pas utilisés.
- **Rationale**: Claude ne décrit pas d'accord avant une action dans son branchement, et tous demandent de leur confier l'accès de la personne. En passant par Regissia, une même règle vaut partout, et une IA fournie plus tard n'a besoin que de savoir appeler une fonction.
- **Alternatives considered**: le branchement de chaque IA, moins de code mais trois comportements, et des accès transmis à des tiers.

## Ce que l'IA reçoit

- **Decision**: deux fonctions fixes, décrites dans [contracts/outil.md](./contracts/outil.md). La liste des actions permises, avec une ligne chacune, accompagne la demande. L'IA lit le mode d'emploi d'une action avant de s'en servir.
- **Rationale**: Notion annonce plus de 60 actions et Gmail 25. OpenAI conseille moins de 20 fonctions au départ. Une fonction par action coûterait cher à chaque échange, et chaque IA accepte une partie différente des descriptions d'arguments. Ici, les arguments sont un texte JSON, vérifié par l'application elle-même.
- **Coût** : un échange de plus avant la première utilisation d'une action.
- **Alternatives considered**: une fonction par action ; un choix d'actions par assistant, trop technique pour la personne.

## Dialogue avec chaque IA

| IA | Demande d'action | Réponse |
| --- | --- | --- |
| Claude | `stop_reason: tool_use` | bloc `tool_result`, avec le même espace de travail |
| ChatGPT | élément `function_call` | `function_call_output` et `previous_response_id`, même espace de travail |
| Gemini | état `requires_action` | `function_result`, `previous_interaction_id` et le même environnement |

Pour Gemini, donner une liste d'outils peut remplacer celle d'origine : code, recherche web et lecture de
pages y sont donc répétés. Plusieurs demandes d'un même échange sont traitées l'une après l'autre.

Sources : https://platform.claude.com/docs/en/agents-and-tools/tool-use/code-execution-tool,
https://developers.openai.com/api/docs/guides/function-calling,
https://ai.google.dev/gemini-api/docs/antigravity-agent

## Bibliothèque MCP

- **Decision**: `@modelcontextprotocol/client`, version 2.6.0.
- **Rationale**: bibliothèque officielle, qui contient les versions 2025-11-25 et 2026-07-28 du standard et l'autorisation. `zod` et `jose`, dont elle dépend, sont déjà installés par d'autres.
- **Alternatives considered**: l'ancien paquet `@modelcontextprotocol/sdk`, qui ajoute un serveur web entier ; écrire le dialogue soi-même, à reprendre à chaque évolution du standard.

## Consultation ou modification

- **Decision**: chaque outil du catalogue nomme les actions vérifiées comme de simples consultations. Toute autre, inconnue comprise, est une modification.
- **Rationale**: le standard demande de ne pas se fier aux indications d'un outil sans raison de lui faire confiance. Une erreur ne peut ainsi que demander un accord de trop.
- **Sources**: https://modelcontextprotocol.io/specification/latest/server/tools.md

## Google

- **Decision**: les quatre outils officiels, à leur adresse `/mcp/v1self`.
- **Rationale**: l'adresse `/mcp/v1` offre plus d'actions, dont l'envoi de mail, mais Google y pose ses propres questions de confirmation au milieu d'une action. `/mcp/v1self` retire les actions qui en demandent toujours une. Certaines peuvent encore en demander : elles échouent, et l'assistant en est informé.
- **Ce que cela retire** : envoyer, répondre et transférer un mail ; partager un fichier ; supprimer un événement.
- **Inscription** : un identifiant créé dans Google Cloud, avec l'option « Use this client for an AI-powered agent », obligatoire. Autorisations demandées outil par outil. Une case décochée par la personne est détectée au retour, et la liaison est refusée avec une explication.
- **Durée** : en mode test, l'accord expire au bout de 7 jours.
- **Sources**: https://developers.google.com/workspace/guides/configure-mcp-servers, https://developers.google.com/workspace/guides/mcp-server-tools, https://support.google.com/cloud/answer/15549945

## Notion

- **Decision**: `https://mcp.notion.com/mcp`. Regissia s'y inscrit seul à la première liaison et garde cette inscription.
- **Rationale**: Notion documente ce parcours pour les applications tierces et demande de réutiliser l'inscription. Rien n'est à régler dans `.env`.
- **Renouvellement** : chaque accès dure environ 8 heures et son renouvellement remplace le précédent. En rejouer un ancien annule tout : une seule demande à la fois par compte, avec un verrou en base, et les nouveaux accès sont enregistrés dans la même opération.
- **Source**: https://developers.notion.com/guides/mcp/build-mcp-client

## Relier un compte

- **Decision**: la page de l'application s'ouvre dans un nouvel onglet et revient sur `/outils/retour`, une page de Regissia. Celle-ci termine la liaison auprès du backend, avec l'organisation affichée.
- **Rationale**: l'onglet de départ garde la demande et les fichiers déjà choisis. Terminer depuis la page permet de vérifier la personne et l'organisation, y compris pour un SUPER_ADMIN qui en a changé entre-temps.
- **Protection** : valeur aléatoire à usage unique, liée à la personne, à l'organisation et à l'outil, valable 10 minutes, et preuve PKCE. L'onglet de départ s'ouvre sans délai, sinon Safari le bloque.

## Chiffrement

- **Decision**: `CONNECTOR_SECRET`, avec une clé dérivée propre aux outils.
- **Rationale**: aucun réglage obligatoire de plus, et un accès recopié à la place d'une clé d'IA ne s'ouvre pas. Changer `CONNECTOR_SECRET` oblige aussi à relier de nouveau les comptes.

## Attendre un accord

- **Decision**: le travail reste en cours. Il relit la demande en base chaque seconde, avec les droits, le compte et l'outil. L'attente ne compte pas dans les 30 minutes d'un travail, limité à 3 heures en tout.
- **Rationale**: aucun mécanisme de plus. Un droit ou un compte retiré est vu aussitôt.
- **15 minutes** : l'espace de travail de ChatGPT est réglé pour s'effacer après 20 minutes sans activité.
- **Une seule fois** : la réponse ne s'enregistre que si la demande attend encore. L'action est marquée « en cours » avant l'appel, et n'est jamais relancée. Un échec sans réponse claire est marqué « à vérifier ».
