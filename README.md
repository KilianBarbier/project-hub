<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme-img/logo_white.svg">
  <img alt="Kabé" src="docs/readme-img/logo_black.svg" width="200">
</picture>

# Project Hub

### Savoir à tout moment où en est chaque projet, et reprendre le travail sans tout relire.

Un tableau de bord local pour suivre l'avancement **réel** de projets logiciels développés avec Claude Code : ce qui est codé, ce qui est testé, ce que vous avez validé.

![Statut](https://img.shields.io/badge/statut-Beta%201.0.0--beta.1-d1531f)
![Type](https://img.shields.io/badge/type-app%20web%20locale-0078d4)
![Stack](https://img.shields.io/badge/stack-React%2019%20%C2%B7%20Express%20%C2%B7%20SQLite-555)
![Node](https://img.shields.io/badge/Node-%E2%89%A5%2022.5-2e7d32)
![GitHub](https://img.shields.io/badge/GitHub-lecture%20seule-24292f)

[Démarrage rapide](#démarrage-rapide) · [Ce qu'on y trouve](#ce-quon-y-trouve) · [Avec Claude Code](#avec-claude-code) · [Assistant](#assistant) · [GitHub](#github) · [Données](#vos-données) · [Sécurité](#sécurité) · [Développer](#développer) · [FAQ](#questions-fréquentes)

<br>

<img src="docs/readme-img/home.png" alt="Accueil de Project Hub : avancement global, fonctionnalités à vérifier, problèmes ouverts, prochaine action et cartes projet" width="860">

</div>

---

## En bref

| | |
|---|---|
| <img src="docs/readme-icons/layout-dashboard.svg" width="18" align="top"> **Vue d'ensemble** | Tous vos projets sur un écran : avancement, fonctionnalités à vérifier, problèmes ouverts et la prochaine action à faire. |
| <img src="docs/readme-icons/list-checks.svg" width="18" align="top"> **Suivi complet** | Phases, tâches avec dépendances, fonctionnalités, problèmes, demandes, maturité avant publication, historique de chaque changement. |
| <img src="docs/readme-icons/badge-check.svg" width="18" align="top"> **Codé ≠ terminé** | Une fonctionnalité passe par *codée → à tester → testée → validée*. « Testée » exige une preuve ; « validée », c'est vous seul. |
| <img src="docs/readme-icons/brain-circuit.svg" width="18" align="top"> **Mémoire des agents** | Décisions et leurs raisons, connaissances, sessions passées : Claude retrouve le contexte au lieu de relire tout le code. |
| <img src="docs/readme-icons/git-branch.svg" width="18" align="top"> **GitHub en lecture seule** | Dépôts, commits, issues, PR et README affichés dans la fiche du projet. Aucune écriture sur GitHub. |
| <img src="docs/readme-icons/hard-drive.svg" width="18" align="top"> **Local d'abord** | Une base SQLite sur votre machine, sauvegardée chaque jour. Rien ne part ailleurs, sauf si vous activez l'[assistant en ligne](#assistant). |

---

## Démarrage rapide (Beta)

1. Installez [Node.js](https://nodejs.org) (version « LTS », 22.5 ou plus récente). C'est la seule chose à installer.
2. Double-cliquez sur **`Project Hub.cmd`**. Au tout premier lancement, il installe ses composants et prépare l'interface (une minute environ, connexion internet nécessaire).
3. Le navigateur s'ouvre sur **http://127.0.0.1:4317**. Un **guide de démarrage** vous explique les notions, vous aide à créer ou importer votre premier projet et à relier Claude. Vous pouvez le passer et le rouvrir via **Guide de démarrage** dans la barre latérale.

Gardez la fenêtre noire ouverte tant que vous utilisez Project Hub ; la fermer arrête l'application. Relancer `Project Hub.cmd` alors qu'il tourne déjà rouvre simplement le navigateur.

En ligne de commande : `npm install && npm run build && npm start`.

### Mises à jour

Project Hub vérifie au démarrage, puis toutes les heures, si une nouvelle version a été publiée sur le dépôt Git. Une bannière apparaît ; un clic sur **Mettre à jour** télécharge la version, sauvegarde vos données, reconstruit l'interface et relance l'application. Rien n'est installé sans votre clic. Il faut pour cela que le dossier ait été récupéré avec `git clone` et que `git` soit installé. Si vous avez modifié des fichiers à la main, la mise à jour automatique est bloquée (faites un `git pull` vous-même).

### Beta : ce qu'il faut savoir

- Le numéro de version est affiché en bas de la barre latérale et dans **Données et intégration → À propos**.
- Vos données (`data/`) ne sont jamais dans le dépôt ni touchées par une mise à jour. Chaque sauvegarde est relue et vérifiée dès sa création.
- Un défaut, une phrase peu claire ? Notez-le : c'est le but de la Beta.

---

## Ce qu'on y trouve

### La fiche projet

<img src="docs/readme-img/projet.png" alt="Fiche projet : phases avec leur avancement, résumé en une phrase, liste Maintenant et colonne de chiffres clés" width="860">

Elle se lit comme un rapport :

- **Phases** : où en est chacune, et laquelle est en cours ;
- **Maintenant** : les tâches de la phase en cours, la prochaine signalée ;
- **À vérifier par toi** : les fonctionnalités codées qui attendent votre validation ;
- **Avant de publier** : les critères bloquants encore ouverts ;
- une colonne de chiffres clés et l'activité récente.

Les onglets donnent le détail :

| Onglet | Contenu |
|---|---|
| **Roadmap** | Phases, liste ou Kanban (glisser-déposer), dépendances entre tâches. |
| **Fonctionnalités** | Statut de chacune, filtre « jamais vérifiées », historique des changements. |
| **Problèmes** | Bugs, sécurité, dette, performance ; chacun expliqué en clair. |
| **Demandes** | Vos idées et demandes ; Claude les analyse, vous les acceptez et elles deviennent des tâches. |
| **Mémoire** | Décisions, connaissances, sessions ; *Vérifié*, *Supposé* ou *À trancher*. |
| **Maturité** | Les étapes jusqu'à la publication et ce qui bloque encore. |
| **Emplacements** | Les dossiers d'un même projet (code, prototype, documentation…) et leur rôle. |
| **GitHub** | Dépôts liés, activité, issues et PR. |
| **Historique** | Chaque changement, avec son auteur : vous ou Claude. |

L'icône à gauche des onglets ouvre le **README** du dépôt GitHub, en mode *Lecture* ou *Éditeur* (aperçu en direct).

### Raccourcis

| Touche | Action |
|---|---|
| <kbd>N</kbd> | Nouveau projet |
| <kbd>D</kbd> | Nouvelle demande, depuis n'importe quel écran |
| <kbd>G</kbd> | Retour à la vue d'ensemble |
| <kbd>A</kbd> | Ouvrir ou fermer l'assistant |

Le thème clair ou sombre suit celui du système.

---

## Avec Claude Code

Project Hub sert de **mémoire de projet** aux agents. Installez le skill depuis **Données et intégration → Intégration Claude Code → Installer**. Ensuite, dans n'importe quel projet suivi, Claude :

1. **ouvre la session** avec un contexte court : état, travail en cours, blocages, décisions récentes ;
2. **consulte la mémoire** avant de trancher : « pourquoi a-t-on choisi ça ? », « déjà vu ce bug ? » ;
3. **déclare en fin de session** ce qu'il a réellement fait et vérifié, en un seul envoi.

<details>
<summary><b>Les règles que le serveur impose aux agents</b></summary>

- Une fonctionnalité ne passe en « testée » qu'avec une **preuve** : ce qui a réellement été exécuté et observé.
- Un agent **ne valide rien**. Il ne supprime, n'archive ni ne publie rien, ne crée pas de phase et n'accepte pas de demande : il **propose**, vous acceptez dans l'interface.
- Une information validée ne se modifie pas en silence : la contradiction est signalée.
- Une déduction reste marquée comme telle ; elle ne devient jamais un fait vérifié toute seule.
- Une session interrompue est détectée au lancement suivant, et l'agent propose de régulariser.
- Hors ligne, les écritures attendent dans une file et partent à la reconnexion.

</details>

<details>
<summary><b>L'API, pour les curieux</b></summary>

Tout passe par `http://127.0.0.1:4317/api/ai/*`, avec un jeton local généré au premier lancement (`data/token.txt`). La référence complète est publique : `GET /api/ai/help`.

```powershell
py "$HOME\.claude\skills\project-hub\scripts\ph.py" context --start --goal "Ajouter l'export CSV"
py "$HOME\.claude\skills\project-hub\scripts\ph.py" recall "pagination"
py "$HOME\.claude\skills\project-hub\scripts\ph.py" sync fin.json --end --summary "…"
```

</details>

---

## Assistant

Une « secrétaire » intégrée à l'interface (bouton **Assistant**, touche <kbd>A</kbd>) : elle répond à partir du hub, enregistre vos demandes mises au propre et dépose leur analyse avec des tâches suggérées, sans utiliser votre quota Claude. Elle fonctionne avec l'API Google Gemini et son palier gratuit.

**Mise en route** : créez une clé sur [Google AI Studio](https://aistudio.google.com/apikey), collez-la dans **Données et intégration → Assistant**, puis cochez les projets à partager.

- **Ce qui sort du PC** : vos messages, et ce que l'assistant lit dans les projets cochés (aucun par défaut). Ce qui ressemble à un secret est masqué avant l'envoi.
- **Ce qu'il peut écrire** : créer une demande et l'analyser. Il ne valide, n'accepte, ne planifie et ne supprime rien. Comme pour les agents, une demande analysée passe en « à valider ».
- **La clé** est chiffrée sur votre machine et n'est jamais réaffichée ni journalisée.
- **Conditions Google** ([texte](https://aistudio.google.com/docs/terms)) : usage professionnel, 18 ans ou plus. Proposer l'outil à d'autres utilisateurs dans l'Espace économique européen, en Suisse ou au Royaume-Uni impose l'offre payante. Les limites gratuites sont affichées dans [AI Studio](https://aistudio.google.com/rate-limit) et peuvent changer.

---

## GitHub

Dans **Données et intégration → GitHub**, collez un jeton *fine-grained* avec les permissions **en lecture seule** (Contents, Issues, Pull requests, Actions ; Metadata est ajouté d'office). Le jeton est chiffré (DPAPI sous Windows, AES-256 ailleurs) et n'est jamais affiché ensuite.

Project Hub lit les dépôts, l'activité, les issues, les PR et le README, images des dépôts privés comprises. Il **n'écrit jamais** sur GitHub. Le bouton *Enregistrer sur GitHub* de l'éditeur de README copie le texte et ouvre l'éditeur de GitHub : c'est vous qui enregistrez.

---

## Vos données

Tout est dans le dossier `data/`, sur votre machine :

| Fichier | Rôle |
|---|---|
| `project-hub.db` | La base (SQLite). |
| `backups/` | Une sauvegarde automatique par jour, plus celles que vous faites à la main. |
| `token.txt` | Le jeton local des agents. Ne le partagez pas. |

Dans **Données et intégration** : sauvegarder, restaurer (une sauvegarde de l'état actuel est faite avant, et l'intégrité est contrôlée), télécharger, exporter en JSON.

`data/` est ignoré par git : vos données ne partent jamais dans le dépôt.

---

## Sécurité

- Le serveur n'écoute que sur **127.0.0.1** et vérifie les en-têtes `Host` et `Origin` : une page web ouverte dans votre navigateur ne peut pas l'atteindre.
- L'API des agents exige le jeton local ; il n'apparaît jamais dans les journaux.
- La mémoire refuse tout ce qui ressemble à un secret (jetons, clés d'API, clés privées).
- Le jeton GitHub et la clé de l'assistant sont chiffrés : DPAPI lié à votre session sous Windows, AES-256-GCM avec une clé locale ailleurs.

---

## Développer

```powershell
npm install
npm run dev        # interface sur :5173, API sur :4317, rechargement à chaud
npm test           # tests d'intégration sur une base temporaire
npm run typecheck
npm run build      # puis npm start pour servir dist/
```

**Stack** : React 19, TypeScript, Tailwind v4 (Vite) · Express 5 · SQLite intégré à Node (`node:sqlite`) · icônes [Lucide](https://lucide.dev).

<details>
<summary><b>Organisation du code</b></summary>

| Dossier | Contenu |
|---|---|
| `server/` | API, schéma et migrations (`db.ts`), règles métier (`routes/entities.ts`), synthèse et santé (`summary.ts`), API des agents (`ai.ts`), mémoire (`memory.ts`), GitHub (`github.ts`), sauvegardes. |
| `src/` | Interface : `pages/`, `components/`, design system dans `styles.css`. |
| `skill/project-hub/` | Le skill Claude Code : `SKILL.md`, `scripts/ph.py` (sans dépendance), `references/`. |
| `tests/` | Tests d'intégration. |
| `docs/` | Cahier des charges, mesures. |

`PH_DATA_DIR` et `PH_PORT` lancent une instance sur une autre base ou un autre port, pratique pour une démo ou des essais.

</details>

---

## Questions fréquentes

<details>
<summary><b>Pourquoi tant de fonctionnalités « à vérifier » ?</b></summary>

C'est voulu. Un agent peut marquer une fonctionnalité « testée » avec une preuve, mais seule votre validation la rend « validée ». La liste « à vérifier » est ce qui attend votre coup d'œil.

</details>

<details>
<summary><b>Je peux l'utiliser sans Claude ?</b></summary>

Oui. Tout se fait aussi à la main dans l'interface. Claude ne fait que la tenir à jour pour vous.

</details>

<details>
<summary><b>Un projet est réparti dans plusieurs dossiers.</b></summary>

Onglet **Emplacements** : ajoutez chaque dossier. Claude propose un rôle pour chacun (code principal, prototype, documentation…), et vous le confirmez.

</details>

<details>
<summary><b>J'ai cassé quelque chose dans mes données.</b></summary>

**Données et intégration → Sauvegardes → Restaurer.** L'état actuel est sauvegardé avant la restauration : vous pouvez revenir en arrière.

</details>

---

## Documentation

- [Cahier des charges](docs/cahier-des-charges.md)
- [Avancement](PROGRESS.md)
- [Mesure du contexte économisé](docs/mesure-contexte.md)
- [Guide pour Claude](CLAUDE.md)

<div align="center">
<br>
<sub>Un outil <b>Kabé</b> · fait avec Claude Code</sub>
</div>
