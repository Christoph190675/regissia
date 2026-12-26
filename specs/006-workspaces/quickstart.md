# Quickstart: essayer la fonctionnalité

1. `npm install` puis `npm run dev` (la migration est appliquée au démarrage), et ouvrir http://localhost:5173.
2. **Espace existant** : il est toujours là, avec une icône neutre et une invitation à compléter son contexte.
3. **Nouvel espace** : « + Ajouter un espace », un nom, les trois questions, puis corriger une phrase du texte avant de valider. L'espace s'ouvre et son contexte est le texte corrigé.
4. **Sous-espace** : dans son menu « ⋯ », « Créer un espace enfant ». Les réponses du parent sont affichées. En compléter une : l'alerte sur les contradictions apparaît avec le texte.
5. **Héritage** : modifier une réponse du parent avec « Modifier le contexte », puis rouvrir le sous-espace. Son texte a suivi.
6. **Correction conservée** : corriger le texte du sous-espace à la main, changer encore le parent. Le texte est conservé et une alerte propose de le générer à nouveau.

Contrôles automatiques : `npm run typecheck`, `npm test`, `npm run e2e`.
Détails : [data-model.md](./data-model.md) et [contracts/api.md](./contracts/api.md).
