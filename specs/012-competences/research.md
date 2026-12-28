# Research: Compétences

Sources relues le 2026-12-28.

## Un skill à plusieurs fichiers pour un assistant

- **Decision**: `SKILL.md` contient la présentation, le contexte et la liste des compétences. Chacune est dans `competences/<nom>.md`.
- **Rationale**: le format conseille un `SKILL.md` court, dont l'IA ouvre les autres fichiers au besoin ([spécification](https://agentskills.io/specification)). Un seul fichier à importer suffit, et la personne n'envoie qu'une fois.
- **Alternatives considered**:
  - Tout dans `SKILL.md` : jusqu'à 520 000 caractères, lus à chaque demande.
  - Un skill par compétence : jusqu'à 20 imports à la main, et le contexte de l'espace n'aurait plus sa place.

| IA | Plusieurs fichiers | Limites |
| --- | --- | --- |
| [Claude](https://platform.claude.com/docs/en/build-with-claude/skills-guide) | Oui, dans un même dossier | 30 Mo ; nom de 64 caractères, sans « claude » ni « anthropic » ; description de 1 024 |
| [OpenAI](https://developers.openai.com/api/docs/guides/tools-skills) | Oui, dans un même dossier | 500 fichiers, 25 Mo |
| [Application Gemini](https://support.google.com/gemini?p=pn_skills) | Oui, avec des fichiers texte | 100 Mo |
| [API Gemini](https://ai.google.dev/gemini-api/docs/custom-agents.md.txt) | Plusieurs fichiers acceptés ; la page ne montre pas d'exemple pour un skill | Non précisées |

L'aide de ChatGPT sur l'import n'a pas pu être relue : le texte d'aide actuel de l'application est gardé.

## Composants installés par les organisations

- **Decision**: ils reçoivent toujours `name` et `content`. `content` réunit alors `SKILL.md` et toutes les compétences.
- **Rationale**: leur code est écrit par d'autres et ne doit pas cesser de fonctionner.
- **Alternatives considered**: leur transmettre les fichiers à part. Aucun composant ne saurait les lire aujourd'hui.

## Description lue par les IA

- **Decision**: la description de l'assistant, puis « Quand l'utiliser : » et la description de ses compétences. Si l'ensemble dépasse 1 024 caractères, chaque compétence reçoit une part égale et la suite est coupée par « … ». Le texte entier reste dans `SKILL.md`.
- **Rationale**: c'est ce texte qui décide l'IA à ouvrir l'assistant. Aucune compétence ne doit en être absente.
- **Alternatives considered**: seulement la description de l'assistant, trop vague pour déclencher la bonne aide.

## Reprise des missions

- **Decision**: en SQL, dans la migration. Le texte composé y est refait à l'identique, avec les titres d'origine. Un nom déjà pris dans l'organisation reçoit le premier numéro libre, en restant dans les 60 caractères.
- **Rationale**: la migration s'exécute avant le démarrage, en une seule transaction : tout est repris, ou rien ne change.
- **Alternatives considered**: garder les anciennes colonnes en secours. Deux vérités pour un même assistant, sans usage prévu.

## Droits

- **Decision**: les droits `ASSISTANT:*`, comme validé dans la spécification.
- **Alternatives considered**: un rôle « Compétences », à distribuer à chaque compte existant.
