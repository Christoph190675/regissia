# Quickstart: essayer la fonctionnalité

## Préparer

1. `npm install`, puis `npm run dev`, et ouvrir http://localhost:5173 dans Chrome ou Edge.
2. Associer à un espace un dossier d'essai qui contient deux fichiers et un sous-dossier avec un fichier.
3. Dans cet espace, créer un assistant avec un connecteur, puis l'envoyer à son IA. Il faut une vraie clé d'API, et chaque lancement est facturé par le fournisseur.

Aucun réglage n'est à ajouter dans `.env`.

## Essayer

1. **Choisir** : ouvrir le dossier depuis l'assistant, cocher un fichier, puis un autre dans le sous-dossier. Les deux restent dans la liste.
2. **Lancer** : le résultat montre ces deux fichiers dans « Fichiers joints », et aucun autre.
3. **Fichier disparu** : cocher un fichier, le renommer dans l'explorateur Windows, puis lancer. Un message le nomme et rien ne part.
4. **Ranger** : choisir « Ranger dans le dossier ». Un sous-dossier au nom de l'assistant apparaît, avec la réponse et les fichiers.
5. **Ranger encore** : les nouveaux fichiers portent un numéro, les premiers sont intacts.
6. **Revenir** : fermer Chrome et le rouvrir. L'accord se redonne depuis l'assistant, sans perdre la demande.
7. **Firefox** : on joint ses fichiers et on télécharge les résultats, comme avant.

Contrôles automatiques, sans vraie IA : `npm run typecheck`, `npm test`, `npm run e2e`.
