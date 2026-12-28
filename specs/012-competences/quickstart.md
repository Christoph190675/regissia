# Quickstart: Compétences

## Avant la mise à jour

Pour garder une copie de la base locale, base démarrée (`npm run base`) :

```
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > /tmp/avant.sql'
docker compose cp postgres:/tmp/avant.sql ../regissia-avant-competences.sql
```

La copie est placée à côté du dossier du projet, hors du dépôt, car elle contient des données personnelles.

## Essai sur le PC

`npm install`, puis `npm run dev`. Aucun nouveau réglage dans `.env`.

1. **Existant** : ouvrir un ancien assistant. Il a une compétence à son nom, avec toute sa mission, et ses résultats.
2. **Créer** : « Compétences », « Créer une compétence », remplir les six champs, relire, enregistrer.
3. **Exporter** : télécharger le fichier et l'importer dans Claude, puis « Copier le texte » et le coller ailleurs.
4. **Assistant** : en créer un avec deux compétences, dont une créée sur place. Télécharger son fichier et y retrouver le contexte et les deux compétences.
5. **Modifier** : corriger une compétence. L'assistant déjà envoyé passe à « À renvoyer ».
6. **Lancer**, avec une clé d'API : renvoyer l'assistant et lui confier une demande qui concerne une seule des compétences.

## Contrôles automatiques

`npm run typecheck`, `npm test`, `npm run e2e`.
