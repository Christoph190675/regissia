# Feature Specification: Assistants

**Feature Branch**: `feat/#7-assistants`

**Created**: 2026-12-26

**Status**: Validée le 2026-12-26

**Input**: User description: "Au lieu de créer des agents IA, on va créer des skills, que l'on va appeler dans l'application des « assistants ». Exporter vers un outil comme Claude : l'utilisateur entre ses données de connexion à l'IA de son choix (Claude, ChatGPT, etc.) et les skills y sont exportés. Regissia n'est qu'un moyen de visualiser les différents assistants et de récupérer les résultats, il ne se substitue pas à une IA. Un assistant se définit par un nom, une description, un contexte (celui de l'espace parent) et une mission, générée à partir de questions : quand faut-il l'utiliser ; que doit-il faire ; quel doit être le résultat, comment le choisir ; où chercher les informations (web, local, etc.) ; où ranger les résultats ; ce que j'obtiens à la fin."

> Depuis la fonctionnalité 012 (`specs/012-competences/`), les compétences remplacent les six questions
> et la mission : FR-003 à FR-005, et la partie « mission » de FR-001 et FR-007, ne s'appliquent plus.

Un assistant est un skill : un petit dossier d'instructions, dans un format ouvert, que plusieurs IA
savent lire. Regissia aide à l'écrire, à le ranger et à l'envoyer. C'est toujours l'IA choisie par la
personne qui fait le travail.

## Clarifications

### Session 2026-12-26

- Q: Où l'assistant est-il utilisé ? → A: Dans l'IA choisie par l'utilisateur, où Regissia l'exporte. Regissia montre les assistants et récupère les résultats, sans se substituer à une IA.
- Q: L'assistant hérite-t-il du contexte de son espace ? → A: Oui.
- Q: Quelles questions définissent un assistant ? → A: Un nom, une description, le contexte de l'espace parent, et une mission générée à partir de six questions.
- Q: Comment récupérer les résultats dans Regissia ? → A: En lançant l'assistant depuis Regissia : l'IA fait le travail avec une clé d'API, et chaque lancement est facturé par le fournisseur.
- Ajout de Christoph : les informations de connexion (clés d'API) aux différentes IA s'appellent des « connecteurs » et ont leur propre interface de gestion.
- Q: Connecteurs personnels ou partagés ? → A: Communs à l'organisation et gérés par l'administrateur. Une organisation peut avoir plusieurs connecteurs, vers une ou plusieurs IA.
- Précisions de Christoph : un connecteur a un nom, qui sert à le sélectionner dans l'assistant, et un modèle, choisi dans une liste récupérée auprès de l'IA concernée.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Créer un assistant en répondant à des questions (Priority: P1)

Dans un espace, une personne crée un assistant. Elle lui donne un nom et une description, voit le
contexte qu'il reçoit de l'espace, puis répond à six questions. Regissia en tire sa mission, qu'elle
relit, corrige si besoin, puis valide. L'assistant apparaît dans l'espace.

**Why this priority**: c'est le cœur du produit. Sans assistant, il n'y a rien à exporter.

**Independent Test**: dans un espace qui a un contexte, créer un assistant, corriger sa mission, le
valider, puis le rouvrir et retrouver le même texte et le contexte de l'espace.

**Acceptance Scenarios**:

1. **Given** un espace et le droit de créer des assistants, **When** la personne choisit « Créer un assistant », **Then** elle donne un nom et une description, choisit un connecteur par son nom, et lit le contexte hérité avec le nom de l'espace dont il vient.
2. **Given** le nom et la description remplis, **When** elle continue, **Then** les six questions s'affichent dans l'ordre, chacune avec des exemples.
3. **Given** les six réponses, **When** elle continue, **Then** une mission qui reprend ses réponses s'affiche dans une zone modifiable.
4. **Given** la mission validée, **When** l'enregistrement réussit, **Then** l'assistant s'ouvre et sa carte apparaît dans l'espace.
5. **Given** une réponse manquante, **When** elle veut continuer, **Then** un message indique laquelle et le reste de sa saisie est conservé.
6. **Given** une création en cours, **When** elle annule, **Then** aucun assistant n'est créé.
7. **Given** une organisation sans connecteur, **When** elle crée un assistant, **Then** elle peut le faire sans en choisir, et l'ajouter plus tard.

---

### User Story 2 - Consulter et faire évoluer un assistant (Priority: P1)

La personne ouvre un assistant, lit sa description, son contexte et sa mission. Elle change ses
réponses, corrige le texte ou supprime l'assistant.

**Why this priority**: un assistant s'améliore à l'usage. Il faut pouvoir corriger ses consignes.

**Independent Test**: modifier un assistant par les questions, puis à la main, changer le contexte de
son espace et vérifier que l'assistant suit, puis le supprimer.

**Acceptance Scenarios**:

1. **Given** le droit de consulter les assistants, **When** la personne ouvre un espace, **Then** elle voit une carte par assistant, avec son nom et sa description.
2. **Given** le droit de modifier, **When** elle modifie un assistant, **Then** ses réponses et sa mission sont préremplies.
3. **Given** une mission corrigée à la main, **When** elle change une réponse, **Then** le texte n'est remplacé qu'après son accord.
4. **Given** un changement du contexte de l'espace, **When** elle ouvre l'assistant, **Then** il montre le nouveau contexte.
5. **Given** le droit de supprimer, **When** elle supprime un assistant, **Then** une confirmation est demandée et rappelle que les copies déjà exportées restent dans l'IA.
6. **Given** une personne sans un de ces droits, **When** elle consulte l'espace, **Then** l'action correspondante est cachée et toute tentative est refusée.

---

### User Story 3 - Télécharger un assistant (Priority: P1)

La personne télécharge son assistant sous la forme d'un fichier que son IA sait importer. L'écran
explique comment l'ajouter à Claude, à ChatGPT ou à Gemini.

**Why this priority**: c'est l'export le plus simple. Il ne demande aucune clé et c'est le seul moyen
de retrouver l'assistant dans l'application Claude habituelle de la personne.

**Independent Test**: télécharger un assistant, l'importer dans Claude et constater qu'il est accepté
avec son nom, sa description, son contexte et sa mission.

**Acceptance Scenarios**:

1. **Given** le droit d'exporter, **When** la personne télécharge un assistant, **Then** elle reçoit un fichier au format ouvert des skills, avec le contexte et la mission du moment.
2. **Given** le fichier téléchargé, **When** l'écran s'affiche, **Then** les étapes d'import de chaque IA sont expliquées, avec ses conditions connues.
3. **Given** un nom avec des accents, des espaces ou des majuscules, **When** elle télécharge l'assistant, **Then** le fichier porte un nom adapté, accepté par les IA, et le nom d'origine reste affiché dans Regissia.

---

### User Story 4 - Gérer les connecteurs de l'organisation (Priority: P1)

Un connecteur relie l'organisation à une IA grâce à la clé d'API fournie par celle-ci. Un ADMIN les
gère sur une page « Connecteurs » : il en ajoute autant que nécessaire, vers une ou plusieurs IA, voit
d'un coup d'œil s'ils fonctionnent, les teste, les modifie ou les supprime. Toute l'organisation en
profite, sans jamais voir les clés.

**Why this priority**: demandé explicitement, et nécessaire à l'envoi et au lancement des assistants.

**Independent Test**: en tant qu'ADMIN, ajouter deux connecteurs vers la même IA et un vers une autre,
recharger la page et vérifier que les clés ne sont plus lisibles, en tester un, remplacer sa clé, puis
le supprimer. Vérifier qu'un compte non ADMIN n'a pas accès à la page.

**Acceptance Scenarios**:

1. **Given** un ADMIN, **When** il ouvre « Connecteurs » depuis l'en-tête, **Then** il voit une carte par connecteur, avec son nom, son IA, son modèle et son état : « Connecté » ou « À vérifier ».
2. **Given** la page « Connecteurs », **When** il en ajoute un, **Then** il choisit l'IA, donne un nom au connecteur et saisit la clé. L'écran explique où la créer, et que son usage est facturé à l'organisation par le fournisseur, à part d'un abonnement.
3. **Given** une clé valide, **When** il la saisit, **Then** la liste des modèles disponibles avec cette clé est récupérée auprès de l'IA et il en choisit un.
4. **Given** un modèle choisi, **When** il enregistre, **Then** le connecteur est indiqué comme connecté, avec la date de la dernière vérification et les quatre derniers caractères de la clé, seule partie encore visible.
5. **Given** une clé refusée par le fournisseur, **When** il la saisit, **Then** aucun modèle n'est proposé, rien n'est conservé et un message l'explique.
6. **Given** une IA qui a déjà un connecteur, **When** il en ajoute un autre vers la même IA, **Then** les deux coexistent et se distinguent par leur nom.
7. **Given** un connecteur existant, **When** il le teste, **Then** son état et la date de vérification sont mis à jour.
8. **Given** un connecteur existant, **When** il change son nom ou son modèle, **Then** les assistants qui l'utilisent suivent, sans renvoi, dès leur prochain lancement.
9. **Given** un connecteur existant, **When** il remplace sa clé, **Then** l'ancienne n'est effacée qu'une fois la nouvelle acceptée, et les assistants déjà envoyés sont signalés comme à renvoyer si le compte du fournisseur a changé.
10. **Given** un connecteur existant, **When** il le supprime, **Then** la confirmation indique combien d'assistants l'utilisent. La clé est ensuite effacée, ces assistants restent sans connecteur jusqu'à un nouveau choix, et les résultats déjà reçus sont conservés.
11. **Given** une personne qui n'est pas ADMIN, **When** elle utilise l'application, **Then** la page « Connecteurs » est cachée et refusée. Dans un assistant, elle ne voit que le nom, l'IA, le modèle et l'état des connecteurs.
12. **Given** aucun connecteur, **When** la page s'ouvre, **Then** elle explique à quoi ils servent et rappelle qu'un assistant peut être téléchargé sans connecteur.

---

### User Story 5 - Envoyer un assistant à son IA (Priority: P2)

Dès que l'assistant a un connecteur, la personne l'envoie en un clic. Regissia indique où il a été
envoyé et s'il a changé depuis.

**Why this priority**: c'est l'export demandé, sans fichier à manipuler.

**Independent Test**: envoyer un assistant, le modifier, constater qu'il est signalé comme à renvoyer,
puis le renvoyer.

**Acceptance Scenarios**:

1. **Given** un assistant qui a un connecteur et le droit d'exporter, **When** la personne l'envoie, **Then** il est ajouté au compte de développeur de l'organisation chez le fournisseur et la date d'envoi s'affiche.
2. **Given** un assistant déjà envoyé, **When** sa mission, sa description ou le contexte de son espace change, **Then** il est signalé comme « À renvoyer ».
3. **Given** un assistant déjà envoyé, **When** elle le renvoie, **Then** la version précédente est remplacée, sans doublon.
4. **Given** un assistant sans connecteur, **When** elle veut l'envoyer, **Then** l'écran lui propose d'en choisir un, ou de télécharger le fichier. Si l'organisation n'en a aucun, il propose à un ADMIN d'en ajouter un et invite les autres à s'adresser à un ADMIN.
5. **Given** un assistant déjà envoyé, **When** on lui choisit un autre connecteur, **Then** il est signalé comme « À renvoyer ».
6. **Given** un envoi, **When** il réussit, **Then** l'écran précise que l'assistant n'apparaîtra pas dans l'application Claude ou ChatGPT, et rappelle le téléchargement pour cet usage.

---

### User Story 6 - Lancer un assistant et récupérer le résultat (Priority: P2)

Depuis Regissia, la personne confie une demande à un assistant envoyé à son IA, en joignant au besoin
des fichiers. L'IA fait le travail. Le résultat revient dans Regissia, où elle le lit et le télécharge.

**Why this priority**: les IA ne renvoient pas d'elles-mêmes ce qu'elles ont produit. Regissia ne peut
récupérer que les résultats des demandes qu'il leur a transmises.

**Independent Test**: lancer un assistant avec un fichier joint, attendre la fin, lire la réponse et
télécharger le fichier produit.

**Acceptance Scenarios**:

1. **Given** un assistant envoyé et à jour, **When** la personne écrit sa demande et la lance, **Then** l'écran indique que l'IA travaille et elle peut quitter la page.
2. **Given** un travail terminé, **When** elle ouvre l'assistant, **Then** elle lit la réponse, télécharge les fichiers produits et voit la date, le connecteur et le modèle utilisés et qui l'a lancé.
3. **Given** un travail en échec (clé expirée, crédit épuisé, refus de l'IA), **When** elle ouvre l'assistant, **Then** la raison est expliquée en français et elle peut relancer.
4. **Given** des informations qui se trouvent sur son ordinateur, **When** elle prépare sa demande, **Then** elle peut joindre ces fichiers, car l'IA n'a pas accès à son ordinateur.
5. **Given** plusieurs résultats, **When** elle ouvre l'espace, **Then** « Aujourd'hui » montre les travaux du jour de ses assistants.

---

### User Story 7 - Parler partout d'« assistants » (Priority: P1)

Dans toute l'application, « agent » devient « assistant », y compris dans la gestion des droits. Les
droits déjà donnés sont conservés.

**Why this priority**: deux mots pour la même chose perdraient les utilisateurs.

**Independent Test**: comparer les droits de chaque compte avant et après la mise à jour, et parcourir
tous les écrans.

**Acceptance Scenarios**:

1. **Given** un compte avec des droits sur les agents, **When** l'application est mise à jour, **Then** il a exactement les mêmes droits sur les assistants.
2. **Given** n'importe quel écran, **When** on le parcourt, **Then** le mot « agent » n'y figure plus.

### Edge Cases

- L'espace n'a pas de contexte : l'assistant peut être créé, l'absence est signalée avec un lien pour compléter l'espace.
- L'espace est supprimé : ses assistants et leurs résultats le sont aussi, et la confirmation annonce leur nombre.
- L'espace est déplacé : ses assistants suivent, avec le contexte de son nouvel emplacement.
- Deux assistants du même espace ne peuvent pas porter le même nom.
- Le nom ne contient aucun caractère accepté par les IA, ou un mot qu'elles réservent, comme « Claude » : l'export utilise un nom de remplacement.
- La description dépasse la longueur acceptée par les IA : la limite est annoncée à la saisie.
- La clé est révoquée chez le fournisseur : l'envoi échoue avec un message, le connecteur passe à « À vérifier ».
- Le modèle d'un connecteur n'est plus proposé par le fournisseur : le lancement échoue avec un message, le connecteur passe à « À vérifier » et l'ADMIN en choisit un autre.
- La liste des modèles ne peut pas être récupérée : l'écran le dit et propose de réessayer, sans liste de secours.
- L'assistant a été supprimé chez le fournisseur : le prochain envoi le recrée.
- Le fournisseur ne répond pas : rien n'est perdu et la personne peut réessayer.
- La mission demande de ranger le résultat dans un dossier de l'ordinateur : un travail lancé depuis Regissia ne peut pas le faire, l'écran le précise et propose le téléchargement.
- Le SUPER_ADMIN change d'organisation pendant une saisie : le formulaire se ferme sans rien enregistrer.

## Requirements *(mandatory)*

### Functional Requirements

**Définition d'un assistant**

- **FR-001**: Un assistant DOIT appartenir à un espace et avoir un nom (60 caractères au maximum), une description (200 caractères au maximum), un contexte et une mission. Il peut avoir un connecteur, choisi par son nom parmi ceux de l'organisation.
- **FR-002**: Le contexte DOIT être celui de l'espace, toujours à jour. Il se lit dans l'assistant et ne se modifie que dans l'espace.
- **FR-003**: La mission DOIT être générée à partir de ces six questions, dans cet ordre :
  1. « Quand faut-il l'utiliser ? »
  2. « Que doit-il faire ? »
  3. « Quel résultat attendez-vous, et comment choisir le bon ? »
  4. « Où doit-il chercher les informations ? » (le web, vos documents, etc.)
  5. « Où doit-il ranger les résultats ? »
  6. « Qu'obtenez-vous à la fin ? »
- **FR-004**: Chaque question DOIT accepter une réponse libre de 1 000 caractères au maximum (700 pour la première, reprise dans la description que lisent les IA et qu'elles limitent) et proposer des exemples sélectionnables. Les six réponses sont obligatoires.
- **FR-005**: La mission DOIT être produite par un modèle de texte fixe, sans IA, et rester modifiable dans la limite de 20 000 caractères. Un texte corrigé à la main NE DOIT PAS être remplacé sans accord.
- **FR-006**: Rien n'est enregistré avant la validation finale.

**Export**

- **FR-007**: Un assistant DOIT pouvoir être téléchargé dans le format ouvert des skills, accepté par Claude sans retouche. Le fichier réunit le nom, la description complétée par la réponse à « Quand faut-il l'utiliser ? », le contexte et la mission.
- **FR-008**: L'export NE DOIT contenir ni clé, ni adresse, ni donnée d'un autre espace que ceux dont le contexte est hérité.
- **FR-009**: Une page « Connecteurs » DOIT permettre à un ADMIN d'ajouter, de tester, de modifier et de supprimer les connecteurs de son organisation vers Claude et ChatGPT, avec une clé d'API. Une organisation peut en avoir plusieurs, y compris vers la même IA. Chacun a un nom unique dans l'organisation et un modèle. Le modèle DOIT être choisi dans la liste fournie par l'IA pour cette clé, limitée aux modèles capables d'utiliser un assistant quand cette information est connue. Regissia NE DOIT JAMAIS demander l'identifiant ou le mot de passe d'un compte chez un fournisseur.
- **FR-010**: Un assistant DOIT pouvoir être envoyé à une IA qui a un connecteur, puis renvoyé sans doublon. Regissia indique s'il est à jour, à renvoyer ou jamais envoyé.

**Protection des clés**

- **FR-011**: Une clé DOIT être chiffrée dès son enregistrement et n'être jamais renvoyée au navigateur, affichée en entier, ni écrite dans un journal ou un message d'erreur.
- **FR-012**: Un connecteur appartient à une organisation et n'est utilisable que dans celle-ci. Seul un ADMIN le gère, et personne ne peut relire sa clé, ADMIN et SUPER_ADMIN compris.
- **FR-013**: La clé DOIT être effacée quand le connecteur ou l'organisation est supprimé. Elle reste en place quand l'ADMIN qui l'a saisie quitte l'organisation.
- **FR-014**: Avant le premier envoi à une IA, l'écran DOIT dire quelles informations quittent Regissia, vers quel fournisseur, et que l'usage est facturé à l'organisation.

**Résultats**

- **FR-015**: Une personne DOIT pouvoir lancer un assistant depuis Regissia avec le connecteur et le modèle choisis, puis lire et télécharger le résultat.
- **FR-016**: Aucun travail NE DOIT être lancé sans une action de la personne.
- **FR-017**: Les résultats sont visibles des personnes qui peuvent consulter l'assistant. Celle qui l'a lancé ou une personne qui peut supprimer l'assistant peut les effacer.

**Droits et existant**

- **FR-018**: Consulter, créer, modifier et supprimer un assistant demande le droit du même nom. Le télécharger, l'envoyer et le lancer demande celui d'exporter. Une action sans droit est cachée et refusée.
- **FR-019**: Un assistant, ses envois et ses résultats NE DOIVENT être accessibles que dans leur organisation.
- **FR-020**: Les droits donnés sur les agents DOIVENT devenir les mêmes droits sur les assistants, sans action d'un ADMIN.
- **FR-021**: Le mot « agent » DOIT disparaître de l'application, de ses e-mails et de la phrase de présentation de la constitution.
- **FR-022**: La zone « À valider » DOIT être retirée : un assistant n'agit pas seul, il n'a donc rien à faire approuver.

### Key Entities

- **Assistant** : appartient à un espace. Nom, description, connecteur facultatif, six réponses, mission validée, et si celle-ci a été corrigée à la main.
- **Connecteur** : appartient à une organisation. Nom, fournisseur, modèle, clé protégée, état, date de la dernière vérification.
- **Envoi** : relie un assistant à un connecteur. Date et état par rapport à la version actuelle.
- **Résultat** : appartient à un assistant. Demande, réponse, fichiers, état, date, auteur, connecteur et modèle utilisés.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran crée un assistant en moins de 5 minutes.
- **SC-002**: Tout assistant téléchargé est accepté par Claude du premier coup, quels que soient son nom et ses réponses.
- **SC-003**: Le contexte et les six réponses figurent dans l'export dans 100 % des cas, sauf correction à la main.
- **SC-004**: Aucune clé n'est lisible à l'écran, dans les réponses du serveur ou dans les journaux après son enregistrement.
- **SC-005**: Aucun compte ne gagne ni ne perd un droit lors du passage d'« agent » à « assistant ».
- **SC-006**: Les parcours se font sur téléphone et uniquement au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- « Skill » désigne le format ouvert Agent Skills (https://agentskills.io/specification).
- État vérifié le 2026-12-26 dans la documentation des fournisseurs, à revérifier au moment du plan :
  - Un skill envoyé à Claude avec une clé d'API n'apparaît pas dans l'application Claude : il faut l'y importer à part. OpenAI indique aussi que les skills ne passent pas d'un de ses produits à l'autre.
  - Anthropic interdit aux applications tierces de proposer la connexion à un compte Claude ou d'en conserver les identifiants. La clé d'API est la voie prévue.
  - L'import dans Claude est ouvert à toutes les offres, gratuite comprise. La page d'aide de ChatGPT ne cite que les offres Business, Enterprise, Healthcare et Edu. Gemini accepte aussi l'import d'un fichier.
- Claude et ChatGPT sont les deux premières IA connectées. Les autres passent par le téléchargement.
- Les questions 3 et 6 se ressemblent : la troisième porte sur la qualité attendue et les critères de choix, la sixième sur la forme de ce qui est remis (document, tableau, message).
- Gérer les connecteurs est réservé au rôle ADMIN, sans nouveau droit à attribuer. Les utiliser demande le droit d'exporter des assistants.
- Aucun plafond de dépense n'est prévu dans Regissia : il se règle chez le fournisseur.
- Les travaux programmés ou répétés ne sont pas prévus.
- La landing page parle encore d'agents : elle sera reprise à part.
- Les longueurs maximales sont des propositions.
