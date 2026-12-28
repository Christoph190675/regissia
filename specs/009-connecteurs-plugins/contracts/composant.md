# Contrat d'un composant

## Côté application

| Élément | Fourni | Installé |
| --- | --- | --- |
| Forme | `src/providers/<id>/index.ts`, export par défaut | Un fichier `.js` (module), export par défaut |
| Présentation | `id`, `app`, `company`, `icon`, `keyUrl`, `notice?` | Les mêmes, avec `icon` facultatif, et `hosts` |
| `listModels` | Obligatoire | Obligatoire |
| `run` | Obligatoire | Obligatoire |
| `upload` et `exists` | Facultatifs, ensemble | Facultatifs, ensemble |
| Accès à l'IA | Bibliothèque officielle | Fonction `http` |

## Composant installé

```js
export default {
  id: 'exemple',
  app: 'Exemple',
  company: 'Exemple SA',
  keyUrl: 'https://exemple.fr/cles',
  hosts: ['api.exemple.fr'],

  async listModels() {
    const { json } = await http({
      url: 'https://api.exemple.fr/models',
      headers: { authorization: 'Bearer {{cle}}' },
    })
    return json.data.map(({ id, name }) => ({ id, label: name }))
  },

  async run({ model, skill, prompt, files }) {
    // …
    return { answer: 'Texte de la réponse', files: [] }
  },
}
```

`icon` est le texte d'une image SVG, de `<svg` à `</svg>`, de 10 000 caractères au maximum. Un composant
fourni la garde dans `icon.svg`, à côté de son code.

| Fonction | Reçoit | Rend |
| --- | --- | --- |
| `listModels()` | rien | `[{ id, label }]`, 500 au maximum |
| `upload({ skill, remoteId })` | `skill` : `name` et `content`. `remoteId` si déjà envoyé | `{ remoteId, remoteVersion }` |
| `exists({ remoteId })` | | `true` ou `false` |
| `run({ model, skill, prompt, files })` | `skill` : `name`, `content`, et `remoteId`, `remoteVersion` si envoyé. `files` : `[{ name, size, ref }]` | `{ answer, files }`, où `files` contient des fichiers gardés avec `saveAs` |

## Ce que Regissia donne au composant

| Fonction | Effet |
| --- | --- |
| `http({ method, url, headers, json, text, form, file, saveAs })` | Appelle une adresse déclarée. `{{cle}}` dans un en-tête est remplacé par la clé. Un seul corps parmi `json`, `text`, `form` et `file`. Rend `{ status, headers, text, json }`, ou `{ status, headers, file }` avec `saveAs` |
| `wait(ms)` | Attend, 60 secondes au maximum |
| `fail(raison)` | Arrête avec une raison que Regissia sait expliquer : `invalid_key`, `no_credit`, `rate_limited`, `model_unavailable`, `skill_missing`, `refused`, `too_long` |

Un appel refusé par l'IA (statut 400 ou plus) lève une erreur, traduite automatiquement : 401 et 403 en
`invalid_key`, 402 en `no_credit`, 404 en `model_unavailable`, 429 en `rate_limited`, 500 et plus en
`provider_error`, comme une IA injoignable. Le composant peut l'intercepter et n'en reçoit que le `status`. Toute autre erreur donne `component_error`. Le message d'origine n'est ni affiché ni
journalisé, car il peut contenir des données.

Adresses : des noms de domaine complets, 5 au maximum, sans numéro IP. Une redirection n'est suivie que
vers une adresse déclarée. Une réponse qui contient la clé est refusée.

Rien d'autre n'existe : ni `fetch`, ni `import`, ni minuterie, ni mémoire entre deux actions.
