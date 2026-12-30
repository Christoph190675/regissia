# Quickstart: Outils des assistants

## Avant l'essai

`npm install`, puis `npm run dev`. Une vraie clé d'API est nécessaire pour lancer un assistant. Notion ne
demande aucun réglage.

## Inscrire Regissia chez Google, pour Gmail, Drive, Sheets et Agenda

Les noms des menus peuvent changer. Guide de Google :
https://developers.google.com/workspace/guides/configure-mcp-servers

1. Créer un projet sur https://console.cloud.google.com.
2. Y activer les services Gmail, Drive, Sheets et Calendar, ainsi que leurs services MCP.
3. Dans Google Auth Platform, garder le mode test et s'ajouter comme personne de test.
4. Créer un client « Web application », avec l'option « Use this client for an AI-powered agent » et l'adresse de retour `http://localhost:5173/outils/retour`.
5. Copier l'identifiant et le secret dans `.env`, aux lignes `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`, puis redémarrer. Ne les envoyer à personne, ni sur GitHub.

En mode test, il faut relier son compte de nouveau tous les 7 jours.

## Essai sur le PC

1. **Activer** : « Outils », activer Notion.
2. **Relier** : page « Mon compte », relier Notion et choisir une page d'essai sans donnée importante.
3. **Donner** : ajouter Notion à un assistant, sur « Consulter seulement », et le renvoyer à son IA.
4. **Consulter** : demander une information qui se trouve dans la page. Lire la réponse, puis la liste des actions.
5. **Modifier** : passer à « Consulter et modifier avec mon accord », renvoyer, demander d'ajouter une ligne. Refuser une première fois, accepter la seconde, et vérifier dans Notion.
6. **Changer d'IA** : choisir un connecteur vers une autre IA et recommencer.
7. **Exporter** : télécharger l'assistant. Notion y est cité, sans accès.
8. **Retirer** : retirer le compte relié. Le lancement propose de le relier ou de s'en passer.

Google : retirer un compte n'annule l'autorisation chez Google que si aucun autre outil Google relié ne s'en sert.

## Contrôles automatiques

`npm run typecheck`, `npm test`, `npm run e2e`.
