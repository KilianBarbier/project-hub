export const HELP = `# Project Hub — API pour Claude

Base : http://127.0.0.1:4317/api/ai · JSON UTF-8 · En-tête requis : \`Authorization: Bearer <jeton>\` (fichier data/token.txt du dossier Project Hub). Seul /help est public.

## Lire (le moins de tokens possible)
- GET /projects → liste compacte {id, name, status, progress, health, next, paths[]} (retrouver le projet via un de ses emplacements)
- GET /context/{id}?compact=1 → **contexte minimal (≈1-2 Ko), à utiliser en début de session** : état, travail en cours, 5 prochaines tâches, blocages, 3 décisions récentes, sujets en mémoire, points d'attention.
- GET /context/{id} → contexte complet (listes entières : phases, tâches, fonctionnalités, problèmes, demandes, emplacements, GitHub, activité).
- GET /projects/{id}/{tasks|phases|features|issues|requests|locations|location-reports|activity} → détail, seulement si nécessaire.

## Mémoire (décisions, connaissances, mémoire du projet) — à la demande
- GET /projects/{id}/recall?q=… → rappel ciblé et compact : mémoire + tâches, fonctionnalités, problèmes et sessions passées qui parlent du sujet (recherche insensible aux accents).
- GET /projects/{id}/memory?q=&kind=&topic=&status= → lignes compactes {id, kind, topic, title, trust, status, stale, why}. GET /memory/{id} → détail : provenance, preuves, sources d'une synthèse, contradictions, historique.
- GET /projects/{id}/memory-quality → contradictions, doublons probables, informations anciennes ou jamais vérifiées. GET /projects/{id}/sessions → synthèses des sessions.
- Écrire via /sync, \`type: "memory"\` : create {kind: project|decision|knowledge, title, source: user|code|inference|test, topic, body, rationale (requis pour decision), alternatives, files, evidence (requis si source test), confidence, feature_id, supersedes[], conflicts_with[]} ; update {champs, verified: true + evidence, status: "invalid" + reason, conflicts_with[]}.
- \`trust\` : validated (utilisateur) > tested > observed (code) > stated (utilisateur, non validé) > inferred. Valider ou supprimer : interface seulement. Information validée : non modifiable par un agent (signaler une contradiction). Secrets refusés.

## Sessions et reprise
- GET /ping (public) → version, api_version, capabilities. GET /context/{id}?start=1&agent=claude-code ouvre une session ; le contexte contient alors \`session_id\` et \`recovery\` (session précédente interrompue ou non, dernière synchro, tâches restées en cours, fichiers modifiés depuis, modifications non commitées, \`actions\`).
- \`&goal=…\` au démarrage ; /sync accepte \`session\`: {goal, done, remaining, files, tests, next_action} (reprise structurée), \`end_session\`: true et \`summary\` pour fermer la session (un lot vide est permis dans ce cas). Ne jamais conclure seul qu'une tâche restée en cours est finie ou abandonnée.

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

## Emplacements (un projet = plusieurs dossiers locaux)
- Le contexte contient \`locations\` (chemin, rôles, role_state, statut, dernière vérification, Git) et \`location_actions\` : **la liste de ce qu'il faut faire en début de session**. Vide = rien à demander à l'utilisateur.
- role_state : unidentified | proposed | confirmed. status : active | temporary | archived | inaccessible. Rôles = texte libre (plusieurs possibles), ex. « source principale », « sauvegarde », « corpus », « benchmarks » — jamais attribués par défaut.
- POST /projects/{id}/locations/check → vérifie accessibilité, Git (sans verrou), dernière modification.
- POST /projects/{id}/locations/compare {"location_ids":[1,2],"subpath":"","max_hash_mb":2048} → présence par fichier, SHA-256 des fichiers communs, fichiers différents/absents, Git. Lecture seule. Rapport conservé.
- POST /projects/{id}/location-reports {"location_ids":[…],"title":"…","report":{…}} → enregistrer une analyse croisée rédigée.
- Sync : {"op":"create","type":"location","data":{"path":"C:/…","name":"…","proposed_roles":["sauvegarde"],"proposal_note":"pourquoi"}} · {"op":"update","type":"location","id":3,"data":{"proposed_roles":[…],"proposal_note":"…"}}.
- Claude ne peut PAS : confirmer un rôle, modifier \`roles\` ou le chemin, retirer un emplacement. Il propose ; l'utilisateur confirme dans l'onglet Emplacements.
- Une date de modification ou un commit récent ne prouvent ni la récence de tout le contenu, ni le fonctionnement. Croiser empreintes, Git, versions documentées.
- Ne jamais déplacer, fusionner, écraser ou supprimer des fichiers d'un emplacement.

## GitHub (lecture seule)
- Le contexte contient \`github\` si des dépôts sont associés : derniers commits, branches actives, PR ouvertes et récemment fusionnées, issues ouvertes, dernière release, état CI, liens avec la roadmap et \`signals\` (divergences à vérifier). Absent = aucun dépôt.
- POST /projects/{id}/github/sync → resynchronise (requêtes conditionnelles, peu coûteuses) et renvoie le résumé. GET /projects/{id}/github → données complètes.
- Relier : {"op":"create","type":"github_link","data":{"repo_id":1,"entity":"task","entity_id":12,"kind":"commit","ref":"a1b2c3d"}}. entity→kind : task→commit|pull|branch · feature→branch|pull|commit · issue→issue|pull|commit · phase→release|tag. Seul l'utilisateur retire un lien.
- **Un commit, une PR fusionnée ou une issue fermée ne prouvent pas qu'une tâche est terminée ni qu'une fonctionnalité est validée.** Ne jamais changer un statut sur cette seule base : vérifier (tests, exécution, lecture du code), puis déclarer avec \`evidence\`. Pour une fonctionnalité déjà \`validated\` ou un problème \`verified\`/\`closed\`, demander confirmation à l'utilisateur avant toute modification.
- GitHub n'est pas la source de vérité : un dépôt peut correspondre à plusieurs emplacements (\`location_ids\`), et les modifications locales non commitées comptent (\`locations[].git\`).
- Aucune écriture sur GitHub depuis Project Hub (pas de push, branche, PR, issue). Ne le faire par ailleurs que sur demande explicite de l'utilisateur.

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
  "to_verify":["…"], "risks":["…"],
  "locations":[{"path":"C:/…","name":"…","description":"…","proposed_roles":["…"],"proposal_note":"…"}] }}
  Tout élément déduit et non confirmé : "uncertain": true (préfixé « [À vérifier] »). Une fonctionnalité importée n'est jamais "validated".
`;
