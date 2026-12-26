# Quickstart: essayer la fonctionnalité

## Préparer

1. Ajouter `CONNECTOR_SECRET` dans `.env`, avec la valeur que donne :
   `node -p "crypto.randomBytes(32).toString('base64url')"`. Sans ce réglage, l'application ne démarre pas.
2. `npm install`, puis `npm run dev`, et ouvrir http://localhost:5173.
3. Pour les étapes 5 à 7 : une clé d'API de Claude (https://platform.claude.com) ou d'OpenAI (https://platform.openai.com), avec un peu de crédit. **Les lancements sont facturés par le fournisseur.**

## Essayer

1. **Droits** : sur « Comptes », « Agents » est devenu « Assistants » et les cases cochées n'ont pas changé.
2. **Créer** : dans un espace, « Créer un assistant », un nom, une description, les six questions, puis corriger une phrase de la mission. Sa carte apparaît dans l'espace.
3. **Contexte** : modifier le contexte de l'espace et rouvrir l'assistant. Il a suivi.
4. **Télécharger** : importer le fichier dans Claude et vérifier qu'il est accepté.
5. **Connecteur** : sur « Connecteurs », choisir l'IA, coller la clé, choisir un modèle dans la liste, enregistrer. Recharger : seuls les quatre derniers caractères de la clé sont visibles.
6. **Envoyer** : choisir ce connecteur dans l'assistant et l'envoyer. Changer la mission : l'assistant est « À renvoyer ».
7. **Lancer** : le renvoyer, écrire une demande avec un fichier joint et lancer. Quitter la page, y revenir, lire la réponse et télécharger le résultat.
8. **Autre compte** : sans le rôle ADMIN, la page « Connecteurs » n'existe pas.

Contrôles automatiques, sans vraie IA : `npm run typecheck`, `npm test`, `npm run e2e`.
Détails : [data-model.md](./data-model.md) et [contracts/api.md](./contracts/api.md).
