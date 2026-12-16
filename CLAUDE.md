# Project Hub — guide pour Claude

Outil local de suivi des projets de l'utilisateur (non technicien). Deux usages :
**A.** tu travailles sur un autre projet et tu mets à jour son suivi ici ;
**B.** tu modifies le code de Project Hub lui-même.

## A. Utiliser Project Hub depuis un projet suivi

Utiliser le skill **project-hub** (source de référence : `skill/project-hub/SKILL.md`, installé dans `~/.claude/skills/project-hub/`). Il gère la découverte du serveur, le jeton, le contexte de début de session, la reprise après interruption et la synchronisation de fin de session.

Si le skill n'est pas disponible : le signaler à l'utilisateur et lui indiquer de l'installer depuis Project Hub → **Données et intégration → Intégration Claude Code → Installer**. En attendant, la référence de l'API est publique : `GET http://127.0.0.1:4317/api/ai/help`.

## B. Développer Project Hub

- Cahier des charges : `docs/cahier-des-charges.md`. Avancement : `PROGRESS.md`. La V1 est livrée : ne pas ajouter de fonctionnalités hors périmètre sans demande explicite.
- Stack : React 19 + TypeScript + Tailwind v4 (Vite) · Express · SQLite via `node:sqlite` (Node ≥ 22.5, aucune dépendance native).
- `npm run dev` (UI :5173 + API :4317), `npm test` (tests d'intégration sur base temporaire), `npm run typecheck`, `npm run build` puis `npm start` (sert `dist/`).
- Skill : `skill/project-hub/` (SKILL.md, `scripts/ph.py` sans dépendance, `references/`). Après modification, augmenter `metadata.version` dans SKILL.md (et `CLIENT_VERSION` de ph.py) ; `API_VERSION` (`server/version.ts`) seulement si le contrat `/api/ai` change de façon incompatible. Installation : `server/skill.ts`. Découverte : `server/discovery.ts` (`~/.project-hub/discovery.json`, jamais écrit quand `PH_DATA_DIR` est défini, sauf avec `PH_DISCOVERY`). Sessions et reprise : `server/sessions.ts`. Mémoire (décisions, connaissances, provenance, recherche) : `server/memory.ts`.
- Serveur : `server/db.ts` (schéma, `tx` réentrant, `log` = historique), `server/crud.ts` (CRUD journalisé générique), `server/routes/entities.ts` (règles métier), `server/summary.ts` (santé, maturité, bloquants), `server/ai.ts` (API IA, sync, propositions, import), `server/backup.ts`.
- Interface : `src/styles.css` (tokens du design system), `src/components/ui.tsx` et `forms.tsx` (composants), `src/pages/`.
- Données : `data/project-hub.db` (+ `data/backups/`, `data/token.txt`), ignorées par git. `PH_DATA_DIR` et `PH_PORT` permettent d'utiliser une autre base ou un autre port (tests, démo).
- Sous Windows, arrêter les serveurs de dev par port (4317/5173) : `concurrently` laisse parfois des processus orphelins.
