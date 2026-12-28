# Feature Specification: Connecteurs en plugins

**Feature Branch**: `feat/#9-connecteurs-plugins`

**Created**: 2026-12-28

**Status**: À valider

**Input**: User description: "Prochaine fonctionnalité : les connecteurs aux IA. Il faut gérer ces connecteurs en mode plugins : les connecteurs proposés ne sont pas en dur, mais chaque connecteur est un composant avec son propre code, avec la possibilité d'ajouter un connecteur (= ajouter un composant)."

Aujourd'hui, Regissia connaît deux IA, Claude et ChatGPT, citées à plusieurs endroits de
l'application. En ajouter une oblige à tous les retrouver. Désormais, chaque IA est un composant
autonome, et l'application propose les composants présents, sans en connaître la liste.

Deux mots à distinguer dans ce document :

- **Composant** : ce qui permet à Regissia de dialoguer avec une IA. Il est écrit par un développeur.
- **Connecteur** : ce qu'un ADMIN crée dans l'application, avec un nom, une clé et un modèle. Il
  s'appuie sur un composant. Une organisation peut en avoir plusieurs pour la même IA.

**Lecture retenue** : ajouter un composant est un travail de développeur, fait dans le projet et livré
avec une nouvelle version de Regissia. Rien ne s'installe depuis l'application.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ajouter une IA en ajoutant un composant (Priority: P1)

Un développeur veut que Regissia propose une nouvelle IA. Il ajoute un composant, qui contient tout ce
qui est propre à cette IA : sa présentation et la façon de dialoguer avec elle. Il ne touche à rien
d'autre. Au démarrage suivant, l'IA est proposée partout où il le faut.

**Why this priority**: c'est la demande.

**Independent Test**: ajouter le composant d'une IA fictive, sans modifier un autre fichier de
l'application, puis créer un connecteur vers elle, lui envoyer un assistant, le lancer et lire le
résultat.

**Acceptance Scenarios**:

1. **Given** un nouveau composant, **When** l'application démarre, **Then** son IA est proposée à la création d'un connecteur, avec son nom et l'adresse où créer une clé.
2. **Given** un connecteur créé avec ce composant, **When** une personne l'utilise dans un assistant, **Then** elle peut choisir le connecteur, envoyer l'assistant, le lancer et lire le résultat, comme avec Claude.
3. **Given** un nouveau composant, **When** un écran ou un message cite l'IA ou son fournisseur, **Then** il emploie les noms donnés par le composant.
4. **Given** un composant incomplet, ou deux composants avec le même identifiant, **When** le projet est contrôlé ou l'application démarre, **Then** une erreur nomme le composant et le problème.
5. **Given** un développeur qui découvre le projet, **When** il lit la documentation, **Then** il y trouve les étapes d'ajout d'un composant et ce que celui-ci doit fournir.

---

### User Story 2 - Garder Claude et ChatGPT à l'identique (Priority: P1)

Claude et ChatGPT deviennent les deux premiers composants. Pour les utilisateurs, rien ne change : les
connecteurs, les assistants envoyés et les résultats restent en place.

**Why this priority**: une réorganisation interne ne doit rien coûter aux organisations.

**Independent Test**: avec des connecteurs, des envois et des résultats existants, mettre à jour
l'application, puis tester, envoyer et lancer sans rien ressaisir.

**Acceptance Scenarios**:

1. **Given** des connecteurs existants, **When** l'application est mise à jour, **Then** ils gardent leur nom, leur clé, leur modèle et leur état.
2. **Given** des assistants déjà envoyés, **When** l'application est mise à jour, **Then** ils ne sont pas signalés comme à renvoyer et se lancent.
3. **Given** des résultats existants, **When** une personne les ouvre, **Then** l'IA et le modèle utilisés s'affichent comme avant.
4. **Given** un ADMIN, **When** il ajoute, teste, modifie ou supprime un connecteur, **Then** les étapes sont les mêmes qu'avant.

---

### User Story 3 - Retirer un composant sans rien casser (Priority: P2)

Une IA n'est plus prise en charge et son composant est retiré. Les organisations qui l'utilisaient le
comprennent et peuvent choisir une autre IA, sans perdre leurs assistants ni leurs résultats.

**Why this priority**: une liste qui peut grandir peut aussi diminuer. Une IA retirée ne doit pas
bloquer l'application.

**Independent Test**: créer un connecteur, un envoi et un résultat avec l'IA fictive, retirer son
composant, puis parcourir les écrans concernés.

**Acceptance Scenarios**:

1. **Given** un connecteur dont le composant a été retiré, **When** l'ADMIN ouvre « Connecteurs », **Then** la carte indique « Plus pris en charge » et ne propose que la suppression.
2. **Given** un assistant relié à ce connecteur, **When** une personne l'ouvre, **Then** un message invite à choisir un autre connecteur, et l'envoi et le lancement sont cachés et refusés.
3. **Given** des résultats obtenus avec cette IA, **When** une personne les ouvre, **Then** ils restent lisibles et téléchargeables, avec le nom de l'IA.
4. **Given** un composant remis en place, **When** l'application redémarre, **Then** ses connecteurs redeviennent utilisables, sans ressaisie.

### Edge Cases

- Aucun composant n'est présent : la page « Connecteurs » indique qu'aucune IA n'est disponible. Les assistants peuvent toujours être créés et téléchargés.
- Un composant échoue pendant un travail : ce travail est en échec avec un message en français. Les autres IA et le reste de l'application continuent de fonctionner.
- Un composant est retiré alors qu'un travail est en cours : le travail est signalé comme interrompu, comme pour tout arrêt de l'application.
- Une demande cite une IA inconnue : elle est refusée, sans rien enregistrer.
- L'IA ne sait pas conserver un assistant : son composant s'en charge autrement, sans changement à l'écran.

## Requirements *(mandatory)*

### Functional Requirements

**Composants**

- **FR-001**: Chaque IA DOIT être un composant distinct, qui réunit tout ce qui lui est propre.
- **FR-002**: Ajouter une IA NE DOIT demander que l'ajout de son composant et, si besoin, de la bibliothèque de son fournisseur. Aucun écran, aucune liste et aucune donnée enregistrée n'est à modifier.
- **FR-003**: Un composant DOIT fournir :
  - sa présentation : un identifiant unique et définitif, le nom de l'IA, celui du fournisseur, et l'adresse où créer une clé ;
  - ses actions : lister les modèles disponibles avec une clé, envoyer un assistant, vérifier qu'un assistant envoyé existe encore, le lancer et rendre sa réponse et ses fichiers.
- **FR-004**: Un composant DOIT traduire les erreurs de son IA dans les raisons d'échec que Regissia sait déjà expliquer (clé refusée, crédit épuisé, etc.).
- **FR-005**: Un composant incomplet ou un identifiant en double DOIT être signalé avant la mise à disposition de l'application, avec le nom du composant.
- **FR-006**: Une même série de contrôles automatiques DOIT s'appliquer à tous les composants, y compris un composant ajouté plus tard.
- **FR-007**: La documentation du projet DOIT expliquer comment ajouter un composant.

**Dans l'application**

- **FR-008**: Les IA proposées à la création d'un connecteur DOIVENT être celles des composants présents, dans l'ordre alphabétique.
- **FR-009**: Tout texte de l'application lié à un connecteur, un envoi ou un résultat DOIT employer les noms fournis par le composant.
- **FR-010**: Un connecteur dont le composant est absent DOIT être indiqué comme « Plus pris en charge ». Il peut seulement être supprimé. Sa clé reste chiffrée jusque-là.
- **FR-011**: Un résultat DOIT garder le nom de l'IA qui l'a produit, même après le retrait du composant.

**Sécurité et existant**

- **FR-012**: Les règles de la spécification 007 sur les clés, les droits et le cloisonnement des organisations restent en vigueur (FR-011 à FR-014, FR-018 et FR-019). Un composant ne reçoit une clé que le temps d'une action, et ne connaît ni les autres connecteurs ni l'organisation.
- **FR-013**: Les connecteurs, envois et résultats existants DOIVENT être conservés, sans action des utilisateurs.
- **FR-014**: Aucun composant NE DOIT pouvoir être ajouté ou chargé depuis l'application.

### Key Entities

- **Composant** : une IA prise en charge. Identifiant, nom de l'IA, nom du fournisseur, adresse de création de clé, actions. Livré avec l'application, il n'appartient à aucune organisation.
- **Connecteur** : inchangé, il désigne son composant par l'identifiant de celui-ci.
- **Résultat** : inchangé, il garde en plus le nom de l'IA utilisée.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: L'ajout de l'IA fictive ne modifie aucun fichier existant de l'application, et son parcours complet réussit, de la création du connecteur à la lecture du résultat.
- **SC-002**: Après la mise à jour, 100 % des connecteurs, envois et résultats existants sont utilisables sans ressaisie.
- **SC-003**: En dehors de leurs composants, aucun code de l'application lié aux connecteurs, aux envois ou aux résultats ne cite Claude, ChatGPT ou leurs fournisseurs.
- **SC-004**: Retirer un composant ne provoque aucune page en erreur et ne fait perdre aucun assistant ni résultat.
- **SC-005**: Les écrans modifiés restent utilisables sur téléphone et au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- Cette fonctionnalité livre le mécanisme, avec Claude et ChatGPT. Aucune nouvelle IA n'est ajoutée : l'IA fictive ne sert qu'aux tests et n'est jamais proposée aux utilisateurs. Chaque nouvelle IA fera l'objet d'une demande à part.
- Tous les composants se connectent avec une clé d'API, comme aujourd'hui. Une IA qui demanderait autre chose, comme une adresse de serveur, fera évoluer ce que fournit un composant.
- Les IA ne reçoivent pas toutes un assistant de la même façon. D'après sa documentation, consultée le 2026-12-28, Gemini ne lui donne pas d'identifiant propre, contrairement à Claude et à ChatGPT (https://ai.google.dev/gemini-api/docs/custom-agents). C'est pourquoi le composant décide comment le transmettre et le retrouver.
- Les guides d'import d'un assistant téléchargé (Claude, ChatGPT, Gemini) ne dépendent pas des connecteurs et ne changent pas.
- Les noms réservés par les fournisseurs, retirés du nom des assistants exportés, restent une règle commune à tous les exports.
- Une organisation ne peut pas masquer une IA : toutes celles qui sont présentes sont proposées.
