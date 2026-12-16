# GitHub (lecture seule)

Présent dans le contexte (`github`) seulement si des dépôts sont associés : commits récents, branches actives, PR ouvertes et récemment fusionnées, issues ouvertes, dernière release, CI, liens roadmap et `signals` (divergences).

- `ph.py github-sync` : resynchronise (peu coûteux) et renvoie le résumé ; `ph.py get github` : tout le détail.
- Relier un changement à la roadmap : `{"op":"create","type":"github_link","data":{"repo_id":1,"entity":"task","entity_id":12,"kind":"commit","ref":"a1b2c3d"}}`. task → commit|pull|branch · feature → branch|pull|commit · issue → issue|pull|commit · phase → release|tag. Seul l'utilisateur retire un lien.
- **Une PR fusionnée, un commit ou une issue fermée ne sont pas des preuves** : vérifier (tests, exécution), puis déclarer avec `evidence`. Les `signals` sont des pistes à présenter, pas des décisions.
- GitHub n'est pas la source de vérité : un dépôt peut correspondre à plusieurs emplacements (`location_ids`) et l'état local non commité compte (`locations[].git`, `recovery.local_uncommitted`).
- Ne jamais pousser, créer de branche, ouvrir de PR ni modifier d'issue sans demande explicite de l'utilisateur. Project Hub lui-même n'écrit jamais sur GitHub.
