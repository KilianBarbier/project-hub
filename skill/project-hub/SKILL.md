---
name: project-hub
description: Suit un projet logiciel dans Project Hub, l'application locale de l'utilisateur (roadmap, tâches, fonctionnalités, bugs, demandes, emplacements, GitHub). À utiliser au début de toute session de développement dans un dossier de projet, pour reprendre là où on en était, puis en fin de session pour déclarer le travail réellement fait et vérifié. À utiliser aussi quand l'utilisateur parle de sa roadmap, de ses tâches, de Project Hub, ou demande d'importer un projet.
license: Propriétaire (usage personnel)
compatibility: Nécessite Project Hub lancé sur cette machine et Python 3.8 ou plus récent. Aucune dépendance Python externe.
metadata:
  version: "1.0.0"
  requires-api: "2"
---

# Project Hub

Project Hub est la mémoire du projet : il dit où on en est, ce qui reste à faire et ce qui a été prouvé. Le lire évite de relire tout le code et de reposer des questions déjà tranchées. Le serveur applique lui-même les règles (preuves, statuts réservés à l'utilisateur) : ne jamais chercher à les contourner.

Tout passe par `scripts/ph.py` (sortie JSON, UTF-8). Le chemin est relatif à ce dossier de skill :

```
python <dossier-du-skill>/scripts/ph.py <commande>
```
Sous Windows, `py` remplace `python` si besoin. Le jeton est trouvé automatiquement : ne jamais le lire, l'afficher ni le demander.

## Début de session (une fois, sans questionnaire)

1. `ph.py doctor` — Project Hub répond-il, et quel projet correspond au dossier courant ? Si le serveur ne répond pas : le dire en une ligne (« lancer Project Hub.cmd ») et continuer le travail sans lui.
2. `ph.py context --start` — contexte compact du projet trouvé + ouverture d'une session. Lire en priorité :
   - `recovery` : session précédente interrompue, tâches restées en cours, fichiers modifiés depuis la dernière synchro. Présenter les incohérences et **proposer** une régularisation ; ne jamais conclure seul qu'une tâche est finie ou abandonnée.
   - `next_tasks`, `state.signals`, `maturity_blockers` : les priorités.
   - `locations` / `location_actions` : dossiers du projet et rôles **confirmés**. Ne travailler que dans la source principale confirmée ; si aucune n'est confirmée, demander où travailler. Détails : `references/multi-location.md`.
   - `github` (si présent) : commits, PR, issues, `signals`. Voir `references/github.md`.
   - `requests` : demandes de chantier à analyser (`references/worksite-requests.md`).
3. Si la demande de l'utilisateur est claire, commencer. Ne demander une précision que si le contexte ne permet pas de choisir.

Si aucun projet ne correspond au dossier : proposer de l'importer (`references/project-import.md`), sans le faire d'office.

## Pendant la session

- En commençant vraiment une tâche : `ph.py set task <id> in_progress`.
- Bloqué : `ph.py set task <id> blocked --reason "…"`.
- Le reste (bugs trouvés, fonctionnalités, notes) se garde pour la synchro de fin, sauf changement important. Pas une requête par petite action.
- Un besoin nouveau qui change la roadmap (phase, découpage, décision produit) : `ph.py propose fichier.json` — l'utilisateur valide dans l'interface.

## Fin de session (une seule synchro)

Écrire les opérations dans un fichier JSON (évite les problèmes de guillemets sous Windows), puis :

```
ph.py sync fin.json --dry-run      # si le lot est gros
ph.py sync fin.json --end --summary "Ce qui a été fait, en une ou deux phrases"
```
Le lot contient les statuts des tâches travaillées, les fonctionnalités, les problèmes découverts (avec `plain` compréhensible par un non-spécialiste) et une `note` de session. La sortie indique `verification` : vérifier que chaque statut a bien été enregistré. Format et exemples : `references/sync-format.md`.

## Statuts et preuves (le serveur les impose)

- Code écrit ≠ terminé. Fonctionnalité : `implemented` → `to_test` → `tested` → `validated`. Après avoir codé : `implemented` ou `to_test`.
- `evidence` obligatoire pour : fonctionnalité `tested`/`validated`, problème `verified`/`closed`, tâche `done` avec `criteria_met`, maturité `validated`. La preuve décrit ce qui a **réellement** été exécuté et observé. Règles détaillées : `references/evidence-rules.md`.
- Jamais : inventer une preuve, déclarer un test réussi sans l'avoir lancé, confondre « compile » et « fonctionne ».
- Réservé à l'utilisateur : `ready`/`released`, archiver, supprimer, accepter ou planifier une demande, créer une phase, confirmer un rôle d'emplacement, retirer un lien GitHub. Une modification d'un statut déjà `validated`/`verified` se demande d'abord à l'utilisateur.

## Erreurs

`ph.py` renvoie `{"ok": false, "error": …, "hint": …}` et un code de sortie non nul. 403 = règle métier (lire le message : preuve manquante, action réservée → proposition). 401 = jeton refusé (Project Hub a pu être réinstallé : relancer `doctor`). Serveur injoignable en fin de session : écrire le lot dans un fichier, le signaler à l'utilisateur et le renvoyer à la session suivante.

## Références (à lire seulement si nécessaire)

- `references/sync-format.md` — opérations du lot, références `$ref`, exemples complets.
- `references/evidence-rules.md` — quelle preuve pour quel statut.
- `references/multi-location.md` — emplacements, rôles, comparaison.
- `references/github.md` — dépôts, liens roadmap, divergences.
- `references/worksite-requests.md` — analyser une demande de chantier.
- `references/project-import.md` — importer un projet existant.
- `references/claude-code.md` — spécificités Claude Code (CLAUDE.md, installation).
- Référence complète de l'API : `ph.py api-help`.
