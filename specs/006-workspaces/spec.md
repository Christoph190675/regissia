# Feature Specification: Apparence et contexte des espaces de travail

**Feature Branch**: `feat/#6-workspaces`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "Nouvelles fonctionnalités sur les espaces de travail : une description, une icône, une couleur (optionnel, mais proposer des idées par défaut). Important : un contexte, texte généré à partir de questions prédéfinies, dont va hériter chaque agent IA créé dans cet espace. À la création / modification de l'espace, une interface présente une série de questions : 1. Qui je suis et ce que je fais (« famille », « entreprise de montage vidéo », « secrétariat »…) ; 2. Pour qui je travaille (audience, client…) ; 3. Ce qui compte le plus pour moi (les résultats attendus). À la fin du questionnaire, les instructions générées sont affichées et peuvent être modifiées à la main avant validation pour passer à l'étape suivante."

Cette fonctionnalité complète les espaces de travail existants. Leur arborescence, leurs limites et
leurs droits ne changent pas.

## Clarifications

### Session 2026-12-26

- Q: Comment générer le texte d'instructions à partir des trois réponses ? → A: Par un modèle de texte fixe, sans IA.
- Q: Quel contexte appliquer aux agents d'un sous-espace ? → A: Le sien, sinon celui du parent le plus proche.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Donner un contexte à un nouvel espace (Priority: P1)

Une personne crée un espace. Après lui avoir donné un nom, elle répond à trois questions simples sur
elle, son public et ses attentes. Regissia en tire un texte d'instructions, qu'elle relit, corrige si
besoin, puis valide. L'espace est créé avec ce contexte.

**Why this priority**: le contexte est le cœur de la demande. C'est lui qui évitera de tout réexpliquer
à chaque agent.

**Independent Test**: créer un espace, répondre aux trois questions, modifier le texte proposé,
valider, puis rouvrir l'espace et retrouver exactement le texte validé.

**Acceptance Scenarios**:

1. **Given** une personne qui a le droit de créer un espace, **When** elle a indiqué un nom et passe à la suite, **Then** les trois questions s'affichent dans l'ordre, chacune avec des exemples de réponses.
2. **Given** les trois questions remplies, **When** elle continue, **Then** un texte d'instructions qui reprend ses trois réponses s'affiche dans une zone modifiable.
3. **Given** le texte affiché, **When** elle le modifie puis valide, **Then** l'espace est créé avec le texte modifié et s'ouvre.
4. **Given** une question sans réponse, **When** elle veut continuer, **Then** un message lui indique la réponse manquante et ses autres réponses sont conservées.
5. **Given** le texte affiché, **When** elle revient aux questions, **Then** ses réponses sont toujours là.
6. **Given** un questionnaire en cours, **When** elle annule, **Then** aucun espace n'est créé.

---

### User Story 2 - Faire évoluer le contexte d'un espace (Priority: P1)

L'activité change : la personne ouvre l'espace, relit son contexte, puis change ses réponses ou
corrige directement le texte. Les espaces créés avant cette fonctionnalité reçoivent leur contexte de
la même façon.

**Why this priority**: un contexte périmé donnerait de mauvais agents, et les espaces existants n'en
ont aucun.

**Independent Test**: ouvrir un espace sans contexte, en ajouter un, puis le modifier une fois par les
questions et une fois à la main.

**Acceptance Scenarios**:

1. **Given** un espace avec un contexte, **When** une personne qui peut le consulter l'ouvre, **Then** elle peut lire ses instructions.
2. **Given** le droit de modifier, **When** elle ouvre le contexte en modification, **Then** les réponses précédentes et le texte validé sont préremplis.
3. **Given** un texte corrigé à la main, **When** elle change une réponse, **Then** le texte n'est remplacé qu'après son accord, et elle est prévenue que ses corrections seront perdues.
4. **Given** un espace existant sans contexte, **When** une personne qui peut le modifier l'ouvre, **Then** l'absence de contexte est indiquée et un bouton permet d'y répondre.
5. **Given** une personne qui veut seulement renommer ou déplacer un espace, **When** elle enregistre, **Then** elle n'a pas à refaire le questionnaire et le contexte reste intact.
6. **Given** une personne sans droit de modification, **When** elle consulte l'espace, **Then** aucune action de modification n'est affichée et toute tentative est refusée.

---

### User Story 3 - Reconnaître un espace d'un coup d'œil (Priority: P2)

La personne ajoute une description, une icône et une couleur. Regissia propose déjà des idées, pour
qu'elle n'ait rien à inventer.

**Why this priority**: utile pour s'y retrouver, mais l'espace fonctionne sans.

**Independent Test**: créer un espace sans toucher aux propositions, un autre avec des choix
personnels, et vérifier leur affichage dans la liste et sur les cartes.

**Acceptance Scenarios**:

1. **Given** la création d'un espace, **When** le formulaire s'ouvre, **Then** une icône et une couleur sont déjà proposées, d'autres sont au choix, et des exemples de description sont visibles.
2. **Given** les propositions laissées telles quelles et la description vide, **When** elle valide, **Then** l'espace est créé normalement.
3. **Given** un espace avec une icône et une couleur, **When** il s'affiche dans la liste, sur sa carte et en titre, **Then** elles y sont visibles.
4. **Given** un espace existant avant cette fonctionnalité, **When** il s'affiche, **Then** il a une icône et une couleur neutres, et tout le reste est inchangé.

---

### User Story 4 - Savoir quel contexte s'applique à un sous-espace (Priority: P2)

Une personne range un espace « Clients » dans l'espace « Montage vidéo ». Elle doit savoir
clairement quel contexte recevront les agents créés dans « Clients ».

**Why this priority**: les espaces s'emboîtent, la règle doit donc être connue avant de créer des
agents.

**Independent Test**: créer un sous-espace sans contexte propre, vérifier le contexte affiché, puis lui
en donner un et vérifier le changement.

**Acceptance Scenarios**:

1. **Given** un sous-espace sans contexte propre dans un espace qui en a un, **When** on l'ouvre, **Then** le contexte du parent est affiché avec le nom de l'espace dont il vient.
2. **Given** ce sous-espace, **When** on lui donne son propre contexte, **Then** c'est celui-ci qui s'applique.
3. **Given** un sous-espace qui suit le contexte de son parent, **When** le contexte du parent change ou que le sous-espace est déplacé, **Then** le contexte affiché suit ce changement.

### Edge Cases

- L'espace est supprimé par un collègue pendant sa modification : un message le dit et la liste se met à jour.
- Le nom est déjà pris au même endroit : la personne le corrige sans perdre ses réponses ni son texte.
- Le texte validé est vide ou ne contient que des espaces : la validation est refusée avec une explication.
- Une réponse ou un texte dépasse la longueur permise : la limite est annoncée et rien n'est coupé en silence.
- L'enregistrement échoue (connexion perdue) : la saisie reste à l'écran et peut être renvoyée.
- Les réponses contiennent du code ou des symboles : ils s'affichent comme du texte ordinaire.
- Deux personnes modifient le même espace : modifier l'apparence n'efface pas le contexte enregistré par l'autre, et inversement.
- Le SUPER_ADMIN change d'organisation pendant une saisie : le formulaire se ferme, rien n'est enregistré dans la mauvaise organisation.

## Requirements *(mandatory)*

### Functional Requirements

**Parcours**

- **FR-001**: La création d'un espace DOIT suivre trois étapes : l'espace (nom, description, icône, couleur), les questions, puis les instructions. L'étape en cours DOIT être visible.
- **FR-002**: La personne DOIT pouvoir revenir à l'étape précédente sans perdre sa saisie.
- **FR-003**: Rien n'est enregistré avant la validation finale. L'espace créé s'ouvre ensuite.

**Questions et instructions**

- **FR-004**: Le questionnaire DOIT poser ces trois questions, dans cet ordre : « Qui êtes-vous et que faites-vous ? », « Pour qui travaillez-vous ? », « Qu'est-ce qui compte le plus pour vous ? ».
- **FR-005**: Chaque question DOIT accepter une réponse libre et proposer des exemples sélectionnables, comme « Une famille », « Une entreprise de montage vidéo » ou « Un secrétariat » pour la première.
- **FR-006**: Les trois réponses sont obligatoires pour créer un contexte, avec 500 caractères au maximum chacune.
- **FR-007**: Le système DOIT produire un texte d'instructions en français en plaçant les réponses, telles quelles, dans un modèle fixe. Aucune IA n'est utilisée et les réponses ne quittent pas l'application.
- **FR-008**: La personne DOIT pouvoir modifier librement ce texte avant de le valider, dans la limite de 4 000 caractères.
- **FR-009**: Le système DOIT conserver les réponses et le texte validé. Le texte validé est le seul contexte qui s'applique.
- **FR-010**: Un texte corrigé à la main NE DOIT PAS être remplacé sans l'accord de la personne.
- **FR-011**: Un espace DOIT avoir un contexte à sa création, sauf un sous-espace qui peut utiliser celui de son parent.
- **FR-012**: Modifier le nom, l'emplacement ou l'apparence NE DOIT PAS obliger à refaire le questionnaire.

**Héritage**

- **FR-013**: Le système DOIT pouvoir indiquer, pour chaque espace, le contexte que recevront ses agents, et l'afficher avec sa provenance.
- **FR-014**: Dans un sous-espace, le contexte propre s'applique s'il existe, sinon celui du parent le plus proche qui en a un. Un seul contexte s'applique : les deux textes ne s'additionnent pas.

**Apparence**

- **FR-015**: Un espace DOIT pouvoir recevoir une description facultative de 200 caractères au maximum, avec des exemples proposés.
- **FR-016**: Un espace DOIT avoir une icône et une couleur choisies dans une sélection fournie. Une proposition est faite d'office et la personne peut en changer.
- **FR-017**: L'icône et la couleur DOIVENT apparaître dans la liste des espaces, sur les cartes et dans le titre de l'espace. La description apparaît dans l'espace ouvert et sur sa carte.
- **FR-018**: La couleur NE DOIT jamais être le seul moyen de distinguer un espace, et les textes DOIVENT rester lisibles avec chaque couleur.

**Droits et existant**

- **FR-019**: Consulter l'apparence et le contexte demande le droit de consulter les espaces, les créer celui de créer, les changer celui de modifier. Une action sans droit est cachée et refusée.
- **FR-020**: Ces informations NE DOIVENT être visibles et modifiables que dans l'organisation de l'espace, ou par le SUPER_ADMIN dans l'organisation qu'il a choisie.
- **FR-021**: Les espaces existants DOIVENT être conservés sans contexte, avec une apparence neutre et une invitation à compléter leur contexte pour les personnes qui peuvent les modifier.
- **FR-022**: Supprimer un espace DOIT aussi supprimer ses réponses et ses instructions.

### Key Entities

- **Espace de travail** : existe déjà (nom, emplacement, organisation). Il reçoit une description, une icône et une couleur.
- **Contexte** : appartient à un seul espace. Il réunit les trois réponses et le texte d'instructions validé. Un espace en a un ou aucun.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran crée un espace avec son contexte en moins de 3 minutes.
- **SC-002**: Le texte d'instructions reprend les trois réponses dans 100 % des cas et s'affiche en moins d'une seconde.
- **SC-003**: Le texte validé est retrouvé à l'identique à chaque réouverture.
- **SC-004**: Un espace peut être créé sans choisir soi-même d'icône, de couleur ni de description.
- **SC-005**: Aucun espace existant n'est perdu ou modifié par l'arrivée de la fonctionnalité.
- **SC-006**: Le parcours complet se fait sur téléphone et uniquement au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- « Passer à l'étape suivante » désigne la fin de la création : l'espace est enregistré et s'ouvre. La création d'agents fera l'objet d'une autre spécification.
- Aucun agent n'existe encore. Cette fonctionnalité prépare et affiche le contexte dont ils hériteront.
- Les questions sont les mêmes pour tous et ne sont pas modifiables dans l'application.
- Les questions vouvoient la personne, comme le reste de l'application. Les instructions présentent chaque réponse sous un titre : « Qui je suis et ce que je fais », « Pour qui je travaille », « Ce qui compte le plus pour moi ». La phrase reste ainsi correcte quelle que soit la réponse.
- L'icône et la couleur viennent d'une sélection. Envoyer sa propre image n'est pas prévu.
- L'historique des anciennes versions d'un contexte n'est pas conservé.
- Les longueurs maximales sont des propositions.
