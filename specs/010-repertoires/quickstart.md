# Quickstart: essayer la fonctionnalité

## Préparer

1. `npm install`, puis `npm run dev`, et ouvrir http://localhost:5173 dans Chrome ou Edge.
2. Créer sur le PC un dossier d'essai avec trois sous-dossiers et quelques fichiers.

Aucun réglage n'est nécessaire pour le dossier local.

## Essayer le dossier local

1. **Associer** : ouvrir un espace de premier niveau, choisir le dossier d'essai et donner l'accord. Son nom s'affiche.
2. **Reprendre** : cocher deux sous-dossiers sur trois. Deux sous-espaces apparaissent.
3. **Créer** : ajouter un sous-espace dans Regissia. Son sous-dossier apparaît dans l'explorateur Windows.
4. **Revenir** : fermer Chrome, le rouvrir. Le dossier est toujours associé, au besoin après un clic.
5. **Lancer** : dans un assistant, cocher un fichier du dossier et lancer. **Le lancement est facturé par l'IA.**
6. **Ranger** : ranger le résultat deux fois. Le second reçoit un numéro, le premier est intact.
7. **Dissocier** : le dossier et ses fichiers sont toujours là.
8. **Firefox** : un message explique la limite, et l'on peut joindre et télécharger comme avant.

## Essayer OneDrive

1. Inscrire l'application chez Microsoft. Les étapes exactes seront ajoutées au README avec le code.
2. Reporter `ONEDRIVE_CLIENT_ID` et `ONEDRIVE_CLIENT_SECRET` dans `.env`. Sans eux, OneDrive n'est pas proposé.
3. Associer un dossier OneDrive, puis refaire les points 2, 3, 5 et 6.
4. Avec le compte d'un collègue, dans Firefox : le même dossier est disponible sans rien relier.

Contrôles automatiques, sans vraie IA ni vrai service cloud : `npm run typecheck`, `npm test`, `npm run e2e`.
Détails : [data-model.md](./data-model.md) et [contracts/api.md](./contracts/api.md).
