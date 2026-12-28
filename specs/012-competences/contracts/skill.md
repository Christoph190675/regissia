# Forme des skills exportés

Format ouvert : https://agentskills.io/specification. Seuls `name` et `description` sont utilisés dans
l'en-tête, pour rester valable dans toutes les IA.

## Une compétence

```text
relance-de-facture.zip
└── relance-de-facture/
    └── SKILL.md
```

```markdown
---
name: relance-de-facture
description: "Quand une facture n'est pas payée à l'échéance."
---

# Relance de facture

## Quand l'utiliser

Quand une facture n'est pas payée à l'échéance.

## Activité

…

## Destinataires

…

## Vérifications

…

## Limites

…
```

Le texte copié est ce fichier sans son en-tête. Une rubrique vide n'y figure pas.

## Un assistant

```text
assistant-facturation.zip
└── assistant-facturation/
    ├── SKILL.md
    └── competences/
        ├── devis.md
        └── relance-de-facture.md
```

```markdown
---
name: assistant-facturation
description: "Gère mes devis et mes factures. Quand l'utiliser : …"
---

# Assistant facturation

Gère mes devis et mes factures.

## Contexte

…

## Compétences

Choisis les compétences utiles à la demande et lis leur fichier en entier avant de commencer. Suis ses
consignes.

### Devis

Fichier : [competences/devis.md](competences/devis.md)

Quand un client demande un prix.
```

Le fichier d'une compétence a le même contenu que son texte copié. Deux noms qui donnent le même nom de
fichier sont numérotés. Sans contexte, sa partie est absente.

## Composant installé

Il reçoit `skill.name` et `skill.content`, comme avant. `content` contient `SKILL.md`, puis chaque
fichier précédé de son chemin.
