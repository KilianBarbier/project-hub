export const HELP = `# Project Hub — API pour Claude

Base : http://127.0.0.1:4317/api/ai · JSON UTF-8 · En-tête requis : \`Authorization: Bearer <jeton>\` (fichier data/token.txt du dossier Project Hub). Seul /help est public.

## Lire (le moins de tokens possible)
- GET /projects → liste compacte {id, name, status, progress, health, next, path}
- GET /context/{id} → résumé utile au travail : objectif, état, phases, 12 prochaines tâches, fonctionnalités non validées, problèmes ouverts, demandes, bloquants de publication, activité récente. **Commencer par là.**
- GET /projects/{id}/{tasks|phases|features|issues|requests|activity} → détail, seulement si nécessaire.

## Écrire : POST /sync (un seul appel, transaction tout-ou-rien)
\`\`\`json
{ "project_id": 1, "dry_run": false, "ops": [
  { "op": "update", "type": "task", "id": 12, "data": { "status": "in_progress" } },
  { "op": "create", "type": "task", "ref": "t1", "data": { "title": "Ajouter la pagination", "phase_id": 3, "priority": "high", "criteria": "Liste > 50 éléments paginée" } },
  { "op": "update", "type": "task", "id": "$t1", "data": { "depends_on": [12] } },
  { "op": "update", "type": "feature", "id": 4, "data": { "status": "validated" }, "evidence": "Testé : connexion, déconnexion, mauvais mot de passe — OK" },
  { "op": "create", "type": "issue", "data": { "title": "Fuite mémoire du worker", "plain": "L'application ralentit après plusieurs heures", "kind": "performance", "severity": "major" } },
  { "op": "note", "data": { "text": "Session : migration Postgres terminée, tests verts." } },
  { "op": "maturity", "data": { "dimension": "docs", "status": "in_progress" } },
  { "op": "analysis", "id": 7, "data": { "understanding": "…", "feasibility": "…", "value": "…", "difficulty": "moyenne", "implementation": "…", "suggested_priority": "high", "suggested_tasks": [{ "title": "…" }] } }
]}
\`\`\`
- op : create | update | note | deps | maturity | analysis. type : project | phase | task | feature | issue | request.
- "ref" nomme un élément créé ; "$ref" le réutilise plus loin dans le même lot.
- "reason" (facultatif) explique le pourquoi dans l'historique. "dry_run": true valide sans écrire.
- En cas d'erreur : 4xx, rien n'est écrit, le message indique l'opération fautive.

## Valeurs
- task.status : todo, in_progress, waiting, blocked, done · priority : low, medium, high, critical
- feature.status : not_started, in_progress, implemented, to_test, tested, validated, partial, broken
- issue.kind : bug, security, debt, performance, ux, investigate · severity : minor, moderate, major, critical
- issue.status : identified, to_analyze, fixing, fixed, verified, closed
- maturity.dimension : core_features, secondary_features, functional_tests, error_handling, security, auth, data, performance, ux, docs, deployment, backup · status : not_started, in_progress, to_verify, validated, na

## Règles (refus 403/409 sinon)
- Ne déclarer que le travail réellement fait. Jamais de fonctionnalité inventée.
- "evidence" obligatoire pour : fonctionnalité tested/validated, problème verified/closed, tâche done avec criteria_met, maturité validated.
- Tâche "done" impossible si critères définis et non satisfaits. Problème de sécurité : fixed → verified avant closed.
- Interdit à Claude : déclarer un projet ready/released, archiver, accepter/refuser/planifier une demande, supprimer quoi que ce soit, créer une phase directement.
- Changement de structure de roadmap → POST /proposals (l'utilisateur valide dans l'interface).

## Demandes de chantier
- POST /requests {project_id, title, description} pour consigner une idée.
- Analyser : op "analysis" dans /sync → la demande passe « À valider ». L'utilisateur accepte et la transforme en tâches.

## Propositions : POST /proposals
- Roadmap : {"kind":"roadmap","project_id":1,"title":"…","summary":"…","ops":[…mêmes ops que /sync, phases autorisées…]}
- Import d'un projet existant : {"kind":"import","title":"Import de X","summary":"…","import":{
  "project":{"name","description","goal","category","version","path"},
  "phases":[{"name","description","status","tasks":[{"title","status","priority","uncertain":true}]}],
  "features":[{"name","description","status","priority","uncertain":true}],
  "issues":[{"title","plain","kind","severity"}],
  "to_verify":["…"], "risks":["…"] }}
  Tout élément déduit et non confirmé : "uncertain": true (préfixé « [À vérifier] »). Une fonctionnalité importée n'est jamais "validated".
`;
