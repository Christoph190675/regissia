# API: connecteurs en plugins

Refus communs : voir la [spécification 007](../../007-assistants/contracts/api.md).

## Composants

| Route | Droit | Effet |
| --- | --- | --- |
| `GET /api/components` | ADMIN | Composants fournis et installés : `provider`, `app`, `company`, `icon`, `keyUrl`, `notice`, `connectors`, `assistants` (nombres), et pour ceux qui sont installés `slug`, `hosts` et `installedAt`, sinon `null` |
| `POST /api/components/preview` | ADMIN | Lit un fichier sans rien enregistrer : informations, adresses, et si un composant sera remplacé, les adresses ajoutées. Donne `fingerprint` |
| `PUT /api/components/:slug` | ADMIN | Installe ou remplace. Corps : le fichier et le `fingerprint` de l'aperçu |
| `DELETE /api/components/:slug` | ADMIN | Retire un composant installé |
| `GET /api/components/template` | ADMIN | Télécharge le modèle commenté |

Le fichier est lu à nouveau à l'installation. S'il diffère de l'aperçu accepté : `409 changed`.

Refus propres : `413 too_large`, `422 invalid_component` avec un `problem` parmi `not_loadable`,
`missing_field` et `invalid_field` (avec le nom du champ), `422 too_many_components`.

## Connecteurs

- `GET /api/connectors` et `GET /api/connectors/choices` donnent `app`, `icon` et `installed` au lieu de laisser l'écran les connaître. `status` accepte aussi `unsupported` et `key_to_renew`.
- `provider` est vérifié parmi les composants de l'organisation. Sinon : `422 unknown_provider`, sans rien enregistrer.
- Un connecteur `unsupported` refuse tout sauf la suppression, avec `409 unsupported`. Un connecteur `key_to_renew` accepte aussi une nouvelle clé et un nouveau nom. Le reste est refusé avec `409 key_to_renew`.

## Assistants et travaux

- L'état de l'envoi accepte `not_needed` : l'IA reçoit l'assistant à chaque lancement. `POST /api/assistants/:id/upload` est alors refusé avec `409 not_needed`.
- Le connecteur d'un assistant donne `app`, `icon`, `company`, `installed` et `notice`.
- Les travaux donnent `app`, `company` et `icon`. `icon` vaut `null` si le composant est absent ou n'en a pas.
- Nouvelle raison d'échec : `component_error`, quand un composant installé échoue ou dépasse une limite.
