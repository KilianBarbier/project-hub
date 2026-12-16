# Spécificités Claude Code

## Installation
Le skill s'installe depuis Project Hub : **Données et intégration → Intégration Claude Code → Installer**. Il est copié dans `~/.claude/skills/project-hub/` (ou `$CLAUDE_CONFIG_DIR/skills/project-hub/`). Aucune configuration de jeton : `ph.py` lit `~/.project-hub/discovery.json`, écrit par Project Hub à chaque démarrage.

Si le skill est absent alors qu'un projet semble suivi (CLAUDE.md qui mentionne Project Hub) : le signaler à l'utilisateur et indiquer ce chemin d'installation.

## Ligne à mettre dans le CLAUDE.md d'un projet suivi
```
Ce projet est suivi dans Project Hub : utiliser le skill project-hub (début de session : contexte ; fin de session : une synchro avec le travail réellement fait et vérifié).
```
Proposer de l'ajouter, ne pas modifier le CLAUDE.md d'un projet sans accord.

## Personnalisation
Les fichiers de ce dossier peuvent être modifiés : Project Hub détecte les modifications et ne les écrase pas lors d'une mise à jour sans demander.
