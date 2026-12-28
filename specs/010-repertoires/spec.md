# Feature Specification: Répertoire d'un espace de travail

**Feature Branch**: `feat/#10-repertoires`

**Created**: 2026-12-28

**Status**: À valider par Christoph

**Input**: User description: "On va ajouter une nouvelle fonctionnalité pour les workspaces : chaque workspace va être associé à un répertoire. Ce répertoire peut être local."

Aujourd'hui, une personne joint ses fichiers un par un à chaque lancement d'un assistant, puis
télécharge les résultats un par un. Avec un répertoire associé à l'espace, elle choisit les fichiers
directement dedans et y range les résultats.

Dans l'interface, on dit « dossier ». Cette première version traite le dossier local, c'est-à-dire un
dossier de l'ordinateur de la personne.

**Ce qu'un dossier local permet, et ne permet pas**

- Regissia est un site web : il n'accède à un dossier que si la personne le choisit elle-même et
  donne son accord dans son navigateur.
- Un espace est partagé par l'organisation, mais un dossier local n'existe que sur un ordinateur.
  Chacun associe donc son propre dossier au même espace.
- L'IA ne voit jamais le dossier. Elle ne reçoit que les fichiers choisis pour un lancement.
- Firefox et Safari ne donnent pas cet accès aux sites. Avec eux, on continue à joindre et à
  télécharger les fichiers comme aujourd'hui.

## Clarifications

### Session 2026-12-28

- Q: À quoi sert le dossier ? → [NEEDS CLARIFICATION: Christoph ne l'a pas précisé. Proposé ici : y prendre les fichiers à confier aux assistants et y ranger leurs résultats.]
- Q: Quels autres types de répertoires que le dossier local ? → [NEEDS CLARIFICATION: « peut être local » laisse entendre d'autres types, comme un stockage en ligne. Proposé ici : le dossier local d'abord, les autres dans une fonctionnalité suivante.]

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Associer un dossier à un espace (Priority: P1)

Une personne ouvre un espace et lui associe un dossier de son ordinateur. L'espace affiche le nom de
ce dossier. Elle peut en changer ou le dissocier.

**Why this priority**: c'est la demande d'origine, et le reste s'appuie dessus.

**Independent Test**: associer un dossier, recharger la page et retrouver son nom, en choisir un
autre, puis le dissocier et vérifier que ses fichiers sont intacts.

**Acceptance Scenarios**:

1. **Given** un espace sans dossier, **When** la personne l'ouvre, **Then** il lui propose d'en associer un et explique à quoi il sert.
2. **Given** cette proposition, **When** elle choisit un dossier et donne son accord au navigateur, **Then** l'espace affiche le nom du dossier.
3. **Given** un dossier associé, **When** elle revient plus tard sur le même ordinateur, avec le même navigateur, **Then** l'association est conservée. Si le navigateur redemande l'accord, un clic suffit, sans rechercher le dossier.
4. **Given** le choix d'un dossier, **When** elle annule ou refuse l'accord, **Then** rien ne change.
5. **Given** un dossier associé, **When** elle le change ou le dissocie, **Then** aucun fichier n'est supprimé ni déplacé.
6. **Given** un collègue qui ouvre le même espace, **When** il n'a pas associé de dossier, **Then** l'espace lui propose de choisir le sien, sans lui montrer celui des autres.
7. **Given** la création d'un espace, **When** elle est terminée, **Then** l'espace s'ouvre avec la proposition d'associer un dossier.

---

### User Story 2 - Confier des fichiers du dossier à un assistant (Priority: P1)

Au moment de lancer un assistant, la personne voit les fichiers du dossier et coche ceux dont il a
besoin.

**Why this priority**: c'est ce qui évite de rechercher ses fichiers à chaque lancement.

**Independent Test**: lancer un assistant avec deux fichiers du dossier et vérifier que l'IA a reçu
ces deux-là et aucun autre.

**Acceptance Scenarios**:

1. **Given** un dossier associé, **When** la personne prépare une demande, **Then** elle voit les fichiers et sous-dossiers du dossier, et peut cocher des fichiers.
2. **Given** des fichiers cochés, **When** elle lance l'assistant, **Then** eux seuls sont transmis, dans leur version du moment.
3. **Given** un fichier situé ailleurs, **When** elle prépare sa demande, **Then** elle peut toujours le joindre comme aujourd'hui.
4. **Given** des fichiers trop nombreux ou trop lourds, **When** elle lance l'assistant, **Then** un message indique la limite et rien n'est transmis.
5. **Given** un fichier coché puis supprimé ou déplacé, **When** elle lance l'assistant, **Then** un message nomme ce fichier et rien n'est transmis.

---

### User Story 3 - Ranger un résultat dans le dossier (Priority: P1)

Quand un travail est terminé, la personne range le résultat dans le dossier en un clic.

**Why this priority**: les résultats rejoignent les documents de travail, sans téléchargements à trier.

**Independent Test**: ranger deux fois le même résultat, puis vérifier dans le dossier que la réponse
et les fichiers y sont, et que rien n'a été remplacé.

**Acceptance Scenarios**:

1. **Given** un travail terminé et un dossier associé, **When** la personne choisit « Ranger dans le dossier », **Then** la réponse et les fichiers produits sont enregistrés dans un sous-dossier au nom de l'assistant.
2. **Given** un fichier du même nom déjà présent, **When** elle range le résultat, **Then** le nouveau reçoit un numéro et l'ancien est intact.
3. **Given** un rangement réussi, **When** il se termine, **Then** l'écran indique où se trouvent les fichiers.
4. **Given** un disque plein ou un accord retiré, **When** elle range le résultat, **Then** un message l'explique et le résultat reste disponible dans Regissia.

---

### User Story 4 - Travailler sans dossier (Priority: P1)

Une personne dont le navigateur ou l'appareil ne permet pas d'associer un dossier utilise ses espaces
et ses assistants comme aujourd'hui.

**Why this priority**: rendre le dossier obligatoire bloquerait tous les utilisateurs de Firefox et
de Safari, dont ceux d'iPhone.

**Independent Test**: dans Firefox et dans Safari pour iPhone, ouvrir un espace, lire l'explication,
puis lancer un assistant avec un fichier joint et télécharger le résultat.

**Acceptance Scenarios**:

1. **Given** un navigateur qui ne le permet pas, **When** la personne ouvre un espace, **Then** un message le dit simplement et cite des navigateurs compatibles, sans bouton inutilisable.
2. **Given** l'absence de dossier, quelle qu'en soit la raison, **When** elle utilise un assistant, **Then** elle peut joindre des fichiers et télécharger les résultats.

### Edge Cases

- Le dossier a été renommé, déplacé ou supprimé : l'espace le signale et propose d'en choisir un autre.
- Le dossier est sur un disque externe débranché : même message, et l'association est conservée.
- Le navigateur refuse un dossier sensible, comme ceux du système : un message invite à en choisir un autre.
- Le dossier est vide : l'écran le dit et permet de joindre d'autres fichiers.
- Le dossier contient des milliers de fichiers : la liste s'ouvre dossier par dossier.
- Les données du navigateur sont effacées : l'association est perdue, pas les fichiers. L'espace propose d'en associer un de nouveau.
- L'espace est renommé ou déplacé : l'association est conservée.
- L'espace est supprimé : l'association disparaît, le dossier et ses fichiers restent. La confirmation le précise.
- Deux comptes utilisent le même navigateur : aucun ne voit ni n'utilise le dossier associé par l'autre.
- Le nom de l'assistant contient des caractères interdits dans un nom de dossier : ils sont remplacés.
- Le dossier est synchronisé par un logiciel de l'ordinateur, comme OneDrive : il s'utilise comme un dossier local.

## Requirements *(mandatory)*

### Functional Requirements

**Association**

- **FR-001**: Une personne qui consulte un espace DOIT pouvoir lui associer un dossier de son ordinateur, en changer et le dissocier. Un espace a un seul dossier à la fois par personne et par navigateur.
- **FR-002**: L'espace DOIT afficher le nom de son dossier et son état : disponible, accord à redonner ou introuvable.
- **FR-003**: Un sous-espace sans dossier DOIT utiliser celui de l'espace parent le plus proche, en indiquant d'où il vient. Il peut avoir le sien.
- **FR-004**: L'association DOIT être conservée d'une visite à l'autre sur le même navigateur, et réservée au compte qui l'a faite.
- **FR-005**: Le dossier est proposé pour chaque espace, mais son absence NE DOIT rien bloquer.

**Fichiers**

- **FR-006**: La personne DOIT pouvoir parcourir le dossier et choisir des fichiers à joindre à une demande. Les limites actuelles s'appliquent au total des fichiers joints : 5 fichiers, 10 Mo chacun.
- **FR-007**: La personne DOIT pouvoir ranger la réponse et les fichiers d'un travail terminé dans le dossier, dans un sous-dossier au nom de l'assistant.
- **FR-008**: Regissia NE DOIT JAMAIS supprimer, déplacer ni remplacer un fichier du dossier.

**Confidentialité et droits**

- **FR-009**: Aucun fichier NE DOIT quitter l'ordinateur sans avoir été choisi pour un lancement. L'écran le dit avant l'association.
- **FR-010**: Regissia NE DOIT conserver sur ses serveurs ni le nom du dossier, ni son emplacement, ni la liste de ses fichiers. Les fichiers joints à un lancement sont conservés avec son résultat, comme aujourd'hui.
- **FR-011**: Choisir des fichiers pour un lancement demande le droit d'exporter des assistants, comme le lancement. Ranger un résultat demande le droit de consulter l'assistant, comme son téléchargement.
- **FR-012**: Les autres membres de l'organisation, ADMIN et SUPER_ADMIN compris, NE DOIVENT voir ni le dossier associé par une personne, ni son contenu.

### Key Entities

- **Dossier associé** : relie un espace, une personne et un navigateur à un dossier de l'ordinateur. Nom et état. Il reste sur l'ordinateur.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran associe un dossier en moins d'une minute.
- **SC-002**: Avec un dossier associé, ranger un résultat complet demande un seul clic, plus l'accord du navigateur s'il le redemande.
- **SC-003**: Aucun fichier existant n'est modifié ni perdu, dans 100 % des cas.
- **SC-004**: Seuls les fichiers choisis sont transmis, dans 100 % des lancements.
- **SC-005**: Tout ce qui est possible aujourd'hui sans dossier le reste, dans tous les navigateurs pris en charge.
- **SC-006**: Les parcours se font au clavier et sur téléphone, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- État vérifié le 2026-12-28, à revérifier au moment du plan : l'accès à un dossier choisi par la personne existe dans Chrome et Edge, y compris Chrome pour Android, mais pas dans Firefox ni Safari (https://caniuse.com/mdn-api_window_showdirectorypicker). Le navigateur peut redemander l'accord à une visite suivante (https://developer.chrome.com/articles/file-system-access/).
- « Chaque workspace va être associé à un répertoire » est compris comme : chaque espace peut en avoir un, et l'application y invite. Une obligation exclurait Firefox et Safari.
- Le rangement se fait à la demande : un travail peut finir alors que la page est fermée, et Regissia n'a alors aucun accès au dossier.
- Un accès permanent, page fermée ou dans tous les navigateurs, demanderait un logiciel à installer sur chaque ordinateur. Il n'est pas prévu.
- Le contenu du dossier n'est ni copié ni synchronisé avec Regissia.
