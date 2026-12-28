# Feature Specification: Compétences

**Feature Branch**: `feat/#12-competences`

**Created**: 2026-12-28

**Status**: À valider

**Input**: User description: "Nouvelle fonctionnalité : les compétences (skills). Pour définir une compétence, l'utilisateur doit remplir les données suivantes : un nom ; une description, qui définit quand utiliser cette compétence ; des instructions, qui définissent comment l'utiliser : activité, destinataires, vérifications, limites. Le résultat final est un fichier (ou un ensemble de fichiers) qui définit un skill utilisable par n'importe quelle IA." Puis : "Un assistant devient une entité qui peut avoir plusieurs skills."

Une compétence est un savoir-faire écrit une fois : quand s'en servir, et comment. Regissia en fait un
skill, un dossier dans un format ouvert que plusieurs IA savent lire.

Jusqu'ici, un assistant était lui-même un skill, défini par six questions
([007-assistants](../007-assistants/spec.md)). Il devient une entité qui réunit plusieurs compétences,
avec le contexte de son espace et son connecteur. C'est toujours lui que l'on envoie à une IA et que
l'on lance.

| | Avant | Après |
|---|---|---|
| **Compétence** | n'existe pas | nom, description, activité, destinataires, vérifications, limites |
| **Assistant** | nom, description, contexte, connecteur, mission en six questions | nom, description, contexte, connecteur, compétences |
| **Fichier d'un assistant** | un skill, avec sa mission | un skill, avec toutes ses compétences |

**Hors périmètre** : l'import d'un skill existant, les documents joints à une compétence (modèles,
exemples), les programmes dans une compétence, l'écriture d'une compétence par une IA, et une
bibliothèque commune à plusieurs organisations.

## Clarifications

### Session 2026-12-28

- Q: Une compétence est-elle un élément à part, ou remplace-t-elle les assistants ? → A: Un assistant devient une entité qui peut avoir plusieurs compétences.
- Q: Une compétence peut-elle servir à plusieurs assistants ? → A: Oui, à condition que la compétence et l'assistant appartiennent à la même organisation.
- Q: Que deviennent les six questions de la mission ? → **À confirmer par Christoph.** Cette spécification est écrite avec l'option proposée : les compétences les remplacent, et la mission des assistants existants devient leur première compétence.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Créer une compétence (Priority: P1)

Sur la page « Compétences », une personne décrit un savoir-faire : son nom, quand l'utiliser, puis
comment, en quatre rubriques. Elle relit le résultat et l'enregistre.

**Why this priority**: c'est la demande principale. Tout le reste s'appuie dessus.

**Independent Test**: créer une compétence, recharger la page, la rouvrir et retrouver les six textes.

**Acceptance Scenarios**:

1. **Given** le droit de créer, **When** la personne choisit « Créer une compétence », **Then** elle remplit un nom, une description (« Quand l'utiliser ? »), puis l'activité, les destinataires, les vérifications et les limites. Chaque champ a une aide et des exemples.
2. **Given** tous les champs remplis, **When** elle continue, **Then** elle relit la compétence telle que l'IA la recevra, et peut revenir la corriger.
3. **Given** la relecture faite, **When** elle enregistre, **Then** la compétence s'ouvre et apparaît dans la liste.
4. **Given** un champ vide ou un nom déjà pris, **When** elle veut continuer, **Then** un message indique lequel et sa saisie est conservée.
5. **Given** une création en cours, **When** elle annule, **Then** rien n'est enregistré.

---

### User Story 2 - Obtenir un skill utilisable dans son IA (Priority: P1)

La personne télécharge une compétence et l'importe dans son IA. Si son IA ne sait pas importer de
skill, elle copie le texte et le colle dans sa conversation.

**Why this priority**: c'est le résultat final demandé.

**Independent Test**: télécharger une compétence, vérifier que le fichier respecte le format ouvert des
skills, l'importer dans Claude, puis copier son texte et vérifier qu'il contient les mêmes consignes.

**Acceptance Scenarios**:

1. **Given** le droit d'exporter, **When** la personne télécharge une compétence, **Then** elle reçoit un fichier au format ouvert des skills, avec le nom, la description et les quatre rubriques.
2. **Given** le fichier téléchargé, **When** l'écran s'affiche, **Then** il explique comment l'ajouter à Claude, à ChatGPT et à Gemini, comme pour un assistant.
3. **Given** une IA qui n'importe pas de skill, **When** la personne choisit « Copier le texte », **Then** elle obtient les mêmes consignes, prêtes à coller, et l'écran confirme la copie.
4. **Given** un nom avec des accents, des espaces ou un mot réservé par une IA, **When** elle télécharge, **Then** le fichier porte un nom accepté et le nom d'origine reste affiché dans Regissia.

---

### User Story 3 - Donner des compétences à un assistant (Priority: P1)

En créant ou en modifiant un assistant, la personne choisit ses compétences dans la liste, ou en crée
une sur place. L'assistant sait alors faire tout ce qu'elles décrivent.

**Why this priority**: « un assistant devient une entité qui peut avoir plusieurs skills ».

**Independent Test**: créer un assistant avec deux compétences, dont une créée sur place, télécharger
son fichier et y retrouver le contexte de l'espace et les deux compétences.

**Acceptance Scenarios**:

1. **Given** le droit de créer, **When** la personne crée un assistant, **Then** elle lui donne un nom, une description, un connecteur facultatif et des compétences, et lit le contexte hérité de l'espace. Les six questions n'apparaissent plus.
2. **Given** le choix des compétences, **When** il s'affiche, **Then** elle peut en chercher une par son nom, en cocher plusieurs et lire chacune avant de la choisir.
3. **Given** aucune compétence qui convient, **When** elle en crée une sur place, **Then** celle-ci rejoint la liste commune, est cochée, et la saisie de l'assistant est conservée.
4. **Given** un assistant, **When** elle l'ouvre, **Then** elle voit son contexte et ses compétences, et peut en ajouter ou en retirer. Retirer une compétence ne la supprime pas de la liste commune.
5. **Given** un assistant sans compétence, **When** elle veut le télécharger, l'envoyer ou le lancer, **Then** l'écran lui demande d'abord d'en choisir une.
6. **Given** une compétence d'une autre organisation, **When** quelqu'un tente de la donner à un assistant, **Then** elle n'est jamais proposée et la tentative est refusée.

---

### User Story 4 - Garder ses assistants existants (Priority: P1)

Après la mise à jour, chaque assistant déjà créé fonctionne encore. Sa mission est devenue sa première
compétence, sans qu'un mot soit perdu.

**Why this priority**: une mise à jour ne doit pas détruire le travail déjà fait.

**Independent Test**: partir d'une base qui contient un assistant dont la mission a été corrigée à la
main et qui a des résultats, mettre à jour, puis vérifier sa compétence, ses résultats et son lancement.

**Acceptance Scenarios**:

1. **Given** un assistant existant, **When** l'application est mise à jour, **Then** il a une compétence à son nom. Sa description reprend la réponse à « Quand faut-il l'utiliser ? » et son activité reprend toute la mission, corrections à la main comprises.
2. **Given** une compétence issue d'une mission, **When** la personne l'ouvre, **Then** les destinataires, les vérifications et les limites sont indiqués « À compléter ». Elle peut déjà servir, et les trois rubriques sont demandées à la première modification.
3. **Given** un assistant déjà envoyé à une IA, **When** elle l'ouvre après la mise à jour, **Then** il est signalé « À renvoyer » et ses résultats passés sont intacts.
4. **Given** deux assistants du même nom dans deux espaces, **When** l'application est mise à jour, **Then** leurs compétences sont distinguées par un numéro.

---

### User Story 5 - Faire évoluer une compétence (Priority: P1)

La personne corrige une compétence. Tous les assistants qui l'ont en profitent.

**Why this priority**: une compétence s'améliore à l'usage, et la corriger une seule fois est l'intérêt
d'une liste commune.

**Independent Test**: donner une compétence à deux assistants déjà envoyés, la modifier, constater que
les deux sont à renvoyer, puis la supprimer.

**Acceptance Scenarios**:

1. **Given** le droit de consulter, **When** la personne ouvre « Compétences », **Then** elle voit le nom, la description et le nombre d'assistants de chaque compétence, et peut chercher par nom.
2. **Given** une compétence utilisée, **When** elle veut la modifier, **Then** l'écran nomme les assistants concernés avant l'enregistrement.
3. **Given** une compétence modifiée, **When** elle ouvre un assistant déjà envoyé qui l'utilise, **Then** il est signalé « À renvoyer ».
4. **Given** le droit de supprimer, **When** elle supprime une compétence, **Then** la confirmation nomme les assistants qui la perdent et rappelle que les copies déjà exportées restent dans l'IA.
5. **Given** une personne sans un de ces droits, **When** elle utilise l'application, **Then** l'action correspondante est cachée et refusée.

---

### User Story 6 - Télécharger, envoyer et lancer un assistant à plusieurs compétences (Priority: P1)

Un assistant s'exporte toujours en un seul fichier, s'envoie en un clic et se lance avec une demande.
L'IA choisit parmi ses compétences celles qui conviennent à la demande.

**Why this priority**: sans cela, l'assistant perdrait ce qu'il sait faire aujourd'hui.

**Independent Test**: avec une IA simulée, envoyer et lancer un assistant à deux compétences et vérifier
que l'IA a reçu le contexte et les deux compétences.

**Acceptance Scenarios**:

1. **Given** un assistant à plusieurs compétences, **When** la personne le télécharge, **Then** elle reçoit un seul fichier à importer, qui réunit sa description, le contexte de l'espace et chaque compétence avec le moment où l'utiliser.
2. **Given** un connecteur, **When** elle l'envoie, **Then** toutes ses compétences partent avec lui, et un renvoi remplace la version précédente.
3. **Given** un assistant à jour, **When** elle lui confie une demande, **Then** le lancement, les fichiers joints et les résultats fonctionnent comme aujourd'hui, avec Claude, ChatGPT, Gemini et les composants installés.
4. **Given** une compétence ajoutée, retirée ou modifiée depuis l'envoi, **When** elle ouvre l'assistant, **Then** il est signalé « À renvoyer ».

### Edge Cases

- L'organisation n'a encore aucune compétence : la page le dit et propose d'en créer une.
- L'espace d'un assistant est supprimé : l'assistant l'est aussi, ses compétences restent dans la liste.
- Une compétence est supprimée alors qu'une personne la choisit pour un assistant : l'enregistrement est refusé avec un message, et le reste de la saisie est conservé.
- Deux compétences d'un assistant se contredisent : Regissia ne le détecte pas. L'aide conseille des descriptions bien distinctes.
- Deux noms différents donnent le même nom de fichier (« Relance » et « relancé ») : les deux compétences restent distinctes dans le fichier de l'assistant.
- Un texte contient des caractères particuliers du format des skills : ils ne cassent pas le fichier.
- La limite de compétences d'un assistant est atteinte : l'écran l'annonce avant d'en ajouter une autre.
- Le SUPER_ADMIN change d'organisation pendant une saisie : le formulaire se ferme sans rien enregistrer.

## Requirements *(mandatory)*

### Functional Requirements

**Définir une compétence**

- **FR-001**: Une compétence DOIT avoir six données, toutes obligatoires à la création :
  1. **Nom** : unique dans l'organisation, 60 caractères au maximum.
  2. **Description** : « Quand utiliser cette compétence ? », 1 000 caractères au maximum, car les IA limitent ce texte.
  3. **Activité** : « Que faut-il faire, étape par étape ? », 20 000 caractères au maximum.
  4. **Destinataires** : « À qui s'adresse le résultat ? », 2 000 caractères au maximum.
  5. **Vérifications** : « Que faut-il contrôler avant de rendre le résultat ? », 2 000 caractères au maximum.
  6. **Limites** : « Que ne faut-il jamais faire ? », 2 000 caractères au maximum.
- **FR-002**: Les textes DOIVENT être repris tels quels, sans réécriture par une IA. Rien n'est enregistré avant la validation finale.
- **FR-003**: Une compétence DOIT appartenir à une organisation et pouvoir servir à plusieurs assistants de cette organisation, quel que soit leur espace. Le rattachement à un assistant d'une autre organisation DOIT être refusé, y compris pour un SUPER_ADMIN.

**Exporter une compétence**

- **FR-004**: Une compétence DOIT pouvoir être téléchargée au format ouvert des skills, sans élément propre à une seule IA, et son texte copié pour les IA qui n'importent pas de skill.
- **FR-005**: L'export d'une compétence NE DOIT contenir ni contexte d'espace, ni nom d'assistant, ni donnée de l'organisation autre que les six textes.

**Assistants**

- **FR-006**: Un assistant DOIT avoir un nom, une description, le contexte de son espace, un connecteur facultatif et de 0 à 20 compétences. Les six questions et la mission disparaissent.
- **FR-007**: Le fichier d'un assistant DOIT être un seul skill, qui réunit son contexte et toutes ses compétences. La description lue par les IA DOIT dire quand l'utiliser, dans la limite qu'elles acceptent.
- **FR-008**: Un assistant sans compétence peut être enregistré, mais NE DOIT PAS pouvoir être téléchargé, envoyé ni lancé.
- **FR-009**: Tout changement du nom, de la description, du contexte ou des compétences d'un assistant envoyé DOIT le signaler « À renvoyer ».

**Existant**

- **FR-010**: La mise à jour DOIT transformer la mission de chaque assistant en une compétence qui lui est rattachée, sans perte de texte, sans action de la personne et sans toucher aux résultats.
- **FR-011**: Une compétence issue d'une mission DOIT pouvoir servir avant d'être complétée. Une rubrique vide n'apparaît pas dans son export.

**Droits**

- **FR-012**: Consulter, créer, modifier, supprimer et exporter une compétence DOIT demander le droit du même nom sur les assistants. Aucun nouveau droit n'est à distribuer.
- **FR-013**: Une compétence NE DOIT être visible et utilisable que dans son organisation. Elle est effacée avec celle-ci.

### Key Entities

- **Compétence** : appartient à une organisation. Nom, description, activité, destinataires, vérifications, limites.
- **Assistant** : appartient à un espace. Nom, description, connecteur facultatif, et ses compétences.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran crée une compétence en moins de 5 minutes.
- **SC-002**: Toute compétence et tout assistant téléchargés respectent le format ouvert des skills, quels que soient les noms et les textes saisis.
- **SC-003**: Les textes saisis figurent en entier dans l'export dans 100 % des cas.
- **SC-004**: Après la mise à jour, 100 % des assistants existants ont leur mission complète dans une compétence, et leurs résultats passés.
- **SC-005**: Ajouter une compétence existante à un assistant prend moins de 30 secondes.
- **SC-006**: Les parcours se font sur téléphone et uniquement au clavier, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- « N'importe quelle IA » : le format ouvert Agent Skills (https://agentskills.io/specification) pour celles qui importent des skills, le texte à coller pour les autres. Une IA reste libre de suivre plus ou moins bien les consignes.
- Limites du format vérifiées le 2026-12-28 : 64 caractères pour le nom technique, 1 024 pour la description. Les conditions d'import de chaque IA seront revérifiées au moment du plan.
- Le format conseille des consignes courtes, environ 5 000 tokens. L'aide le recommande, sans bloquer. La longue limite de l'activité sert à reprendre les missions existantes.
- Le contexte de l'espace reste lié à l'assistant : une compétence commune ne doit pas dépendre d'un espace.
- Le choix parmi les compétences pendant un travail revient à l'IA. La personne peut nommer la compétence voulue dans sa demande.
- Cette fonctionnalité remplace les règles FR-003 à FR-005 et la partie « mission » de FR-001 et FR-007 de la fonctionnalité 007.
- La landing page n'est pas modifiée ici.
- Les longueurs et le maximum de 20 compétences sont des propositions.
