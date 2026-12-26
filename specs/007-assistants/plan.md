# Implementation Plan: Assistants

**Branch**: `feat/#7-assistants` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Un assistant est enregistré dans son espace sous forme de réponses. Le backend en compose la mission,
y joint le contexte de l'espace et produit un skill, à télécharger ou à envoyer. Les connecteurs
gardent une clé d'API chiffrée et un modèle. Un lancement est un travail en arrière-plan : le backend
transmet la demande à l'IA, attend la fin, puis enregistre la réponse et les fichiers produits.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: Fastify 5, Drizzle 0.45, React 19, React Router 8, Vite 8. Trois ajouts dans `apps/api`, justifiés plus bas : `@anthropic-ai/sdk`, `openai`, `fflate`

**Storage**: PostgreSQL 18. Cinq tables ajoutées, fichiers compris

**Testing**: Vitest avec une vraie base et une IA simulée pour l'API, Testing Library pour le frontend, Playwright et axe pour les parcours. Aucun test n'appelle une vraie IA

**Target Platform**: Navigateurs récents, ordinateur et téléphone. Développement local sous Windows

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: Écrans affichés en moins d'une seconde. Un travail dure le temps que prend l'IA, 30 minutes au maximum

**Constraints**: Dépôt public. Clés jamais renvoyées ni journalisées. Un seul serveur d'application

**Scale/Scope**: Par organisation : 20 connecteurs, 5 travaux simultanés. Par espace : 100 assistants

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée le 2026-12-26 |
| II. Cloisonnement et droits | Tout est filtré sur `actor.organization.id`, et les clés étrangères portent aussi sur l'organisation. Claims `ASSISTANT:*` sur les assistants, rôle ADMIN sur les connecteurs |
| III. Aucun secret | Clés chiffrées en base. Un nouveau réglage obligatoire, `CONNECTOR_SECRET`, ajouté à `.env.example` et à signaler à Christoph |
| IV. Tests | Un test par scénario, refus sans droit et cloisonnement sur chaque route, et un test qui cherche la clé dans les réponses et le journal |
| V. Interface | Textes sans jargon, téléphone et clavier, axe. Aucune donnée inventée |
| VI. Simplicité | Aucun service ajouté : ni file d'attente, ni stockage de fichiers à part |

Trois dépendances sont ajoutées, ce que le principe VI demande de justifier :

| Dépendance | Pourquoi | Solution plus simple écartée |
| --- | --- | --- |
| `@anthropic-ai/sdk` | Bibliothèque officielle de Claude : envoi des skills, réponses longues, fichiers, erreurs typées | Écrire les appels à la main, plus fragile à chaque évolution de l'API |
| `openai` | Bibliothèque officielle d'OpenAI, mêmes raisons | Idem |
| `fflate` | Créer le fichier ZIP, seul format accepté par Claude à l'import. Petite et sans dépendance | Écrire le format ZIP à la main |

Vérifié à nouveau après la conception : aucun autre écart.

## Project Structure

### Documentation (this feature)

```text
specs/007-assistants/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── tasks.md            # après validation de ce plan
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0012_role-assistant.sql   # AGENT devient ASSISTANT
├── migrations/0013_assistants.sql       # tables
├── src/mission.ts             # six questions, composition de la mission
├── src/skill.ts               # fichier SKILL.md, nom accepté par les IA, ZIP
├── src/assistants.ts          # lecture et enregistrement
├── src/assistant-routes.ts
├── src/connectors.ts          # connecteurs
├── src/secret-box.ts          # chiffrement des clés
├── src/connector-routes.ts
├── src/providers/             # une même interface, un fichier par IA
│   ├── index.ts
│   ├── provider.ts
│   ├── anthropic.ts
│   └── openai.ts
├── src/uploads.ts             # envois
├── src/runs.ts                # travaux, résultats
├── src/run-routes.ts
└── test/                      # assistants, connectors, runs, et une IA simulée

apps/web/src/
├── pages/ConnectorsPage.tsx
├── pages/AssistantPage.tsx          # description, contexte, mission, envoi, travaux
├── components/AssistantWizard.tsx   # création et modification en étapes
├── components/RunPanel.tsx          # demande, fichiers joints, résultats
├── components/ExportPanel.tsx       # envoi, téléchargement, mode d'emploi
├── components/GeneratedText.tsx     # texte composé et corrigé, partagé avec les espaces
├── assistants.ts                    # questions, exemples, fournisseurs
└── pages/WorkspacesPage.tsx         # cartes d'assistants, « Aujourd'hui »

e2e/assistants.e2e.ts
```

**Structure Decision**: structure existante conservée. Les deux IA sont derrière une même interface,
car la spécification en demande deux et que les tests en ont besoin d'une simulée.

## Ordre de réalisation

Chaque étape laisse l'application utilisable :

1. « Agent » devient « assistant », droits compris (US7).
2. Créer, consulter, modifier et supprimer un assistant (US1, US2).
3. Télécharger un assistant (US3).
4. Connecteurs (US4).
5. Envoyer un assistant (US5).
6. Lancer un assistant et récupérer le résultat (US6).

## Risques

- **Pas d'essai avec une vraie IA pendant le développement** : les tests utilisent une IA simulée. L'envoi et le lancement réels seront vérifiés par Christoph avec ses propres clés, en suivant quickstart.md.
- **OpenAI ne documente pas** clairement quels modèles acceptent les skills. La liste écarte les familles sans rapport (images, voix, etc.), et un modèle incompatible donne un message clair au lancement.
- **Arrêt du serveur pendant un travail** : le travail est marqué comme interrompu et peut être relancé. L'IA a pu facturer la partie déjà faite.
