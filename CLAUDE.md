# Project Hub — guide pour Claude

Outil local de suivi des projets de l'utilisateur (non technicien). Deux usages :
**A.** tu travailles sur un autre projet et tu mets à jour son suivi ici ;
**B.** tu modifies le code de Project Hub lui-même.

## A. Utiliser Project Hub depuis un autre projet

L'application doit tourner (`Project Hub.cmd` ou `npm start` dans ce dossier). API : `http://127.0.0.1:4317/api/ai`.
Référence complète (schémas, valeurs, exemples) : `GET /api/ai/help` (public) ou `server/ai-help.ts`.

```bash
TOKEN=$(cat C:/Users/PC/Documents/project-hub/data/token.txt)
H="Authorization: Bearer $TOKEN"
curl -s -H "$H" http://127.0.0.1:4317/api/ai/projects            # trouver le projet (champ path)
curl -s -H "$H" http://127.0.0.1:4317/api/ai/context/3           # contexte compact : lire ça d'abord
curl -s -H "$H" -H 'content-type: application/json' --data-binary @ops.json http://127.0.0.1:4317/api/ai/sync
```
Écrire le JSON dans un fichier (`--data-binary @fichier`) évite les problèmes de guillemets sous Windows.

### Déroulé d'une session
1. **Début** : `GET /projects`, retrouver le projet dont un des `paths` contient le dossier courant, puis `GET /context/{id}`. Ne pas relire le code entier pour savoir où on en est.
   - Traiter `location_actions` (si non vide) : vérifier les emplacements, signaler ceux devenus inaccessibles, proposer un rôle pour ceux non identifiés et **demander confirmation une seule fois**. Ne pas reposer la question pour un rôle déjà confirmé ou une proposition en attente.
   - Ne jamais choisir silencieusement une source principale : si aucun emplacement n'a de rôle confirmé, demander où travailler.
2. **Pendant** : travailler sur les `next_tasks`. Ne rien écrire tant que le travail n'est pas fait.
3. **Fin** : un seul `POST /sync` regroupant les statuts des tâches, les fonctionnalités, les problèmes trouvés et une `note` de résumé de session. Tester d'abord avec `"dry_run": true` si le lot est gros.

### Règles (l'API les impose aussi)
- Ne déclarer que ce qui a réellement été fait et vérifié. Ne jamais inventer de fonctionnalité terminée.
- `evidence` (la vérification réellement effectuée) est obligatoire pour : une fonctionnalité `tested`/`validated`, un problème `verified`/`closed`, une tâche `done` avec `criteria_met`, une maturité `validated`.
- « Implémentée » n'est pas « validée » : après avoir codé, mettre `implemented` ou `to_test`.
- Problème de sécurité : `fixed` → (vérification) → `verified` → `closed`.
- Interdit : déclarer `ready`/`released`, archiver, supprimer, accepter/refuser/planifier une demande, créer une phase directement. Les changements de structure de roadmap passent par `POST /proposals` (l'utilisateur valide dans l'interface).
- Pour les problèmes, remplir `plain` : une explication compréhensible par un non-spécialiste.

### Emplacements multiples
Un projet peut être réparti sur plusieurs dossiers (code, sauvegardes, corpus, outils…). Tout est en lecture seule : ne jamais déplacer, fusionner, écraser ni supprimer leurs fichiers.
- Proposer un rôle : op `update` type `location` avec `proposed_roles` + `proposal_note` (indices observés). L'utilisateur confirme dans l'onglet **Emplacements**.
- Comparer : `POST /projects/{id}/locations/compare` (SHA-256, fichiers absents/différents, Git). Les dates et les commits ne sont jamais une preuve suffisante de récence ni de fonctionnement : croiser empreintes, Git (y compris modifications non commitées) et versions documentées.
- Si un dossier pertinent n'est pas suivi, proposer de l'ajouter (op `create` type `location`, rôles seulement proposés).

### GitHub
Si le projet a des dépôts associés, le contexte contient `github` (commits récents, branches, PR, issues, release, CI, `signals`). Lecture seule.
- Relier un changement à la roadmap : op `create` type `github_link` (voir `/help`).
- Une PR fusionnée ou une issue fermée ne rend pas une tâche terminée ni une fonctionnalité validée : vérifier, puis déclarer avec `evidence`. Demander confirmation avant de toucher un statut déjà validé.
- GitHub n'est pas la source de vérité : tenir compte des modifications locales non commitées des emplacements.

### Demandes de chantier
L'utilisateur dépose des idées en texte libre. Pour les analyser : `GET /context/{id}` (champ `requests`), puis op `analysis` dans `/sync` (compréhension, faisabilité, intérêt, difficulté, dépendances, risques, impacts, conflits, mise en œuvre, intégration roadmap, `suggested_tasks`). La demande passe « À valider » ; c'est l'utilisateur qui l'accepte et la transforme en tâches.

### Importer un projet existant
1. Analyser le dossier : structure, technologies, fonctionnalités identifiables, modules, documentation, tests présents, problèmes apparents, parties incomplètes.
2. `POST /api/ai/proposals` avec `kind: "import"` (format dans `/help`), y compris `locations` si le projet est réparti sur plusieurs dossiers (rôles seulement proposés). Ce qui est déduit sans être confirmé porte `uncertain: true` ; les doutes vont dans `to_verify`. Aucune fonctionnalité importée n'est `validated` : utiliser `implemented`/`to_test` au mieux.
3. Dire à l'utilisateur d'ouvrir **Propositions** dans Project Hub pour valider l'import.

### Snippet à ajouter dans le CLAUDE.md d'un projet suivi
```
Ce projet est suivi dans Project Hub. En début de session, lire le contexte via l'API
(voir C:/Users/PC/Documents/project-hub/CLAUDE.md, section A). En fin de session, envoyer
un seul POST /api/ai/sync avec le travail réellement effectué.
```

## B. Développer Project Hub

- Cahier des charges : `docs/cahier-des-charges.md`. Avancement : `PROGRESS.md`. La V1 est livrée : ne pas ajouter de fonctionnalités hors périmètre sans demande explicite.
- Stack : React 19 + TypeScript + Tailwind v4 (Vite) · Express · SQLite via `node:sqlite` (Node ≥ 22.5, aucune dépendance native).
- `npm run dev` (UI :5173 + API :4317), `npm test` (tests d'intégration sur base temporaire), `npm run typecheck`, `npm run build` puis `npm start` (sert `dist/`).
- Serveur : `server/db.ts` (schéma, `tx` réentrant, `log` = historique), `server/crud.ts` (CRUD journalisé générique), `server/routes/entities.ts` (règles métier), `server/summary.ts` (santé, maturité, bloquants), `server/ai.ts` (API IA, sync, propositions, import), `server/backup.ts`.
- Interface : `src/styles.css` (tokens du design system), `src/components/ui.tsx` et `forms.tsx` (composants), `src/pages/`.
- Données : `data/project-hub.db` (+ `data/backups/`, `data/token.txt`), ignorées par git. `PH_DATA_DIR` et `PH_PORT` permettent d'utiliser une autre base ou un autre port (tests, démo).
- Sous Windows, arrêter les serveurs de dev par port (4317/5173) : `concurrently` laisse parfois des processus orphelins.
