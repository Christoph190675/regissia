# Quickstart: essayer la fonctionnalité

## Préparer

1. `npm install`, puis `npm run dev`, et ouvrir http://localhost:5173 dans Chrome ou Edge.
2. Créer sur le PC un dossier d'essai avec trois sous-dossiers et un fichier.

Aucun réglage n'est nécessaire pour le dossier local.

## Essayer le dossier local

1. **Associer** : ouvrir un espace de premier niveau, choisir le dossier d'essai et donner l'accord. Son nom s'affiche.
2. **Reprendre** : cocher deux sous-dossiers sur trois. Deux sous-espaces apparaissent.
3. **Créer** : ajouter un sous-espace dans Regissia. Son sous-dossier apparaît dans l'explorateur Windows.
4. **Revenir** : fermer Chrome, le rouvrir. Le dossier est toujours associé, au besoin après un clic.
5. **Renommer** : renommer un sous-espace. Son sous-dossier garde son nom.
6. **Dissocier** : le dossier et ses fichiers sont toujours là.
7. **Firefox** : un message explique la limite, et les espaces fonctionnent comme avant.

## Essayer OneDrive

1. Inscrire l'application chez Microsoft. Les étapes exactes seront ajoutées au README avec le code.
2. Reporter `ONEDRIVE_CLIENT_ID` et `ONEDRIVE_CLIENT_SECRET` dans `.env`. Sans eux, OneDrive n'est pas proposé.
3. Associer un dossier OneDrive, puis refaire les points 2, 3, 5 et 6.
4. Avec le compte d'un collègue, dans Firefox : le même dossier est disponible sans rien relier.

## Essayer Google Drive

1. Inscrire l'application chez Google. Les étapes exactes seront ajoutées au README avec le code.
2. Reporter `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_API_KEY` et `GOOGLE_APP_ID` dans `.env`.
3. Associer un dossier qui contient déjà des sous-dossiers : l'écran explique qu'ils ne sont pas visibles.
4. Choisir « Ajouter depuis Google Drive » et désigner un sous-dossier. Il peut devenir un sous-espace.
5. Créer un sous-espace : son sous-dossier apparaît dans Google Drive.

Contrôles automatiques, sans vraie IA ni vrai service cloud : `npm run typecheck`, `npm test`, `npm run e2e`.
Détails : [data-model.md](./data-model.md) et [contracts/api.md](./contracts/api.md).
