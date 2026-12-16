# Project Hub — avancement

## Phase 1 — Fondations ✅ (session 1, 16/12/2026)
- Stack : React 19 + TypeScript + Tailwind v4 (Vite) · Node 26 + Express · SQLite intégré (`node:sqlite`, aucune dépendance native).
- Schéma complet créé d'emblée (projets, phases, tâches + dépendances, fonctionnalités, problèmes, demandes, maturité, propositions, activité).
- Calcul de synthèse (`server/summary.ts`) : progression, santé, signaux, prochaine étape, maturité et critères bloquants.
- Règle : passage en « Prêt pour publication » / « Publié » refusé (409) tant qu'un critère bloquant est ouvert.
- API : `/api/projects` (CRUD, archivage, suppression protégée), `/api/projects/:id/activity`, `/api/dashboard`.
- Sécurité locale : écoute sur 127.0.0.1 uniquement, Host/Origin vérifiés.
- UI : design system (`src/styles.css`, `src/components/ui.tsx`), clair/sombre automatique, dashboard, fiche projet (vue d'ensemble, notes, historique), création/modification/pause/archivage, raccourcis N / G.
- Vérifié visuellement (1024 px et 1440 px, clair et sombre) sur des données de démonstration.

## Phase 2 — Fonctionnalités principales (à faire)
Roadmap (timeline, liste, kanban, dépendances) · Fonctionnalités · Problèmes · Demandes de chantier · Maturité (édition) · onglets correspondants dans la fiche.

## Phase 3 — Intégration et livraison (à faire)
API `/api/ai/*` avec jeton · `POST /api/ai/sync` · contexte compact · propositions + validation humaine · import de projet existant · sauvegarde/restauration/export · CLAUDE.md · tests.

## Lancer
`npm run dev` → http://localhost:5173 (API sur 127.0.0.1:4317). Données dans `data/project-hub.db`.
