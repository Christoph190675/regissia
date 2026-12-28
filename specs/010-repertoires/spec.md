# Feature Specification: Répertoire d'un espace de travail

**Feature Branch**: `feat/#10-repertoires`

**Created**: 2026-12-28

**Status**: Validée le 2026-12-28

**Input**: User description: "On va ajouter une nouvelle fonctionnalité pour les workspaces : chaque workspace va être associé à un répertoire. Ce répertoire peut être local. Puis : « on aura la possibilité d'avoir un répertoire sur le cloud » et « la hiérarchie des workspaces suit la hiérarchie des répertoires »."

Aujourd'hui, une personne joint ses fichiers un par un à chaque lancement d'un assistant, puis
télécharge les résultats un par un. Avec un répertoire associé à l'espace, elle choisit les fichiers
directement dedans et y range les résultats.

Dans l'interface, on dit « dossier ». L'arborescence des espaces suit celle des dossiers : un
sous-espace correspond à un sous-dossier du dossier de son espace parent.

**Deux sortes de dossiers**

| | Dossier local | Dossier cloud |
|---|---|---|
| Où il se trouve | Sur l'ordinateur de la personne | Dans Google Drive ou OneDrive |
| Qui l'utilise | Chacun choisit le sien, pour le même espace | Un seul, commun aux membres de l'organisation |
| Navigateurs | Chrome, Edge et proches. Ni Firefox ni Safari | Tous, téléphone compris |
| Accord à donner | Par chaque personne, dans son navigateur | Une fois, par la personne qui relie son compte cloud |

Dans les deux cas, l'IA ne voit jamais le dossier. Elle ne reçoit que les fichiers choisis pour un
lancement.

## Clarifications

### Session 2026-12-28

- Q: Quels types de répertoires en dehors du local ? → A: Un répertoire sur le cloud est aussi possible.
- Précision de Christoph : la hiérarchie des workspaces suit la hiérarchie des répertoires.
- Q: Que deviennent les sous-dossiers déjà présents quand on associe un dossier ? → A: Regissia les liste, et la personne choisit ceux qui deviennent des sous-espaces.
- Q: À quoi sert le dossier ? → A: Usage proposé dans la spécification et validé par Christoph : y prendre les fichiers à confier aux assistants et y ranger leurs résultats.
- Q: Quels services cloud ? → A: Google Drive et OneDrive, après le dossier local, proposé dans la spécification et validé par Christoph.
- Q: Google Drive impose un audit annuel pour voir tout un dossier. Que faire ? → A: Google Drive en accès limité. Regissia n'y voit pas les fichiers déjà présents, sauf ceux que la personne lui désigne.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Associer un dossier local à un espace (Priority: P1)

Une personne ouvre un espace de premier niveau et lui associe un dossier de son ordinateur.
L'espace affiche le nom de ce dossier. Elle peut en changer ou le dissocier.

**Why this priority**: c'est la demande d'origine, et le reste s'appuie dessus.

**Independent Test**: associer un dossier, recharger la page et retrouver son nom, en choisir un
autre, puis le dissocier et vérifier que ses fichiers sont intacts.

**Acceptance Scenarios**:

1. **Given** un espace de premier niveau sans dossier, **When** la personne l'ouvre, **Then** il lui propose d'en associer un et explique à quoi il sert.
2. **Given** cette proposition, **When** elle choisit un dossier et donne son accord au navigateur, **Then** l'espace affiche le nom du dossier.
3. **Given** un dossier associé, **When** elle revient plus tard sur le même ordinateur, avec le même navigateur, **Then** l'association est conservée. Si le navigateur redemande l'accord, un clic suffit, sans rechercher le dossier.
4. **Given** le choix d'un dossier, **When** elle annule ou refuse l'accord, **Then** rien ne change.
5. **Given** un dossier associé, **When** elle le change ou le dissocie, **Then** aucun fichier n'est supprimé ni déplacé.
6. **Given** un collègue qui ouvre le même espace, **When** il n'a pas associé de dossier local, **Then** l'espace lui propose de choisir le sien, sans lui montrer celui des autres.
7. **Given** la création d'un espace, **When** elle est terminée, **Then** l'espace s'ouvre avec la proposition d'associer un dossier.

---

### User Story 2 - Faire suivre aux espaces l'arborescence des dossiers (Priority: P1)

Quand un espace a un dossier, ses sous-espaces correspondent à des sous-dossiers. La personne peut
créer des sous-espaces à partir des sous-dossiers existants, ou créer un sous-espace et son
sous-dossier en même temps.

**Why this priority**: demandé explicitement. On retrouve la même organisation dans Regissia et dans
ses documents.

**Independent Test**: associer un dossier qui contient trois sous-dossiers, en cocher deux, vérifier
que deux sous-espaces sont créés, puis créer un nouveau sous-espace et trouver son sous-dossier.

**Acceptance Scenarios**:

1. **Given** un dossier qui contient des sous-dossiers, **When** la personne l'associe, **Then** elle voit la liste des sous-dossiers et coche ceux qui deviennent des sous-espaces. Aucun n'est coché d'avance.
2. **Given** des sous-dossiers cochés, **When** elle valide, **Then** un sous-espace du même nom est créé pour chacun, à la même place dans l'arborescence, avec le contexte hérité de son parent.
3. **Given** un espace qui a un dossier, **When** elle y crée un sous-espace, **Then** il est relié au sous-dossier du même nom, créé s'il n'existe pas.
4. **Given** un sous-dossier ajouté plus tard hors de Regissia, **When** elle choisit « Voir les nouveaux sous-dossiers », **Then** il est proposé à son tour.
5. **Given** des sous-espaces créés avant l'association, **When** elle associe un dossier à leur parent, **Then** chacun est relié au sous-dossier du même nom s'il existe. Sinon, l'écran propose de le créer ou d'en choisir un autre dans le dossier parent.
6. **Given** un sous-espace relié, **When** il est renommé, **Then** il reste relié au même sous-dossier, dont le nom ne change pas.
7. **Given** un sous-espace relié, **When** il est déplacé dans un autre espace, **Then** l'écran annonce que ses fichiers restent où ils sont et qu'il sera relié à un sous-dossier de son nouveau parent.
8. **Given** des sous-dossiers à cocher, **When** l'écran s'affiche, **Then** il rappelle que les noms cochés seront visibles des membres de l'organisation.

---

### User Story 3 - Confier des fichiers du dossier à un assistant (Priority: P1)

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

### User Story 4 - Ranger un résultat dans le dossier (Priority: P1)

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

### User Story 5 - Associer un dossier cloud (Priority: P2)

Une personne qui peut modifier l'espace relie son compte Google Drive ou OneDrive et y choisit un
dossier. Les membres de l'organisation qui utilisent l'espace s'en servent, sans relier de compte.

**Why this priority**: c'est la seule façon de partager le même dossier et d'en profiter dans tous
les navigateurs. Elle passe après le dossier local, car elle dépend d'une inscription de Regissia
chez Google et Microsoft.

**Independent Test**: associer un dossier cloud, puis, avec le compte d'un collègue et dans Firefox,
confier un de ses fichiers à un assistant et y ranger le résultat.

**Acceptance Scenarios**:

1. **Given** le droit de modifier l'espace, **When** la personne choisit « Dossier cloud », **Then** elle se connecte chez Google ou Microsoft, sur leur page, et choisit un dossier.
2. **Given** ce choix, **When** elle valide, **Then** l'écran a annoncé que les membres qui ont accès à l'espace pourront utiliser les fichiers de ce dossier par Regissia.
3. **Given** un dossier cloud associé, **When** un collègue ouvre l'espace, **Then** il utilise ce dossier selon ses droits, dans n'importe quel navigateur.
4. **Given** un espace qui a un dossier cloud, **When** une personne veut lui associer un dossier local, **Then** l'écran explique que le dossier cloud doit d'abord être dissocié.
5. **Given** l'accord retiré chez Google ou Microsoft, **When** l'espace s'ouvre, **Then** il indique que le dossier est à relier de nouveau et les assistants restent utilisables.
6. **Given** une personne sans le droit de modifier l'espace, **When** elle l'ouvre, **Then** elle ne peut ni changer ni dissocier le dossier cloud.
7. **Given** un dossier cloud dissocié, **When** plus aucun espace n'utilise ce compte, **Then** l'accès conservé par Regissia est effacé.
8. **Given** un dossier Google Drive, **When** l'espace ou le choix des fichiers l'affiche, **Then** l'écran précise que seuls les éléments ajoutés à Regissia ou rangés par lui sont visibles, sans jamais présenter le dossier comme vide.
9. **Given** un dossier Google Drive, **When** la personne qui a relié le compte choisit « Ajouter depuis Google Drive », **Then** elle désigne des fichiers ou des sous-dossiers de ce dossier dans la fenêtre de Google, et ils deviennent visibles pour les membres qui utilisent l'espace.
10. **Given** un élément désigné hors du dossier associé, **When** elle valide, **Then** il est refusé avec une explication.

---

### User Story 6 - Travailler sans dossier (Priority: P1)

Une personne dont le navigateur ou l'appareil ne permet pas d'associer un dossier utilise ses espaces
et ses assistants comme aujourd'hui.

**Why this priority**: rendre le dossier obligatoire bloquerait tous les utilisateurs de Firefox et
de Safari, dont ceux d'iPhone.

**Independent Test**: dans Firefox et dans Safari pour iPhone, ouvrir un espace, lire l'explication,
puis lancer un assistant avec un fichier joint et télécharger le résultat.

**Acceptance Scenarios**:

1. **Given** un navigateur qui ne le permet pas, **When** la personne ouvre un espace, **Then** un message le dit simplement, cite des navigateurs compatibles et rappelle qu'un dossier cloud est possible, sans bouton inutilisable.
2. **Given** l'absence de dossier, quelle qu'en soit la raison, **When** elle utilise un assistant, **Then** elle peut joindre des fichiers et télécharger les résultats.

### Edge Cases

- Le dossier a été renommé, déplacé ou supprimé : l'espace le signale et propose d'en choisir un autre.
- Le dossier est sur un disque externe débranché : même message, et l'association est conservée.
- Le navigateur refuse un dossier sensible, comme ceux du système : un message invite à en choisir un autre.
- Le dossier est vide : l'écran le dit et permet de joindre d'autres fichiers.
- Le dossier contient des milliers de fichiers : la liste s'ouvre dossier par dossier.
- Les données du navigateur sont effacées : l'association est perdue, pas les fichiers. L'espace propose d'en associer un de nouveau.
- Le parent est dissocié : ses sous-espaces ne sont plus reliés, et aucun fichier n'est touché.
- Un sous-dossier porte un nom refusé pour un espace ou déjà pris : il est signalé et n'est pas créé, les autres le sont.
- Les sous-dossiers cochés dépassent les limites de l'arborescence (10 niveaux, 1 000 espaces) : un message l'indique avant la création.
- La personne qui a relié le dossier cloud quitte l'organisation : son accès est effacé, et l'espace propose de relier un dossier.
- Le stockage cloud est plein ou ne répond pas : le résultat reste disponible dans Regissia et peut être rangé plus tard.
- L'espace est supprimé : l'association disparaît, le dossier et ses fichiers restent. La confirmation le précise.
- Deux comptes utilisent le même navigateur : aucun ne voit ni n'utilise le dossier associé par l'autre.
- Le nom de l'assistant contient des caractères interdits dans un nom de dossier : ils sont remplacés.
- Le dossier est synchronisé par un logiciel de l'ordinateur, comme OneDrive : il s'utilise comme un dossier local.

## Requirements *(mandatory)*

### Functional Requirements

**Association**

- **FR-001**: Une personne qui consulte un espace de premier niveau DOIT pouvoir lui associer un dossier de son ordinateur, en changer et le dissocier. Il a un seul dossier local à la fois par personne et par navigateur.
- **FR-002**: L'espace DOIT afficher le nom de son dossier, sa sorte et son état : disponible, accord à redonner ou introuvable.
- **FR-003**: L'association locale DOIT être conservée d'une visite à l'autre sur le même navigateur, et réservée au compte qui l'a faite.
- **FR-004**: Une personne qui peut modifier un espace de premier niveau DOIT pouvoir lui associer un dossier Google Drive ou OneDrive, commun à l'organisation. Un espace a soit un dossier cloud, soit des dossiers locaux.
- **FR-005**: Le dossier est proposé pour chaque espace, mais son absence NE DOIT rien bloquer.

- **FR-006**: Avec Google Drive, Regissia NE DOIT demander que l'accès limité aux éléments qu'il crée ou que la personne lui désigne. La reprise des sous-dossiers et le choix des fichiers portent sur ces seuls éléments. OneDrive n'a pas cette limite.

**Arborescence**

- **FR-007**: Le dossier d'un sous-espace DOIT être un sous-dossier direct de celui de son parent. Il NE DOIT PAS être choisi ailleurs.
- **FR-008**: À l'association et sur demande ensuite, Regissia DOIT proposer les sous-dossiers existants, à tous les niveaux permis, et ne créer que les sous-espaces cochés. Cocher un sous-dossier coche ses parents.
- **FR-009**: Créer un sous-espace dans un espace relié DOIT créer son sous-dossier s'il n'existe pas. Si le dossier n'est pas accessible à ce moment-là, le sous-espace est créé et l'écran proposera le sous-dossier plus tard.
- **FR-010**: Renommer, déplacer ou supprimer un espace NE DOIT ni renommer, ni déplacer, ni supprimer un dossier. Aucun espace n'est renommé, déplacé ou supprimé à cause d'un changement dans les dossiers.

**Fichiers**

- **FR-011**: La personne DOIT pouvoir parcourir le dossier et choisir des fichiers à joindre à une demande. Les limites actuelles s'appliquent au total des fichiers joints : 5 fichiers, 10 Mo chacun.
- **FR-012**: La personne DOIT pouvoir ranger la réponse et les fichiers d'un travail terminé dans le dossier, dans un sous-dossier au nom de l'assistant.
- **FR-013**: Regissia NE DOIT JAMAIS supprimer, déplacer ni remplacer un fichier du dossier.

**Confidentialité et droits**

- **FR-014**: Aucun fichier NE DOIT être transmis à Regissia ou à l'IA sans avoir été choisi pour un lancement. L'écran le dit avant l'association.
- **FR-015**: Pour un dossier local, Regissia NE DOIT conserver sur ses serveurs ni le nom du dossier, ni son emplacement, ni la liste de ses fichiers. Seuls les noms des sous-dossiers cochés y arrivent, comme noms de sous-espaces. Les fichiers joints à un lancement sont conservés avec son résultat, comme aujourd'hui.
- **FR-016**: Choisir des fichiers pour un lancement demande le droit d'exporter des assistants, comme le lancement. Ranger un résultat demande le droit de consulter l'assistant, comme son téléchargement. Créer des sous-espaces à partir de sous-dossiers demande le droit de créer des espaces.
- **FR-017**: Les autres membres de l'organisation, ADMIN et SUPER_ADMIN compris, NE DOIVENT voir ni le dossier local associé par une personne, ni son contenu.
- **FR-018**: Regissia NE DOIT JAMAIS demander le mot de passe d'un compte cloud. L'accès accordé DOIT être chiffré, jamais affiché ni écrit dans un journal, et limité à l'organisation et au dossier choisi : aucun écran NE DOIT permettre d'en sortir.

### Key Entities

- **Dossier local associé** : relie un espace, une personne et un navigateur à un dossier de l'ordinateur. Nom et état. Il reste sur l'ordinateur.
- **Dossier cloud associé** : relie un espace à un dossier d'un compte Google Drive ou OneDrive, pour toute l'organisation. Service, nom, état, personne qui l'a relié, accès protégé.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran associe un dossier en moins d'une minute.
- **SC-002**: Avec un dossier associé, ranger un résultat complet demande un seul clic, plus l'accord du navigateur s'il le redemande.
- **SC-003**: Aucun fichier existant n'est modifié ni perdu, dans 100 % des cas.
- **SC-004**: Seuls les fichiers choisis sont transmis, dans 100 % des lancements.
- **SC-005**: Tout ce qui est possible aujourd'hui sans dossier le reste, dans tous les navigateurs pris en charge.
- **SC-006**: Après l'association, chaque sous-espace relié se trouve à la même place que son sous-dossier, dans 100 % des cas.
- **SC-007**: Les parcours se font au clavier et sur téléphone, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- État vérifié le 2026-12-28, à revérifier au moment du plan : l'accès à un dossier choisi par la personne existe dans Chrome et Edge, y compris Chrome pour Android, mais pas dans Firefox ni Safari (https://caniuse.com/mdn-api_window_showdirectorypicker). Le navigateur peut redemander l'accord à une visite suivante (https://developer.chrome.com/articles/file-system-access/).
- « Chaque workspace va être associé à un répertoire » est compris comme : chaque espace peut en avoir un, et l'application y invite. Une obligation exclurait Firefox et Safari.
- Le rangement se fait à la demande, pour les deux sortes de dossiers : un travail peut finir alors que la page est fermée, et Regissia n'a alors aucun accès à un dossier local.
- Un accès permanent à un dossier local, page fermée ou dans tous les navigateurs, demanderait un logiciel à installer sur chaque ordinateur. Il n'est pas prévu.
- Le contenu du dossier n'est ni copié ni synchronisé avec Regissia.
- Google Drive, vérifié le 2026-12-28 (https://developers.google.com/workspace/drive/api/guides/api-specific-auth) : l'accès simple ne porte que sur les fichiers que la personne choisit ou que Regissia crée. Lire tout un dossier existant demande un accès dit restreint, soumis à une vérification par Google et, si les données passent par un serveur, à un audit de sécurité. Christoph a choisi l'accès simple le 2026-12-28 : voir research.md.
- OneDrive : l'accès demandé porte sur tous les fichiers de la personne, et c'est Regissia qui se limite au dossier choisi. Voir research.md.
- Relier Google Drive et OneDrive demande d'inscrire Regissia chez Google et Microsoft. Christoph devra le faire avec ses comptes, et ajouter les réglages obtenus dans `.env`.
