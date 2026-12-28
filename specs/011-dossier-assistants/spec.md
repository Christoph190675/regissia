# Feature Specification: Usage du dossier par les assistants

**Feature Branch**: `feat/#11-dossier-assistants`

**Created**: 2026-12-28

**Status**: Validée le 2026-12-28

**Input**: User description: "Prépare la nouvelle feature : usage du dossier par les assistants."

Un espace peut être associé à un dossier de l'ordinateur ([010-repertoires](../010-repertoires/spec.md)),
mais les assistants ne s'en servent pas encore. À chaque lancement, la personne recherche ses fichiers
pour les joindre, puis télécharge les résultats et les range elle-même. Avec cette fonctionnalité, elle
prend les fichiers directement dans le dossier de l'espace et y range les résultats en un clic.

L'IA n'a jamais accès au dossier. Elle ne reçoit que les fichiers choisis pour un lancement, et c'est
le navigateur qui enregistre les résultats sur l'ordinateur.

**Hors périmètre** : le dossier cloud, dont le code n'est pas commencé. Les règles décrites ici s'y
appliqueront, et ce qui lui est propre sera précisé à ce moment-là.

## Clarifications

### Session 2026-12-28

- Christoph a retiré cet usage de la fonctionnalité 010 pour en faire une fonctionnalité à part. Cette spécification reprend ce qui y était décrit, et le complète.
- Q: Qui choisit les fichiers transmis à l'IA ? → A: La personne les coche à chaque lancement.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Confier des fichiers du dossier à un assistant (Priority: P1)

Au moment de lancer un assistant, la personne parcourt le dossier de l'espace et coche les fichiers
dont il a besoin.

**Why this priority**: c'est ce qui évite de rechercher ses fichiers à chaque lancement.

**Independent Test**: lancer un assistant avec deux fichiers du dossier, dont un dans un sous-dossier,
et vérifier que l'IA a reçu ces deux-là et aucun autre.

**Acceptance Scenarios**:

1. **Given** un espace qui a un dossier, **When** la personne prépare une demande, **Then** elle peut ouvrir ce dossier et ses sous-dossiers, et y cocher des fichiers. Aucun n'est coché d'avance.
2. **Given** des fichiers cochés, **When** elle change de sous-dossier, **Then** ils restent choisis. Leur liste est toujours visible, avec leur emplacement, et chacun peut être retiré.
3. **Given** des fichiers cochés, **When** elle lance l'assistant, **Then** eux seuls sont transmis, dans leur version du moment.
4. **Given** un fichier situé ailleurs, **When** elle prépare sa demande, **Then** elle peut le joindre comme aujourd'hui, en plus de ceux du dossier.
5. **Given** des fichiers trop nombreux ou trop lourds, **When** elle lance l'assistant, **Then** un message indique la limite et rien n'est transmis.
6. **Given** un fichier coché puis supprimé, déplacé ou devenu illisible, **When** elle lance l'assistant, **Then** un message nomme ce fichier et rien n'est transmis.
7. **Given** un lancement refusé ou en échec avant le départ, **When** le message s'affiche, **Then** la demande et les fichiers choisis sont conservés.
8. **Given** le choix des fichiers, **When** il s'affiche, **Then** l'écran dit que les fichiers choisis sont envoyés à l'IA, conservés avec le résultat et visibles des membres qui peuvent consulter l'assistant.

---

### User Story 2 - Ranger un résultat dans le dossier (Priority: P1)

Quand un travail est terminé, la personne range la réponse et les fichiers produits dans le dossier
de l'espace en un clic.

**Why this priority**: les résultats rejoignent les documents de travail, sans téléchargements à trier.

**Independent Test**: ranger deux fois le même résultat, puis vérifier dans le dossier que la réponse
et les fichiers y sont en deux exemplaires, et que rien n'a été remplacé.

**Acceptance Scenarios**:

1. **Given** un travail terminé et un dossier associé, **When** la personne choisit « Ranger dans le dossier », **Then** la réponse et les fichiers produits sont enregistrés dans un sous-dossier au nom de l'assistant, créé s'il n'existe pas.
2. **Given** un fichier du même nom déjà présent, **When** elle range le résultat, **Then** le nouveau reçoit un numéro et l'ancien est intact.
3. **Given** un rangement réussi, **When** il se termine, **Then** l'écran indique où se trouvent les fichiers et sous quels noms.
4. **Given** un résultat dont un élément ne peut pas être récupéré, **When** elle le range, **Then** rien n'est enregistré et un message l'explique.
5. **Given** un disque plein ou un fichier refusé pendant l'enregistrement, **When** le rangement s'arrête, **Then** un message dit ce qui a été rangé et ce qui ne l'a pas été. Le résultat reste disponible dans Regissia.
6. **Given** un résultat obtenu par un collègue, **When** la personne peut consulter l'assistant, **Then** elle peut le ranger dans son propre dossier.
7. **Given** un travail en cours, en échec ou sans réponse ni fichier, **When** elle l'ouvre, **Then** le rangement n'est pas proposé.

---

### User Story 3 - Continuer à travailler sans dossier (Priority: P1)

Une personne qui n'a pas de dossier utilisable lance ses assistants comme aujourd'hui, et sait quoi
faire si elle en veut un.

**Why this priority**: Firefox, Safari et l'iPhone ne permettent pas d'associer un dossier. Leurs
utilisateurs ne doivent rien perdre.

**Independent Test**: dans Firefox, puis dans Chrome sans dossier associé, lancer un assistant avec un
fichier joint et télécharger le résultat.

**Acceptance Scenarios**:

1. **Given** un navigateur qui ne permet pas d'associer un dossier, **When** la personne ouvre un assistant, **Then** elle joint ses fichiers et télécharge les résultats, sans bouton inutilisable.
2. **Given** un espace sans dossier, **When** elle prépare une demande, **Then** une phrase lui propose d'en associer un, avec un lien vers l'espace.
3. **Given** un accord du navigateur à redonner, **When** elle veut choisir un fichier ou ranger un résultat, **Then** un clic suffit pour le redonner, sans quitter l'assistant ni perdre sa demande.
4. **Given** un dossier introuvable ou un sous-espace pas encore relié, **When** elle ouvre l'assistant, **Then** l'écran le dit, avec un lien vers l'espace pour y remédier.
5. **Given** le refus de l'accord, **When** elle revient à l'assistant, **Then** elle peut toujours joindre un fichier et télécharger un résultat.

### Edge Cases

- Le dossier est vide : l'écran le dit et permet de joindre d'autres fichiers.
- Le dossier contient des milliers de fichiers : la liste s'ouvre dossier par dossier.
- Deux fichiers du même nom sont cochés dans deux sous-dossiers : les deux sont transmis, le second avec un numéro (« devis (2).pdf ») pour que l'IA ne les confonde pas. L'écran les distingue par leur emplacement.
- Le nom de l'assistant ou d'un fichier produit contient des caractères interdits dans un nom de fichier : ils sont remplacés.
- L'assistant est renommé : les résultats suivants vont dans un sous-dossier au nouveau nom. L'ancien n'est pas touché.
- Un sous-espace porte le même nom que l'assistant : les résultats vont dans ce sous-dossier, sans rien y remplacer.
- Un fichier existe seulement dans le cloud d'un logiciel comme OneDrive et ne peut pas être récupéré : il est traité comme un fichier illisible.
- La mission indique un autre endroit où ranger les résultats : elle ne change pas le rangement de Regissia, et l'écran indique toujours l'emplacement réel.
- La page est fermée pendant le travail : le résultat attend dans Regissia et se range plus tard.
- Des résultats ont été obtenus avant cette fonctionnalité : ils peuvent aussi être rangés.
- Le SUPER_ADMIN change d'organisation : les fichiers choisis sont oubliés.

## Requirements *(mandatory)*

### Functional Requirements

**Prendre des fichiers**

- **FR-001**: Une personne qui peut lancer un assistant DOIT pouvoir parcourir le dossier de l'espace de cet assistant, sous-dossiers compris, et y choisir des fichiers. Elle NE DOIT PAS pouvoir remonter au-dessus de ce dossier.
- **FR-002**: Les limites actuelles DOIVENT s'appliquer au total des fichiers choisis dans le dossier et joints autrement : 5 fichiers, 10 Mo chacun.
- **FR-003**: Aucun fichier NE DOIT être lu ni transmis avant le lancement, ni sans avoir été choisi pour celui-ci. Ouvrir le dossier n'envoie rien, pas même les noms des fichiers.
- **FR-004**: Si un seul fichier choisi manque ou dépasse la limite, rien NE DOIT être transmis.

**Ranger les résultats**

- **FR-005**: Une personne qui peut consulter un assistant DOIT pouvoir ranger la réponse et les fichiers produits d'un travail terminé dans le dossier de l'espace, dans un sous-dossier au nom de l'assistant. La réponse est enregistrée dans un fichier texte daté.
- **FR-006**: Le rangement NE DOIT avoir lieu qu'à la demande de la personne.
- **FR-007**: Regissia NE DOIT JAMAIS supprimer, déplacer ni remplacer un fichier du dossier.
- **FR-008**: Ranger un résultat NE DOIT PAS le retirer de Regissia. Le téléchargement reste proposé.

**Confidentialité et droits**

- **FR-009**: Les autres fichiers du dossier, son nom et son emplacement NE DOIVENT PAS être envoyés à Regissia ni à l'IA. Un fichier choisi est transmis sous son seul nom, numéroté si deux fichiers ont le même, sans son emplacement.
- **FR-010**: Les fichiers transmis sont conservés avec le résultat, comme aujourd'hui, et effacés avec lui. L'écran DOIT dire avant le lancement qui pourra les consulter.
- **FR-011**: Les textes actuels de l'espace, qui disent que Regissia ne lit et n'envoie aucun fichier, DOIVENT être corrigés pour rester exacts.
- **FR-012**: Aucun nouveau droit n'est créé : choisir des fichiers demande le droit d'exporter des assistants, comme le lancement ; ranger un résultat demande celui de les consulter. Le dossier n'est proposé qu'à une personne qui peut consulter l'espace.
- **FR-013**: L'absence de dossier NE DOIT bloquer ni un lancement, ni la consultation ou le téléchargement d'un résultat.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Une personne qui découvre l'écran choisit deux fichiers de son dossier et lance l'assistant en moins d'une minute, hors rédaction de la demande.
- **SC-002**: Ranger un résultat complet demande un seul clic, plus l'accord du navigateur s'il le redemande.
- **SC-003**: Seuls les fichiers choisis sont transmis, dans 100 % des lancements.
- **SC-004**: Aucun fichier existant n'est modifié ni perdu, dans 100 % des rangements.
- **SC-005**: Tout ce qui est possible aujourd'hui sans dossier le reste, dans tous les navigateurs pris en charge.
- **SC-006**: Les parcours se font au clavier et sur téléphone, sans erreur d'accessibilité détectée par les contrôles automatiques.

## Assumptions

- Cette fonctionnalité remplace, pour les seuls fichiers choisis, la règle FR-014 de la fonctionnalité 010 (« aucun fichier du dossier n'est lu ni transmis »).
- Le rangement automatique n'est pas prévu : un travail peut finir alors que la page est fermée, et Regissia n'a alors aucun accès au dossier de l'ordinateur.
- Les fichiers choisis ne sont pas retenus d'un lancement à l'autre.
- L'IA ne modifie pas un fichier du dossier : elle en produit un nouveau, rangé à côté.
- Une première version de ces écrans, retirée de la fonctionnalité 010, pourra être reprise. Ce sera décidé dans le plan.
