# Feature Specification: Connecteurs en plugins

**Feature Branch**: `feat/#9-connecteurs-plugins`

**Created**: 2026-12-28

**Status**: Reprise le 2026-12-28 avec les réponses de Christoph

**Input**: User description: "Prochaine fonctionnalité : les connecteurs aux IA. Il faut gérer ces connecteurs en mode plugins : les connecteurs proposés ne sont pas en dur, mais chaque connecteur est un composant avec son propre code, avec la possibilité d'ajouter un connecteur (= ajouter un composant)."

Aujourd'hui, Regissia connaît deux IA, Claude et ChatGPT, citées à plusieurs endroits de
l'application. Désormais, chaque IA est un composant autonome, et l'application propose les composants
présents, sans en connaître la liste.

Quelques mots à distinguer :

- **Composant** : le code qui permet à Regissia de dialoguer avec une IA.
- **Composant fourni** : livré avec Regissia, pour toutes les organisations. Claude, ChatGPT et Gemini.
- **Composant installé** : un fichier ajouté par un ADMIN, pour sa seule organisation.
- **Connecteur** : ce qu'un ADMIN crée avec un composant : un nom, une clé et un modèle.

## Clarifications

### Session 2026-12-28

- Q: Faut-il livrer seulement le mécanisme, ajouter Gemini, ou permettre l'installation depuis l'application ? → A: Ajouter Gemini et permettre l'installation depuis l'application, puis passer au plan.
- Q: Qui peut installer un composant depuis l'application ? → A: Chaque ADMIN, pour son organisation. Le code installé doit donc être isolé des autres organisations.

### Demande du 2026-12-28, pendant l'essai

- Christoph : « dans l'interface, pour chaque IA, ajoute son icône ». Voir FR-020.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Faire de chaque IA un composant (Priority: P1)

Claude et ChatGPT deviennent des composants fournis. Pour les utilisateurs, rien ne change. Un
développeur de Regissia peut fournir une nouvelle IA en ajoutant son composant, sans toucher au reste.

**Why this priority**: c'est la demande d'origine, et le reste s'appuie dessus.

**Independent Test**: mettre à jour une application qui a des connecteurs, des envois et des résultats,
et tout utiliser sans ressaisie. Puis ajouter le composant d'une IA fictive sans modifier l'application.

**Acceptance Scenarios**:

1. **Given** des connecteurs, des assistants envoyés et des résultats, **When** l'application est mise à jour, **Then** ils sont conservés, rien n'est à ressaisir ni à renvoyer.
2. **Given** un nouveau composant fourni, **When** l'application démarre, **Then** son IA est proposée à la création d'un connecteur, dans toutes les organisations.
3. **Given** n'importe quel composant, **When** un écran ou un message cite l'IA ou son fournisseur, **Then** il emploie les noms donnés par le composant.
4. **Given** un composant fourni incomplet ou un identifiant en double, **When** l'application démarre, **Then** elle s'arrête avec une erreur qui nomme le composant et le problème.

---

### User Story 2 - Utiliser Gemini (Priority: P1)

Un ADMIN crée un connecteur vers Gemini avec une clé de Google. Ses assistants s'en servent comme de
Claude ou de ChatGPT.

**Why this priority**: demandé explicitement, et c'est la preuve qu'une troisième IA s'ajoute bien.

**Independent Test**: créer un connecteur Gemini, le choisir dans un assistant, le lancer avec un
fichier texte et télécharger le fichier produit.

**Acceptance Scenarios**:

1. **Given** une clé de Google valide, **When** l'ADMIN la saisit, **Then** il choisit un modèle parmi ceux que Google permet d'utiliser avec un assistant.
2. **Given** un assistant relié à Gemini, **When** une personne qui a le droit d'exporter l'ouvre, **Then** elle peut le lancer sans l'envoyer d'abord, et l'écran précise qu'il est transmis à chaque lancement.
3. **Given** un travail terminé, **When** elle ouvre le résultat, **Then** elle lit la réponse et télécharge les fichiers produits.
4. **Given** un assistant relié à Gemini, **When** elle prépare une demande, **Then** l'écran signale que Gemini ne lit pour l'instant que les textes et les images.

---

### User Story 3 - Installer un composant dans son organisation (Priority: P1)

Un ADMIN a reçu ou fait écrire le composant d'une autre IA. Il l'ajoute depuis la page « Connecteurs ».
Avant d'accepter, il voit de quelle IA il s'agit et à quelles adresses le composant pourra envoyer des
données. L'IA est ensuite proposée dans son organisation, et nulle part ailleurs.

**Why this priority**: demandé explicitement.

**Independent Test**: installer le composant d'une IA fictive, créer un connecteur, lancer un assistant
et lire le résultat. Vérifier qu'une autre organisation ne voit ni le composant ni l'IA.

**Acceptance Scenarios**:

1. **Given** un ADMIN, **When** il choisit un fichier de composant, **Then** l'écran montre le nom de l'IA, son fournisseur et les adresses que le composant pourra joindre, avec un avertissement : ces adresses recevront la clé, les assistants, les demandes et leurs fichiers. Rien n'est encore installé.
2. **Given** cet écran, **When** il confirme, **Then** le composant est installé et son IA est proposée à la création d'un connecteur, dans cette organisation seulement.
3. **Given** un fichier qui n'est pas un composant valide, **When** il le choisit, **Then** un message explique ce qui manque et rien n'est installé.
4. **Given** un connecteur créé avec un composant installé, **When** une personne lance un assistant, **Then** elle lit le résultat comme avec une IA fournie.
5. **Given** la page « Connecteurs », **When** l'ADMIN veut faire écrire un composant, **Then** il peut télécharger un modèle commenté, à compléter.
6. **Given** une personne qui n'est pas ADMIN, **When** elle utilise l'application, **Then** la gestion des composants est cachée et refusée.

---

### User Story 4 - Rester protégé d'un composant défaillant ou malveillant (Priority: P1)

Un composant installé est du code que Regissia n'a pas relu. Quoi qu'il fasse, il ne peut atteindre ni
les autres organisations, ni l'application, ni une adresse que l'ADMIN n'a pas acceptée.

**Why this priority**: sans cette protection, installer un composant mettrait en danger les clés et les
données de tous les clients.

**Independent Test**: installer des composants qui tentent chacun une action interdite, et constater que
chacune échoue sans effet sur le reste.

**Acceptance Scenarios**:

1. **Given** un composant installé, **When** il tente de lire un fichier, un réglage ou une donnée de l'application, **Then** il n'y a pas accès.
2. **Given** un composant installé, **When** il tente de joindre une adresse non déclarée, ou un appareil du réseau de Regissia, **Then** l'appel est refusé.
3. **Given** un composant qui boucle ou qui consomme trop de mémoire, **When** il est utilisé, **Then** son action est arrêtée avec un message, et l'application reste disponible pour tous.
4. **Given** un composant installé, **When** il cherche à lire la clé d'un connecteur, **Then** il ne la reçoit pas : Regissia l'ajoute elle-même à l'appel envoyé à l'IA.
5. **Given** une nouvelle version d'un composant, qui déclare une adresse de plus, **When** l'ADMIN l'installe, **Then** l'écran signale cette adresse, et les clés déjà saisies ne servent plus tant qu'elles ne sont pas saisies à nouveau.

---

### User Story 5 - Mettre à jour ou retirer un composant (Priority: P2)

Un ADMIN remplace un composant installé par une nouvelle version, ou le retire. Les assistants et les
résultats sont conservés.

**Why this priority**: une IA évolue, et un composant qui ne sert plus doit pouvoir partir.

**Independent Test**: créer un connecteur et un résultat avec un composant installé, le mettre à jour, le
retirer, puis le remettre, en parcourant les écrans à chaque étape.

**Acceptance Scenarios**:

1. **Given** un composant installé, **When** l'ADMIN choisit un fichier qui porte le même identifiant, **Then** l'écran annonce un remplacement. Si les adresses ne changent pas, les connecteurs continuent de fonctionner.
2. **Given** un composant utilisé, **When** l'ADMIN le retire, **Then** la confirmation indique combien de connecteurs et d'assistants l'utilisent.
3. **Given** un connecteur dont le composant est absent, **When** l'ADMIN ouvre « Connecteurs », **Then** la carte indique « Plus pris en charge » et ne propose que la suppression.
4. **Given** un assistant relié à ce connecteur, **When** une personne l'ouvre, **Then** un message invite à choisir un autre connecteur, et l'envoi et le lancement sont cachés et refusés.
5. **Given** des résultats obtenus avec cette IA, **When** une personne les ouvre, **Then** ils restent lisibles et téléchargeables, avec le nom de l'IA.
6. **Given** un composant réinstallé avec les mêmes adresses, **When** l'ADMIN ouvre « Connecteurs », **Then** ses connecteurs sont de nouveau utilisables.

### Edge Cases

- Un composant installé porte le même identifiant ou le même nom qu'une IA fournie : il reste distinct, et la mention « Installé par votre organisation » l'accompagne partout où l'on choisit une IA.
- Un composant est remplacé ou retiré pendant un travail : le travail en cours se termine avec l'ancienne version.
- L'organisation est supprimée : ses composants le sont aussi.
- L'IA d'un composant répond très longuement, ou jamais : les limites de taille et de durée s'appliquent, et le travail est en échec avec un message.
- Une adresse déclarée renvoie vers une autre adresse, non déclarée : l'appel est refusé.
- Le service de Google change, car il est en préversion : les travaux Gemini échouent avec un message, les autres IA continuent.
- Un SUPER_ADMIN change d'organisation pendant une installation : le formulaire se ferme sans rien installer.

## Requirements *(mandatory)*

### Functional Requirements

**Composants**

- **FR-001**: Chaque IA DOIT être un composant distinct, qui réunit tout ce qui lui est propre. Fournir une nouvelle IA ne demande que l'ajout de son composant et, si besoin, de la bibliothèque de son fournisseur.
- **FR-002**: Un composant DOIT fournir un identifiant définitif, le nom de l'IA, celui du fournisseur, l'adresse où créer une clé, et deux actions : lister les modèles, et lancer un assistant. Il PEUT fournir l'envoi d'un assistant, si l'IA sait le conserver, et une limite à signaler avant un lancement.
- **FR-003**: Sans action d'envoi, l'assistant DOIT être transmis à chaque lancement dans sa version du moment, sans étape d'envoi.
- **FR-004**: Tout texte lié à un connecteur, un envoi ou un résultat DOIT employer les noms donnés par le composant.
- **FR-005**: Une même série de contrôles automatiques DOIT s'appliquer à tous les composants fournis.
- **FR-006**: Claude, ChatGPT et Gemini DOIVENT être des composants fournis.

**Installation**

- **FR-007**: Un ADMIN DOIT pouvoir installer, remplacer et retirer un composant pour son organisation, à partir d'un fichier unique. Une organisation peut en installer 10 au maximum.
- **FR-008**: Avant toute installation, l'écran DOIT montrer les adresses que le composant pourra joindre et ce qu'elles recevront, puis demander confirmation. En cas de remplacement, les adresses ajoutées sont signalées.
- **FR-009**: Un composant installé NE DOIT être visible et utilisable que dans son organisation.
- **FR-010**: Un composant installé DOIT être reconnaissable partout où l'on choisit une IA.
- **FR-011**: Un modèle de composant commenté DOIT être téléchargeable, et la documentation expliquer comment l'écrire et l'essayer.

**Isolement**

- **FR-012**: Le code d'un composant installé DOIT s'exécuter dans un espace fermé, sans accès à l'application, à ses réglages, à sa base, aux fichiers du serveur ni aux autres composants. Il ne garde rien d'une action à l'autre.
- **FR-013**: Ce code NE DOIT pouvoir joindre que les adresses déclarées, en connexion chiffrée, jamais une adresse du réseau interne.
- **FR-014**: Mémoire, durée de calcul, taille des réponses et nombre d'actions simultanées DOIVENT être limités, par action et par organisation.
- **FR-015**: Une clé NE DOIT jamais être transmise au code d'un composant installé. Elle n'est utilisable qu'avec les adresses acceptées au moment où elle a été saisie.
- **FR-016**: Ce qu'un composant installé renvoie (noms, réponses, erreurs) DOIT être traité comme un contenu extérieur : vérifié, limité en taille, et affiché comme du simple texte.

**Icônes**

- **FR-020**: Chaque IA DOIT être montrée avec son icône partout où son nom ou son connecteur apparaît. Un composant installé PEUT en fournir une. Sans icône, l'initiale de l'IA la remplace. L'icône d'un composant installé n'est affichée que comme une image, sans exécuter de code ni charger de contenu extérieur.

**Retrait et existant**

- **FR-017**: Un connecteur dont le composant est absent DOIT être indiqué comme « Plus pris en charge » et ne peut qu'être supprimé. Les résultats gardent le nom de leur IA.
- **FR-018**: Les connecteurs, envois et résultats existants DOIVENT être conservés, sans action des utilisateurs.
- **FR-019**: Les règles de la spécification 007 sur les clés, les droits et le cloisonnement restent en vigueur (FR-011 à FR-014, FR-018 et FR-019).

### Key Entities

- **Composant fourni** : identifiant, noms, adresse de création de clé, actions. Livré avec l'application.
- **Composant installé** : appartient à une organisation. Mêmes informations, avec les adresses autorisées, le fichier et la date d'installation.
- **Connecteur** : désigne un composant. Garde en plus le nom de l'IA et les adresses acceptées à la saisie de sa clé.
- **Résultat** : garde en plus le nom de l'IA et celui du fournisseur.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Fournir l'IA fictive ne modifie aucun fichier existant de l'application, et son parcours complet réussit.
- **SC-002**: Un ADMIN qui dispose d'un fichier de composant l'installe et crée son premier connecteur en moins de 3 minutes.
- **SC-003**: Après la mise à jour, 100 % des connecteurs, envois et résultats existants sont utilisables sans ressaisie.
- **SC-004**: Toutes les tentatives interdites de l'histoire 4 échouent, et l'application continue de répondre aux autres organisations pendant ce temps.
- **SC-005**: Retirer un composant ne provoque aucune page en erreur et ne fait perdre aucun assistant ni résultat.
- **SC-006**: Les nouveaux écrans sont utilisables sur téléphone et au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- Installer un composant ne demande pas de développeur, mais l'écrire, si. Regissia ne propose pas de catalogue de composants.
- Un composant installé reste sous la responsabilité de l'organisation : l'isolement protège les autres et l'application, pas les données que l'ADMIN accepte d'envoyer aux adresses affichées.
- Tous les composants se connectent avec une clé d'API. Une IA installée sur un ordinateur ou un réseau privé n'est pas prise en charge.
- État vérifié le 2026-12-28 dans la documentation de Google (https://ai.google.dev/gemini-api/docs/antigravity-agent, https://ai.google.dev/gemini-api/docs/agent-environment) : le service qui exécute un assistant est en préversion, ne lit que les textes et les images, et ne conserve pas un assistant comme le font Claude et ChatGPT.
- Les guides d'import d'un assistant téléchargé ne dépendent pas des connecteurs et ne changent pas.
- Une organisation ne peut pas masquer une IA fournie.
- Les limites chiffrées sont des propositions.
