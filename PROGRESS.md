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

## Phase 2 — Fonctionnalités principales ✅ (session 1, 16/12/2026)
- API générique journalisée (`server/crud.ts`) + `server/routes/entities.ts` : phases, tâches (+ dépendances, détection de cycle), fonctionnalités (+ historique), problèmes, demandes (analyse, conversion en tâches liées, jamais supprimées), maturité.
- Règles : tâche « Terminé » refusée si critères non satisfaits · problème de sécurité fermé seulement après « Vérifié » · projet « Prêt » redescendu en « Vérifications » si un critère bloquant est rouvert.
- UI : onglets Roadmap (Phases / Liste / Kanban glisser-déposer), Fonctionnalités (filtres « non vérifiées »…), Problèmes (explication « en clair »), Demandes (ajout rapide, analyse de Claude, « Accepter et planifier »), Maturité (étapes de publication, critères bloquants).
- Demande rapide depuis n'importe où (touche D) · navigation compacte sur tablette · rafraîchissement auto (focus + 15 s) pour voir les mises à jour faites par Claude.
- Serveur tolérant aux corps JSON en Windows-1252 (curl sous Windows).
- Vérifié visuellement : 1440 px clair, tablette sombre, flux demande → tâches de bout en bout.

## Phase 3 — Intégration et livraison (à faire)
API `/api/ai/*` avec jeton · `POST /api/ai/sync` · contexte compact · propositions + validation humaine · import de projet existant · sauvegarde/restauration/export · CLAUDE.md · tests.

## Lancer
`npm run dev` → http://localhost:5173 (API sur 127.0.0.1:4317). Données dans `data/project-hub.db`.
