# Lot de synchronisation (`ph.py sync`)

Le fichier peut contenir soit une liste d'opérations, soit l'objet complet. `ph.py` ajoute `project_id` (projet du dossier courant) s'il manque.

```json
{ "ops": [
  { "op": "update", "type": "task", "id": 12, "data": { "status": "done", "criteria_met": true },
    "evidence": "npm test : 42 tests OK dont tests/pagination.test.ts ; liste de 120 éléments affichée par pages de 50 (vérifié dans le navigateur)" },
  { "op": "update", "type": "task", "id": 13, "data": { "status": "blocked" }, "reason": "Attend la clé d'API de production" },
  { "op": "create", "type": "feature", "ref": "f1", "data": { "name": "Export CSV", "status": "implemented", "priority": "medium" } },
  { "op": "create", "type": "task", "ref": "t1", "data": { "title": "Tester l'export CSV sur 10 000 lignes", "phase_id": 3, "priority": "medium" } },
  { "op": "update", "type": "task", "id": "$t1", "data": { "depends_on": [12] } },
  { "op": "create", "type": "issue", "data": { "title": "Fuite mémoire du worker", "plain": "L'application ralentit après plusieurs heures d'utilisation.", "kind": "performance", "severity": "major" } },
  { "op": "create", "type": "github_link", "data": { "repo_id": 1, "entity": "task", "entity_id": 12, "kind": "commit", "ref": "a1b2c3d" } },
  { "op": "note", "data": { "text": "Session : pagination terminée et testée ; export CSV codé, pas encore testé sur gros volume." } }
]}
```

- `op` : `create`, `update`, `note`, `deps`, `maturity`, `analysis`. `type` : `phase` (update seulement), `task`, `feature`, `issue`, `request`, `location`, `github_link`, `project`, `memory` (voir `memory.md`).
- `ref` nomme un élément créé ; `"$ref"` le réutilise plus loin dans le même lot.
- `reason` : pourquoi (gardé dans l'historique). `evidence` : la vérification réellement faite (voir `evidence-rules.md`).
- Transaction tout-ou-rien : en cas d'erreur, rien n'est écrit et le message désigne l'opération fautive (`index`). Corriger et renvoyer tout le lot.
- `--dry-run` valide sans écrire. `--end --summary "…"` ferme la session. Synthèse de reprise : `--goal --done --remaining --next --files --tests` (ou `"session": {…}` dans le fichier).
- Valeurs : task.status `todo|in_progress|waiting|blocked|done` · feature.status `not_started|in_progress|implemented|to_test|tested|validated|partial|broken` · issue.kind `bug|security|debt|performance|ux|investigate` · issue.status `identified|to_analyze|fixing|fixed|verified|closed` · severity `minor|moderate|major|critical` · priority `low|medium|high|critical`.
- Liste complète et cas particuliers : `ph.py api-help`.

## Raccourcis

- `ph.py set task 12 in_progress` · `ph.py set feature 4 tested --evidence "…"` · `ph.py set issue 9 fixed --reason "…"` : une opération, même vérification.
- `ph.py note "texte"` : une note d'historique.

## Vérification

Après un envoi réel, `ph.py` relit chaque élément dont le statut a changé et renvoie `verification: [{type, id, expected, actual, ok}]`. Si un `ok` est faux, le dire à l'utilisateur plutôt que de supposer que c'est enregistré.
