# Demandes de chantier

L'utilisateur dépose des idées en texte libre (champ `requests` du contexte ; `new` / `to_analyze` à traiter).

1. Lire la demande et le code concerné.
2. Envoyer une op `analysis` :
```json
{ "op": "analysis", "id": 7, "data": {
  "understanding": "Ce que l'utilisateur veut, reformulé",
  "feasibility": "…", "value": "…", "difficulty": "faible|moyenne|élevée",
  "dependencies": "…", "risks": "…", "impacts": "…", "conflicts": "…",
  "implementation": "Étapes concrètes", "roadmap": "Phase où l'intégrer",
  "suggested_priority": "high",
  "suggested_tasks": [{ "title": "…", "priority": "high" }] } }
```
3. La demande passe « À valider ». **L'utilisateur** l'accepte, la planifie ou la refuse ; ne jamais le faire à sa place.

Consigner une idée de l'utilisateur au fil de la conversation : `ph.py request "Titre" --description "…"`.
