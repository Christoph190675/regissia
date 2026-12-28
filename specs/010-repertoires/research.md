# Research: Répertoire d'un espace de travail

Documentation lue et essai réalisé le 2026-12-28.

## Accéder à un dossier local

- **Decision**: `showDirectoryPicker()` du navigateur, en lecture et écriture. L'accès obtenu est gardé dans IndexedDB.
- **Rationale**: rien à installer, et la personne choisit elle-même le dossier. L'accès gardé évite de le rechercher à chaque visite : `queryPermission` donne son état, `requestPermission` redemande l'accord après un clic.
- **Limites** : absent de Firefox et de Safari. Exige `https`, ou `localhost` en développement. Le navigateur refuse certains dossiers du système. L'emplacement complet n'est jamais connu, seulement le nom.
- **Alternatives considered**:
  - Un logiciel à installer sur chaque PC : accès permanent et dans tous les navigateurs, mais un second produit à écrire, à signer et à mettre à jour.
  - `<input webkitdirectory>` : lecture seule, et à refaire à chaque visite.
- Sources : https://caniuse.com/mdn-api_window_showdirectorypicker, https://developer.chrome.com/articles/file-system-access/

## Essai dans Chrome

Avec le dossier privé du navigateur, qui donne le même type d'accès :

- l'accès à un dossier se range dans IndexedDB et se relit, et désigne toujours le même dossier ;
- un élément absent, ou un dossier supprimé depuis, donne `NotFoundError` : c'est l'état « introuvable » ;
- `a/b` et `..` sont refusés, mais `a:b`, `a?b`, `CON` ou un nom fini par un point sont acceptés ici, sous Linux. Windows interdit ces noms : Regissia les nettoie donc lui-même.

Les tests Playwright remplacent la fenêtre de choix par ce dossier privé. Le reste du code est réel.

## Relier un sous-espace à son sous-dossier

- **Decision**: seul l'espace de premier niveau garde un accès. Pour un sous-espace, on garde seulement le nom de son sous-dossier, cherché dans le dossier de son parent. Sans nom gardé, on cherche celui de l'espace.
- **Rationale**: la hiérarchie est respectée par construction, et un seul accord couvre tout. Un collègue qui a la même organisation de dossiers n'a rien à relier.
- **Conséquence** : un sous-dossier renommé hors de Regissia devient introuvable, et l'écran propose d'en choisir un autre. Côté cloud, l'identifiant du dossier est gardé, donc le lien survit.

## Nommer et ranger

- **Decision**: `<dossier de l'espace>/<nom de l'assistant>/`, avec la réponse dans `Réponse du 2026-12-28.txt` et les fichiers produits à côté. Un nom déjà pris devient `nom (2).ext`.
- **Nettoyage** : `< > : " / \ | ? *` et les caractères de contrôle sont remplacés par un tiret. Points et espaces finaux retirés, noms réservés de Windows complétés, 100 caractères au maximum.
- **Ordre** : les noms libres sont cherchés avant d'écrire, puis chaque fichier est écrit. Un échec en cours nomme ce qui a été rangé.

## Google Drive

- **Constat** : avec l'accès simple (`drive.file`), choisir un dossier donne accès au dossier, pas aux fichiers qu'il contient. La liste revient vide, sans erreur.
- **Conséquence** : il faut l'accès complet (`drive`), dit restreint : vérification par Google, estimée à 6 semaines environ, et audit de sécurité par un organisme agréé, à renouveler tous les 12 mois, car les fichiers passent par le serveur. Le prix se négocie avec l'organisme. Google réserve cet accès à certains types d'applications, dont la productivité.
- **En attendant** : mode test, avec des comptes déclarés, un avertissement à l'écran et un accès de durée limitée.
- **Decision proposée**: remettre Google Drive à plus tard.
- **Alternatives considered**:
  - Accès simple, avec un dossier créé par Regissia : ni audit ni avertissement, mais les fichiers déposés par la personne dans Google Drive resteraient invisibles, sauf à les choisir un par un.
  - Google Drive pour ordinateur ou le dossier OneDrive de Windows : le dossier apparaît sur le PC et peut être associé comme un dossier local. Fonctionne sans développement, mais chacun doit l'installer.
- Sources : https://developers.google.com/workspace/drive/api/guides/api-specific-auth, https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification, https://support.google.com/cloud/answer/13463817, et pour le dossier vide https://www.eghuro.cz/posts/google-drive-file-picker-folder-empty-list/

## OneDrive

- **Decision**: Microsoft Graph, avec l'accès délégué `Files.ReadWrite` et `offline_access`, pour les comptes personnels et professionnels.
- **Rationale**: l'accord d'un administrateur n'est pas exigé par défaut, et aucun audit n'est demandé. L'accès limité au dossier choisi (`Files.ReadWrite.Selected`) n'est pas prévu pour cet usage, selon Microsoft.
- **Limites** : un éditeur non vérifié peut être bloqué par une organisation. La vérification demande un compte partenaire et une application inscrite avec un compte professionnel.
- **À vérifier au moment du code** : la durée de l'accès, le remplacement de sa clé à chaque renouvellement et la forme des erreurs.
- Sources : https://learn.microsoft.com/en-us/onedrive/developer/rest-api/concepts/permissions_reference, https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview

## Connexion à un compte cloud

- **Decision**: connexion OAuth par redirection, avec `state` et PKCE, gardés 10 minutes dans un cookie chiffré, `HttpOnly` et `SameSite=Lax`, lié au compte et à l'espace. Appels écrits avec `fetch`.
- **Rationale**: une dizaine d'appels par service ne justifie pas une bibliothèque. Le mot de passe n'est saisi que chez Google ou Microsoft.
- **Accès gardé** : chiffré avec `secret-box`, avec une clé dérivée de `CONNECTOR_SECRET` propre à cet usage. Aucun nouveau secret à créer.
- **Choix du dossier** : un écran de Regissia liste les dossiers, pour un parcours identique d'un service à l'autre et sans script extérieur.

## Rester dans le dossier choisi

- **Decision**: chaque route cloud reçoit l'identifiant d'un élément et remonte ses parents jusqu'au dossier de l'espace. Sinon, `not_found`.
- **Exception** : le choix initial du dossier parcourt tout le compte. Seule la personne qui vient de le relier peut le faire, pendant 10 minutes.

## Créer plusieurs sous-espaces

- **Decision**: une route qui crée toute l'arborescence cochée en une seule transaction, avec les contrôles existants.
- **Contexte** : réponses vides, donc héritées du parent. Un parent sans contexte complet est refusé avec `missing_answer`, et l'écran propose de le compléter.
- **Apparence** : icône et couleur du parent, sans description.
