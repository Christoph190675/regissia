# Feature Specification: Outils des assistants

**Feature Branch**: `feat/#14-outils`

**Created**: 2026-12-30

**Status**: À valider par Christoph. Trois choix proposés, voir « Clarifications ».

**Input**: User description: "On va faire la feature concernant les outils. Est-ce qu'un outil (accès aux mails, à un tableur, à un Notion, etc.) dépend du moteur de l'IA, ou peut-on envisager une configuration dans Regissia pour les importer par la suite dans n'importe quelle IA ?" Puis : "Ok, on va les gérer dans Regissia avec MCP comme base commune."

Aujourd'hui, un assistant travaille avec sa demande et les fichiers qu'on lui joint. Avec un outil, il
peut aussi chercher une information dans une application de la personne, comme ses mails ou Notion, et
y agir si elle l'accepte. L'outil se configure une fois dans Regissia et sert ensuite avec Claude,
ChatGPT ou Gemini.

Quelques mots à distinguer :

- **Connecteur** : relie Regissia à une IA (existe déjà).
- **Outil** : relie un assistant à une application, comme Gmail ou Notion.
- **Action** : ce qu'un outil sait faire. Une action **consulte** (lire un mail) ou **modifie** (créer un brouillon, changer une cellule).
- **Compte relié** : l'autorisation donnée par une personne à Regissia d'utiliser son compte dans une application.
- **MCP** : le standard ouvert qui permet à une IA d'utiliser une application. Il n'est cité à l'écran que pour ajouter un outil par son adresse.

**Hors périmètre** : les outils Microsoft 365 au catalogue, les outils installés sur un ordinateur ou un
réseau privé, l'écriture d'un outil dans Regissia, les travaux programmés, le partage d'un même compte
relié entre plusieurs personnes, et les outils avec une IA installée par un ADMIN (composant installé
de la fonctionnalité [009](../009-connecteurs-plugins/spec.md)).

## Clarifications

### Session 2026-12-30

- Q: Un outil dépend-il de l'IA ? → A: Non. Christoph : les outils sont gérés dans Regissia, avec MCP comme base commune.
- Q: Quel compte l'assistant utilise-t-il ? → **À confirmer.** Écrit ici : l'ADMIN choisit les outils de l'organisation, et chaque personne relie son propre compte.
- Q: Que peut faire un assistant dans une application ? → **À confirmer.** Écrit ici : il consulte librement, et demande l'accord de la personne avant chaque modification.
- Q: Quels outils en premier ? → **À confirmer.** Écrit ici : Notion et Google (Gmail, Drive, Sheets, Agenda), plus l'ajout d'un autre outil par son adresse MCP.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Choisir les outils de l'organisation (Priority: P1)

Sur la page « Outils », un ADMIN active les applications que les assistants de son organisation
pourront utiliser. Il les prend dans un catalogue, ou en ajoute une autre par son adresse.

**Why this priority**: rien ne sort de l'organisation sans que son ADMIN l'ait permis.

**Independent Test**: activer un outil du catalogue, en ajouter un par son adresse, puis vérifier qu'une
autre organisation ne voit aucun des deux.

**Acceptance Scenarios**:

1. **Given** un ADMIN, **When** il ouvre « Outils », **Then** il voit le catalogue, avec pour chaque outil son icône, ce qu'il permet et s'il est actif. Aucun n'est actif au départ.
2. **Given** un outil du catalogue, **When** il l'active, **Then** l'écran dit d'abord quelles données pourront être lues ou modifiées et par qui elles seront reçues. L'outil est ensuite proposé dans les assistants.
3. **Given** un outil absent du catalogue, **When** il saisit un nom et une adresse MCP, **Then** l'écran avertit que Regissia n'a pas vérifié cet outil, et ne l'ajoute qu'après confirmation.
4. **Given** une adresse injoignable, non chiffrée, située sur un réseau privé ou qui n'est pas celle d'un outil MCP, **When** il l'ajoute, **Then** un message l'explique et rien n'est enregistré.
5. **Given** un outil utilisé, **When** il le désactive, **Then** la confirmation indique combien d'assistants et de comptes reliés sont concernés. Les accès à cet outil sont effacés.
6. **Given** une personne qui n'est pas ADMIN, **When** elle utilise l'application, **Then** ces réglages sont cachés et refusés.

---

### User Story 2 - Relier son compte (Priority: P1)

Une personne relie son compte Notion ou Google à Regissia. Elle donne son accord sur la page de
l'application concernée et ne confie jamais son mot de passe à Regissia.

**Why this priority**: sans autorisation, un outil ne donne accès à rien.

**Independent Test**: relier un compte, vérifier qu'un collègue ne peut pas s'en servir, le retirer et
constater que l'outil n'est plus utilisable.

**Acceptance Scenarios**:

1. **Given** un outil actif, **When** la personne choisit « Relier mon compte », **Then** elle est conduite sur la page de l'application, y donne son accord, puis revient dans Regissia, où l'outil est indiqué comme relié.
2. **Given** cette page, **When** elle refuse ou la ferme, **Then** rien n'est relié et elle peut recommencer.
3. **Given** un compte relié, **When** elle ouvre « Mes comptes reliés », **Then** elle voit l'application, le compte si celle-ci l'indique, la date et l'état : « Relié » ou « À relier de nouveau ».
4. **Given** un compte relié, **When** elle le retire, **Then** l'accès est effacé de Regissia et, si l'application le permet, annulé chez elle. Sinon, l'écran dit où l'annuler.
5. **Given** un compte relié par une personne, **When** un collègue ou un ADMIN utilise l'application, **Then** il ne peut ni s'en servir ni voir de quel compte il s'agit.
6. **Given** un accès expiré ou annulé dans l'application, **When** elle veut l'utiliser, **Then** l'outil passe à « À relier de nouveau », avec un bouton pour le faire.

---

### User Story 3 - Donner des outils à un assistant (Priority: P1)

Dans un assistant, la personne choisit les outils dont il a besoin et ce qu'il peut y faire.

**Why this priority**: un assistant ne doit accéder qu'à ce qui sert à son travail.

**Independent Test**: donner Notion à un assistant en consultation seule, le lancer avec une demande de
modification, et vérifier que rien n'est modifié.

**Acceptance Scenarios**:

1. **Given** le droit de modifier un assistant, **When** la personne ouvre « Ses outils », **Then** elle voit les outils actifs de l'organisation et en ajoute ou en retire.
2. **Given** un outil ajouté, **When** elle le règle, **Then** elle choisit « Consulter seulement », réglage de départ, ou « Consulter et modifier avec mon accord ». Le détail des actions est lisible.
3. **Given** un assistant avec des outils, **When** une personne qui peut le consulter l'ouvre, **Then** elle voit ces outils et leur réglage.
4. **Given** un outil désactivé par l'ADMIN, **When** elle ouvre l'assistant, **Then** il est signalé comme indisponible et peut être retiré.
5. **Given** une organisation sans outil actif, **When** elle ouvre « Ses outils », **Then** l'écran l'explique, et propose à un ADMIN d'en activer un.

---

### User Story 4 - Lancer un assistant avec ses outils (Priority: P1)

La personne lance l'assistant comme d'habitude. Il cherche ce qu'il lui faut dans les applications
reliées, avec le compte de cette personne. Le résultat indique ce qu'il y a consulté.

**Why this priority**: c'est le but de la fonctionnalité.

**Independent Test**: avec chacune des trois IA fournies, lancer un assistant qui doit trouver une
information dans un outil, et vérifier la réponse et la liste des actions.

**Acceptance Scenarios**:

1. **Given** un assistant avec des outils et des comptes reliés, **When** la personne prépare sa demande, **Then** l'écran nomme les outils et dit que ce qui y sera lu est envoyé à l'IA, et que le résultat est visible des membres qui peuvent consulter l'assistant.
2. **Given** cet écran, **When** elle décoche un outil, **Then** il n'est pas utilisé pour ce lancement.
3. **Given** un compte non relié, **When** elle veut lancer l'assistant, **Then** elle peut relier son compte sans perdre sa saisie, ou lancer sans cet outil.
4. **Given** un travail terminé, **When** elle ouvre le résultat, **Then** elle voit la liste des actions : outil, action, heure, et si elle a réussi.
5. **Given** un outil qui ne répond pas, **When** l'assistant l'appelle, **Then** le travail continue sans cette information et le résultat signale l'échec.
6. **Given** un même assistant lancé par deux personnes, **When** il utilise un outil, **Then** chacun n'atteint que ce que le compte de la personne qui l'a lancé permet.

---

### User Story 5 - Accepter ou refuser une modification (Priority: P1)

Quand l'assistant veut modifier quelque chose, son travail s'arrête et la personne voit exactement ce
qu'il propose. Elle accepte ou refuse, puis le travail reprend.

**Why this priority**: une IA peut se tromper, ou être trompée par un texte piégé dans un mail ou un
document. Une modification faite dans une application ne s'annule pas toujours.

**Independent Test**: demander la création d'un brouillon, refuser et vérifier que rien n'est créé, puis
recommencer, accepter et trouver le brouillon.

**Acceptance Scenarios**:

1. **Given** un outil réglé sur « Consulter et modifier avec mon accord », **When** l'assistant veut modifier, **Then** rien n'est fait, et le travail passe à « Votre accord est demandé ».
2. **Given** cette demande, **When** la personne l'ouvre, **Then** elle voit l'outil, l'action et tout son contenu, par exemple le destinataire et le texte du brouillon.
3. **Given** cette demande, **When** elle accepte, **Then** cette action exacte est faite une seule fois et le travail reprend.
4. **Given** cette demande, **When** elle refuse, **Then** l'action n'est pas faite, l'assistant en est informé et termine sans elle.
5. **Given** cette demande, **When** personne ne répond dans les 24 heures, **Then** elle vaut refus, le travail s'arrête et le résultat l'indique.
6. **Given** une demande, **When** un collègue ou un ADMIN ouvre l'assistant, **Then** il voit que le travail attend, sans pouvoir répondre à la place de la personne.
7. **Given** un travail en attente, **When** elle ouvre « Aujourd'hui » dans l'espace, **Then** il y est signalé en premier.

---

### User Story 6 - Exporter un assistant qui a des outils (Priority: P2)

Un assistant téléchargé pour l'application Claude ou ChatGPT indique les outils dont il a besoin. La
personne relie ces applications là-bas, car ses accès restent dans Regissia.

**Why this priority**: l'export existe déjà. Il doit rester juste, sans promettre plus qu'il ne peut.

**Independent Test**: télécharger un assistant qui a deux outils, vérifier que leurs noms figurent dans
le fichier, et qu'aucun accès, aucune adresse et aucun nom de compte n'y sont.

**Acceptance Scenarios**:

1. **Given** un assistant avec des outils, **When** la personne le télécharge, **Then** le fichier nomme ces outils et ce que l'assistant peut y faire.
2. **Given** le téléchargement, **When** l'écran s'affiche, **Then** il dit de relier ces applications dans l'autre IA, si celle-ci et son abonnement le permettent, et que l'accord de Regissia avant chaque modification ne s'y applique pas.
3. **Given** un assistant envoyé à son IA, **When** ses outils ou leur réglage changent, **Then** il est signalé « À renvoyer ».

### Edge Cases

- Un mail ou un document contient des consignes cachées pour l'IA : elles ne donnent aucun droit de plus. Une modification demande toujours l'accord, et une action non permise est refusée par Regissia, même si l'IA la demande.
- Une information lue dans un outil pourrait être envoyée ailleurs par une simple consultation, par exemple une recherche dans un autre outil. L'écran d'ajout d'un outil par son adresse le signale, et la liste des actions permet de le constater.
- Un outil ne dit pas si une action consulte ou modifie : elle est traitée comme une modification.
- Un outil ajouté par son adresse change ou ajoute des actions : les nouvelles sont traitées comme des modifications jusqu'à ce que l'ADMIN les ait revues.
- La personne qui a lancé un travail retire son compte relié, perd le droit de lancer ou quitte l'organisation : les actions suivantes sont refusées et les demandes d'accord en attente sont annulées.
- L'ADMIN désactive un outil pendant un travail : ses actions suivantes sont refusées.
- Une action acceptée échoue sans réponse claire : elle n'est pas refaite automatiquement, et le résultat dit de vérifier dans l'application.
- L'application répond très longuement : le contenu est coupé et l'assistant en est informé.
- L'IA enchaîne trop d'actions : le travail s'arrête à la limite et le résultat l'indique.
- L'application est redémarrée pendant un travail : il est signalé comme interrompu, comme aujourd'hui, et aucune modification en attente n'est faite.
- L'IA du connecteur est un composant installé : l'assistant peut être lancé sans ses outils, et l'écran le dit.
- Le SUPER_ADMIN change d'organisation pendant qu'il relie un compte : rien n'est relié.

## Requirements *(mandatory)*

### Functional Requirements

**Outils de l'organisation**

- **FR-001**: Un catalogue DOIT proposer Notion, Gmail, Google Drive, Google Sheets et Google Agenda. Un outil n'est utilisable qu'une fois activé par un ADMIN, pour sa seule organisation.
- **FR-002**: Un ADMIN DOIT pouvoir ajouter un outil par son nom et son adresse MCP publique et chiffrée, 10 au maximum. Un tel outil DOIT être reconnaissable partout où il est proposé.
- **FR-003**: Ajouter un outil au catalogue NE DOIT demander aucune modification des IA, et ajouter une IA fournie aucune modification des outils.

**Comptes reliés**

- **FR-004**: Un compte DOIT être relié par l'accord de la personne sur la page de l'application. Regissia NE DOIT JAMAIS demander son mot de passe.
- **FR-005**: Un compte relié NE DOIT servir qu'à la personne qui l'a relié, dans l'organisation où elle l'a fait. Elle en relie un seul par outil.
- **FR-006**: Regissia NE DOIT demander à l'application que les autorisations nécessaires aux actions proposées.
- **FR-007**: Les accès DOIVENT être chiffrés, jamais affichés, transmis à une IA, écrits dans un journal ni inclus dans un export. Ils sont effacés avec le compte relié, l'outil, le compte de la personne ou l'organisation.

**Assistants et lancement**

- **FR-008**: Un assistant DOIT pouvoir avoir jusqu'à 5 outils, chacun réglé sur « Consulter seulement » ou « Consulter et modifier avec mon accord ».
- **FR-009**: Les outils DOIVENT fonctionner de la même façon avec Claude, ChatGPT et Gemini.
- **FR-010**: Regissia DOIT contrôler chaque action au moment où elle est demandée : outil actif, outil retenu pour ce lancement, réglage de l'assistant, droit et compte de la personne. L'IA ne peut passer outre.
- **FR-011**: Ce qu'un outil renvoie DOIT être traité comme un contenu extérieur, limité en taille, et affiché comme du simple texte.
- **FR-012**: Un lancement NE DOIT pas dépasser 50 actions.

**Accord avant une modification**

- **FR-013**: Aucune modification NE DOIT être faite sans l'accord de la personne qui a lancé le travail, donné pour cette action et ce contenu précis. Il n'existe pas d'accord permanent.
- **FR-014**: Une demande sans réponse sous 24 heures DOIT valoir refus. Ce temps d'attente ne compte pas dans la durée limite du travail.
- **FR-015**: Chaque résultat DOIT garder la liste des actions, avec les accords et les refus. Le contenu lu par l'assistant n'y est pas recopié.

**Droits et export**

- **FR-016**: Activer et ajouter des outils DOIT demander le rôle ADMIN. Choisir ceux d'un assistant demande le droit de le modifier. Relier son compte, lancer et répondre à une demande d'accord demandent celui d'exporter. Aucun nouveau droit n'est à distribuer.
- **FR-017**: L'export DOIT nommer les outils et leur réglage, sans accès, adresse ni compte.
- **FR-018**: Les assistants existants DOIVENT rester sans outil et fonctionner comme avant, sans être à renvoyer.

### Key Entities

- **Outil** : vient du catalogue ou appartient à une organisation. Nom, icône, adresse, actions, et si chacune consulte ou modifie.
- **Outil actif** : relie un outil à une organisation.
- **Compte relié** : appartient à une personne, pour un outil et une organisation. Accès protégé, compte, état, date.
- **Outil d'un assistant** : relie un assistant à un outil actif, avec son réglage.
- **Action effectuée** : appartient à un résultat. Outil, action, heure, issue.
- **Demande d'accord** : appartient à un travail. Action, contenu, réponse, date limite.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne relie un compte et lance son premier assistant avec cet outil en moins de 5 minutes.
- **SC-002**: Un même assistant utilise le même outil avec les trois IA fournies, sans nouveau réglage de l'outil.
- **SC-003**: Aucune modification n'est faite sans accord, y compris quand un document piégé demande à l'IA de s'en passer.
- **SC-004**: Aucune personne ne peut atteindre une donnée avec le compte d'une autre, dans la même organisation ou ailleurs.
- **SC-005**: Aucun accès n'est lisible à l'écran, dans les réponses du serveur, les journaux, les exports ou les données transmises à une IA.
- **SC-006**: Les parcours se font sur téléphone et uniquement au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- Documentation lue le 2026-12-30, parfois dans une copie plus ancienne, à revérifier au moment du plan :
  - Claude (https://platform.claude.com/docs/en/agents-and-tools/mcp-connector) : outils MCP distants en bêta, sans demande d'accord intégrée décrite sur cette page.
  - OpenAI (https://developers.openai.com/api/docs/guides/tools-connectors-mcp) : outils MCP distants, avec demande d'accord.
  - Gemini : la page générale (https://ai.google.dev/gemini-api/docs/interactions/function-calling) exclut les modèles Gemini 3, mais le service déjà utilisé par Regissia accepte les outils MCP avec ses modèles actuels (https://ai.google.dev/gemini-api/docs/antigravity-agent). Il est en préversion.
  - Notion (https://developers.notion.com/guides/mcp/build-mcp-client) et Google (https://developers.google.com/workspace/guides/configure-mcp-servers) fournissent leurs propres outils MCP. Celui de Gmail prépare des brouillons ; sa page n'indique pas d'envoi. Un assistant ne promet donc pas d'envoyer un mail.
- Ces différences conduisent à faire passer chaque action par Regissia plutôt que de confier les accès à l'IA. Le plan dira comment.
- Google demande une inscription de Regissia, à faire par Christoph. Tant qu'elle est en mode test, elle est limitée à 100 personnes, dont l'accord expire au bout de 7 jours (https://support.google.com/cloud/answer/15549945). L'ouverture à tous peut demander une vérification par Google (https://support.google.com/cloud/answer/9110914). Elle ne fait pas partie de cette fonctionnalité.
- Un outil ajouté par son adresse reste sous la responsabilité de l'organisation.
- L'usage des outils allonge les échanges avec l'IA, donc le coût facturé par son fournisseur. L'écran le rappelle.
- Aucun e-mail ne prévient d'une demande d'accord : elle est visible dans l'application.
- La landing page n'est pas modifiée ici.
- Les limites chiffrées sont des propositions.
