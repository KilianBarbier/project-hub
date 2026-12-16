# Importer un projet existant

À faire seulement si l'utilisateur le demande ou l'accepte (dossier non suivi).

1. Analyser en lecture seule : structure, technologies, fonctionnalités identifiables, documentation, tests présents, problèmes apparents, parties incomplètes, dossiers liés (copies, sauvegardes, données).
2. Écrire la proposition dans un fichier puis `ph.py propose import.json` :
```json
{ "kind": "import", "title": "Import de X", "summary": "Sources consultées, ce qui a été vérifié ou non", "import": {
  "project": { "name": "X", "description": "…", "goal": "…", "category": "…", "version": "…" },
  "phases": [{ "name": "…", "description": "…", "status": "todo", "tasks": [{ "title": "…", "status": "todo", "priority": "high", "uncertain": false }] }],
  "features": [{ "name": "…", "description": "…", "status": "implemented", "priority": "high", "uncertain": true }],
  "issues": [{ "title": "…", "plain": "Explication simple", "kind": "bug", "severity": "major" }],
  "to_verify": ["…"], "risks": ["…"],
  "locations": [{ "path": "C:/…", "name": "…", "description": "…", "proposed_roles": ["source principale"], "proposal_note": "indices" }] } }
```
3. Dire à l'utilisateur d'ouvrir **Propositions** dans Project Hub pour valider.

Règles :
- Aucune fonctionnalité `validated` à l'import ; au mieux `implemented` / `to_test`.
- `uncertain` vaut **true par défaut pour les fonctionnalités** (affichées « À vérifier ») : mettre explicitement `false` pour ce que l'utilisateur a confirmé.
- Ne pas inventer de dates, d'estimations ni de statuts. Signaler les doutes dans `to_verify`.
- Rôles d'emplacements seulement proposés ; l'utilisateur les confirme.
- Pour corriger une proposition en attente : en envoyer une nouvelle et demander à l'utilisateur de refuser l'ancienne.
