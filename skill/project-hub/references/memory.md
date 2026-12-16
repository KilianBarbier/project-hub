# Mémoire du projet

Retenir ce qui servira à une **autre** session et qui ne se voit pas en lisant le code. Pas de journal de conversation.

| kind | Pour quoi | Exemple |
|---|---|---|
| `decision` | un choix et **pourquoi** (`rationale` obligatoire), options écartées (`alternatives`) | « JWT plutôt que sessions » |
| `knowledge` | comportement, piège, procédure, solution vérifiée | « jose refuse les clés < 2048 bits » |
| `project` | architecture, technos, contraintes, environnement | « SQLite via node:sqlite, Node ≥ 22.5 » |

Champs : `files` (texte « a.ts, b.ts » ou liste), `title` (une phrase autonome), `topic` (module ou sujet court et stable : `auth`, `export` — réutiliser ceux de `context.memory.topics`), `body`, `feature_id`, `confidence` (`low|medium|high`), `evidence`.

`source`, sans tricher :
- `user` : dit par l'utilisateur dans la session ;
- `code` : lu dans le code (ne prouve pas que ça marche) ;
- `inference` : déduit par l'agent ;
- `test` : résultat d'une exécution réelle (`evidence` obligatoire).
La validation (`validated`) n'appartient qu'à l'utilisateur, dans l'interface.

## Opérations (dans le lot de fin, ou `ph.py remember`)

```json
{ "op": "create", "type": "memory", "data": { "kind": "decision", "topic": "auth", "title": "…", "rationale": "…", "source": "user" } }
{ "op": "update", "type": "memory", "id": 12, "data": { "verified": true }, "evidence": "relu dans server/auth.ts" }
{ "op": "update", "type": "memory", "id": 12, "data": { "status": "invalid" }, "reason": "remplacé par OAuth" }
{ "op": "create", "type": "memory", "data": { …, "supersedes": [12, 15] } }      // synthèse : remplace et garde le lien
{ "op": "create", "type": "memory", "data": { …, "conflicts_with": [12] } }      // contradiction : les deux restent, l'utilisateur tranche
```

- Avant d'ajouter : `recall` ; si la réponse signale `similar`, compléter ou remplacer plutôt que dupliquer.
- Information validée (`trust: validated`) : ne pas la modifier ni l'invalider (refusé) ; créer l'information contraire avec `conflicts_with`.
- `trust` en lecture : `validated` > `tested` > `observed` (code) > `stated` (utilisateur) > `inferred`. `stale` : pas revérifiée depuis longtemps — revérifier avant de s'y fier.
