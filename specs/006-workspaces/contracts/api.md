# API: espaces de travail

Les réponses à une question (`answers`) ont toujours la forme
`{ "identity": "", "audience": "", "priority": "" }`, vide quand l'espace n'ajoute rien.

## `GET /api/workspaces` (claim `READ`)

Chaque espace contient aussi `description`, `icon` et `color`.

## `GET /api/workspaces/:id/context` (claim `READ`)

```json
{
  "status": "ok",
  "context": {
    "answers": { "identity": "", "audience": "Des mariés", "priority": "" },
    "inherited": {
      "identity": [{ "id": "…", "name": "Montage vidéo", "answer": "Une entreprise de montage vidéo" }],
      "audience": [], "priority": []
    },
    "instructions": "…", "correctedFrom": null, "outdated": false, "complete": false
  }
}
```

`correctedFrom` est le texte composé qui a servi de base à une correction à la main, ou rien. `outdated`
indique qu'il a changé depuis. `404 not_found` si l'espace n'est pas dans l'organisation.

## `POST /api/workspaces/instructions` (claim `READ`)

Compose un texte sans rien enregistrer. Corps : `{ "parentId": null, "answers": { … } }`.
Réponse : `{ "status": "ok", "instructions": "…" }`. `404 not_found` si le parent n'existe pas,
`422 missing_answer` si une question n'a aucune réponse.

## `POST /api/workspaces` (claim `CREATE`)

Corps : `name`, `parentId` et `context` obligatoires, `description`, `icon` et `color` facultatifs.
`context` vaut `{ "answers": { … }, "instructions": null }`, ou contient le texte corrigé à la main.
Nouveau refus : `422 missing_answer`.

## `PATCH /api/workspaces/:id` (claim `WRITE`)

Chacun de ces champs est facultatif, seuls ceux envoyés changent. `context` est remplacé en entier.
