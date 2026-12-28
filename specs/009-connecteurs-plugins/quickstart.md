# Quickstart: essayer la fonctionnalité

## Préparer

1. `npm install`, puis `npm run dev`, et ouvrir http://localhost:5173. Aucun nouveau réglage dans `.env`.
2. Pour Gemini : une clé créée sur https://aistudio.google.com. **Les lancements peuvent être facturés par Google.**

## Essayer

1. **Rien n'a bougé** : les connecteurs Claude et ChatGPT existants sont là, et leurs assistants se lancent sans renvoi.
2. **Gemini** : créer un connecteur, le choisir dans un assistant et le lancer directement avec un fichier texte. Télécharger le résultat.
3. **Installer** : sur « Connecteurs », télécharger le modèle, puis l'installer tel quel. L'écran montre ses adresses avant de demander confirmation. L'IA « Exemple » est proposée avec la mention « Installé par votre organisation ».
4. **Cloisonnement** : avec un compte d'une autre organisation, « Exemple » n'existe pas.
5. **Fichier invalide** : choisir n'importe quel autre fichier. Un message explique le refus.
6. **Remplacer** : ajouter une adresse dans `hosts` et réinstaller. L'adresse ajoutée est signalée. Un connecteur existant demande à nouveau sa clé.
7. **Retirer** : retirer « Exemple ». Un connecteur qui l'utilisait indique « Plus pris en charge ».
8. **Autre compte** : sans le rôle ADMIN, rien de tout cela n'est visible.

Le modèle s'installe, mais son IA n'existe pas : aucun connecteur ne peut être créé avec lui tant qu'il
n'est pas complété. Les points 6 et 7 se vérifient donc entièrement avec un vrai composant, et sont
couverts par les tests avec une IA fictive.

Contrôles automatiques, sans vraie IA : `npm run typecheck`, `npm test`, `npm run e2e`.
Détails : [data-model.md](./data-model.md), [contracts/api.md](./contracts/api.md) et
[contracts/composant.md](./contracts/composant.md).
