# Implementation Plan: Outils des assistants

**Branch**: `feat/#14-outils` | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md)

## Summary

Regissia devient le seul interlocuteur des outils. Il se connecte lui-même à Notion et à Google avec le
compte de la personne, et l'IA lui demande chaque action. Les accès ne quittent donc jamais Regissia, et
aucune modification ne peut être faite sans passer par l'accord de la personne.

L'IA ne reçoit que deux fonctions, les mêmes pour Claude, ChatGPT et Gemini : lire le mode d'emploi
d'une action, et l'utiliser. Chaque outil est un petit dossier dans le code, comme chaque IA.

## Technical Context

**Language/Version**: TypeScript 7, Node.js 26 (24.15 au minimum)

**Primary Dependencies**: une ajoutée au backend, `@modelcontextprotocol/client` (bibliothèque officielle de MCP)

**Storage**: PostgreSQL. Six tables ajoutées, aucune modifiée. Voir [data-model.md](./data-model.md)

**Testing**: Vitest avec une vraie base, Playwright et axe. Fausses applications ajoutées à la fausse IA existante

**Target Platform**: inchangée

**Project Type**: Application web (`apps/api`, `apps/web`, `e2e`)

**Performance Goals**: la page « Outils » et la partie « Ses outils » s'affichent en moins de 2 secondes, sans attendre les applications

**Constraints**: un accès n'est jamais transmis à une IA ; une modification acceptée est envoyée une seule fois ; un outil ajouté ne demande rien aux IA

**Scale/Scope**: 5 outils au catalogue, 5 par assistant, 50 actions par lancement

## Constitution Check

| Principe | Conformité |
| --- | --- |
| I. Spécifier avant de coder | Spécification validée par Christoph le 2026-12-30. Le code attend son accord sur ce plan |
| II. Cloisonnement et droits | Chaque route vérifie son droit. Un compte relié est lu avec la personne et l'organisation ensemble, jamais avec un identifiant envoyé par le navigateur. Les droits sont revérifiés avant chaque action |
| III. Aucun secret | Accès chiffrés en base. Deux réglages facultatifs ajoutés à `.env.example`, `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`. Sans eux l'application démarre, et les outils Google sont indiqués comme non configurés |
| IV. Tests | Un test par scénario et par cas limite, refus sans droit et cloisonnement pour chaque route, mêmes contrôles pour chaque outil et chaque IA |
| V. Interface | Ni « MCP », ni « OAuth » à l'écran. Téléphone, clavier, axe |
| VI. Simplicité | Deux fonctions pour toutes les IA au lieu d'une par action. Pas de file d'attente ni de service en plus. Une dépendance, justifiée dans [research.md](./research.md) |

Vérifié à nouveau après la conception : aucun écart.

## Project Structure

### Documentation (this feature)

```text
specs/014-outils/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── api.md
│   └── outil.md        # ce que contient un outil, et les deux fonctions données aux IA
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0017_outils.sql        # nouveau
├── src/schema.ts, config.ts, secret-box.ts   # modifiés
├── src/tools/tool.ts, index.ts       # nouveau : forme d'un outil, lecture des dossiers au démarrage
├── src/tools/notion/, gmail/, google-drive/, google-sheets/, google-agenda/   # nouveaux : index.ts et icon.svg
├── src/tools/google.ts               # nouveau : ce que les quatre outils Google ont en commun
├── src/tool-client.ts                # nouveau : liste des actions et appels, seul fichier qui parle MCP
├── src/tool-accounts.ts              # nouveau : relier, renouveler, retirer
├── src/organization-tools.ts         # nouveau : activer, désactiver
├── src/tool-session.ts               # nouveau : contrôles, accord et journal pendant un travail
├── src/tool-routes.ts                # nouveau
├── src/providers/provider.ts, */index.ts   # modifiés : les deux fonctions
├── src/runs.ts, run-routes.ts, assistants.ts, assistant-routes.ts, connectors.ts, skill.ts, app.ts   # modifiés
└── test/

apps/web/src/
├── tools.ts                          # nouveau
├── pages/ToolsPage.tsx               # nouveau : catalogue, réservé à l'ADMIN
├── pages/LinkAccountPage.tsx         # nouveau : départ vers l'application et retour
├── components/LinkedAccounts.tsx     # nouveau : « Mes comptes reliés », dans la page Compte
├── components/ToolPicker.tsx         # nouveau : « Ses outils »
├── components/ApprovalRequest.tsx    # nouveau : accepter ou refuser
├── components/RunActions.tsx         # nouveau : liste des actions d'un résultat
└── components/RunPanel.tsx, ExportPanel.tsx, AssistantWizard.tsx, Layout.tsx, pages/…   # modifiés

e2e/outils.e2e.ts
README.md, .env.example
```

**Structure Decision**: structure existante conservée. Les outils suivent le modèle des IA fournies : un
dossier, découvert au démarrage, dont une erreur empêche de démarrer.

## Ordre de réalisation

1. Tables, catalogue, client MCP et fausses applications de test.
2. Activer un outil (US1), puis relier son compte (US2).
3. Choisir les outils d'un assistant (US3) et contrôler la compatibilité (US4).
4. Lancer en consultation avec les trois IA (US5).
5. Accord avant une modification (US6).
6. Export (US7), parcours complets, puis **essai par Christoph sur son PC**.

Notion peut être essayé dès la fin, sans inscription. Google demande l'inscription décrite dans
[quickstart.md](./quickstart.md).

## Risques

- **Jamais essayé avec de vraies applications ni de vraies IA** : les tests utilisent des applications simulées. L'essai de Christoph sera le premier.
- **Gemini** : la documentation montre les fonctions et le travail en arrière-plan, mais pas les deux ensemble. Si Google le refuse, l'appel se fera sans arrière-plan quand l'assistant a des outils. Service en préversion.
- **Google** : ouvrir Gmail et Drive à tout le monde peut demander une vérification par Google. À commencer bien avant la mise en ligne, y compris la lecture de ses règles sur les données confiées à une IA.
- **Texte piégé** : l'accord protège des modifications, pas d'une IA trompée qui rédigerait un résultat faux. L'écran d'accord montre donc tout le contenu, et le résultat reste à relire.
- **Attente** : un travail qui attend un accord occupe l'une des 5 places de l'organisation, 15 minutes au plus par demande.
- **Redémarrage du serveur** : il interrompt les travaux en attente d'accord, comme les autres.
