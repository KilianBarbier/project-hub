---
name: project-hub
description: Mémoire et suivi des projets logiciels de l'utilisateur dans Project Hub (application locale). À utiliser au début de toute session de développement dans un dossier de projet, quand une décision, un choix ou un problème passé peut compter (« pourquoi », « déjà vu », « où en est »), et en fin de session pour déclarer le travail réellement fait et vérifié. Aussi quand l'utilisateur parle de roadmap, de tâches, de Project Hub, ou d'importer un projet.
license: Propriétaire (usage personnel)
compatibility: Project Hub lancé sur cette machine, Python 3.8+. Aucune dépendance externe. Le travail continue si Project Hub est arrêté.
metadata:
  version: "1.1.1"
  requires-api: "2"
---

# Project Hub

Project Hub garde la mémoire du projet ; on la **consulte à la demande** au lieu de relire code et documents. Le serveur impose les règles (preuves, droits de l'utilisateur) : ne pas chercher à les contourner.

Commande : `python <dossier-du-skill>/scripts/ph.py <commande>` (`py` sous Windows si besoin). Sortie JSON. Le jeton est trouvé seul : ne jamais le lire ni l'afficher.

## Début de session

`ph.py context --start --goal "objectif en une phrase"` : contexte minimal (état, travail en cours, blocages, décisions récentes, sujets en mémoire) et ouverture de session.
- `recovery` signale une session interrompue (objectif, reste à faire, prochaine action) : **proposer** une régularisation, ne jamais conclure seul qu'une tâche est finie ou abandonnée.
- `attention` : à traiter ou signaler (emplacements, contradictions, propositions en attente).
- Erreur réseau : le dire en une ligne et travailler normalement. Dossier non suivi : `ph.py projects`, ou proposer un import (`references/project-import.md`).

## Pendant

- Avant de trancher ou de toucher un module : `ph.py recall "sujet"` (décisions, connaissances, problèmes, sessions passées, avec leur fiabilité). `ph.py show ID` pour le détail et les preuves.
- Tâche réellement commencée : `ph.py set task ID in_progress`. Le reste attend la fin.
- Changement de roadmap : `ph.py propose fichier.json` (l'utilisateur valide).

## Fin de session : une seule synchro

`ph.py sync fin.json --end --summary "…" --done "…" --remaining "…" --next "…" --files "…"`
Le lot porte les statuts, problèmes trouvés, et ce qui mérite d'être retenu (`type: memory`). Format : `references/sync-format.md`. Mémoire : `references/memory.md`. Vérifier `verification` dans la réponse.

## Règles

- Code écrit ≠ terminé : `implemented` → `to_test` → `tested` (preuve) → `validated` (l'utilisateur). Preuve = ce qui a **réellement** été exécuté et observé (`references/evidence-rules.md`) ; ne jamais en inventer.
- Mémoire : indiquer la source vraie (`user`, `code`, `inference`, `test`) ; une déduction reste une déduction. Jamais de secret.
- Réservé à l'utilisateur : valider, supprimer, publier, archiver, accepter une demande, créer une phase, confirmer un rôle d'emplacement. Une information validée ne se modifie pas : signaler la contradiction.
- `ok:false` : lire `error` et `hint`. 403 = règle métier. Hors ligne, les écritures partent en file et sont renvoyées au prochain `context --start`.

Autres références (seulement si le sujet se présente) : `multi-location.md`, `github.md`, `worksite-requests.md`, `claude-code.md` ; API complète : `ph.py api-help`.
