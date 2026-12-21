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

## Phase 3 — Intégration et livraison ✅ (session 1, 16/12/2026)
- API Claude `/api/ai/*` (jeton dans `data/token.txt`) : `help`, `projects`, `context/{id}` (compact), `projects/{id}/{ressource}`, `sync` (lot transactionnel, références `$ref`, `dry_run`), `requests`, `proposals`.
- Règles IA imposées par le serveur : `evidence` obligatoire pour toute validation · pas de ready/released, archivage, suppression, décision sur les demandes, création de phase directe.
- Propositions avec validation humaine (roadmap, import de projet existant ; éléments incertains marqués « [À vérifier] »).
- Sauvegardes : automatique quotidienne, manuelle, restauration (avec sauvegarde préalable et contrôle d'intégrité), téléchargement, export JSON.
- UI : pages Propositions, Données et intégration, dialogue « Importer un projet existant ».
- `CLAUDE.md`, `README.md`, lanceur `Project Hub.cmd`. Police système (aucune ressource externe).
- `npm test` : 12 tests d'intégration verts. Vérification visuelle du flux import → fiche projet et de la page sauvegardes.

## V1 livrée
Backlog (non prévu en V1) : application de bureau (Tauri), raccourci Ctrl+K, édition en masse.

## Mémoire externe des agents (16/12/2026)
- Table `memory` (décisions avec raisons, connaissances, contexte projet), provenance (`user`/`code`/`inference`/`test`), confiance, preuves, contradictions conservées, remplacement tracé ; recherche plein texte FTS5 insensible aux accents. Migration réversible (`scripts/memory-down.mts`, sauvegarde automatique avant migration).
- Contexte compact (`/context/{id}?compact=1`, défaut du skill), rappel ciblé (`recall`), sessions structurées (objectif, fait, reste, prochaine action), qualité (doublons, contradictions, informations anciennes ou non vérifiées).
- Skill 1.1.0 : SKILL.md réduit à 3,4 Ko, commandes `recall` / `remember` / `show` / `flush`, file d'attente hors ligne.
- Interface : onglet **Mémoire** (recherche, filtres, Vérifié / Supposé / À trancher, détail avec provenance et évolution, valider / invalider / corriger / supprimer, sessions).
- Mesures : `docs/mesure-contexte.md`. `npm test` : 68/68.
- Import de Project Hub dans sa propre base prêt : `data/import-project-hub.json` (à soumettre après redémarrage).

## Beta 1.0.0-beta.1 (21/12/2026)
- Guide de démarrage (5 étapes, sautable, relançable depuis la barre latérale, Réglages et l'état vide) : ouverture automatique si base vide.
- Numéro de version Beta (barre latérale, À propos) · mise à jour depuis Git (`server/update.ts`, bannière, sauvegarde préalable) — ajout hors cahier des charges, demandé par l'utilisateur.
- Sauvegardes relues et vérifiées à la création ; test de restauration d'un fichier corrompu.
- `Project Hub.cmd` : contrôle de Node, détection d'une instance déjà lancée, messages clairs.
- Retrait d'un chemin personnel codé en dur dans le dialogue d'import.

## Lancer
`npm run dev` → http://localhost:5173 (API sur 127.0.0.1:4317). Données dans `data/project-hub.db`.
