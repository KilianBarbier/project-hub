# Emplacements multiples

Un projet peut être réparti sur plusieurs dossiers (code, sauvegardes, corpus, outils…). Le contexte donne `locations` (chemin, `roles`, `role_state`, `status`, Git) et `location_actions` (ce qu'il faut faire ; vide = rien).

- **Tout est en lecture seule** : ne jamais déplacer, fusionner, écraser ni supprimer des fichiers d'un emplacement sans demande explicite de l'utilisateur.
- Travailler dans l'emplacement dont le rôle confirmé est la source principale. Aucun rôle confirmé : demander où travailler, ne pas choisir seul.
- Ne jamais supposer qu'un chemin relatif d'un autre emplacement est accessible depuis le dossier courant : utiliser les chemins absolus du contexte.
- `role_state: unidentified` → examiner le dossier et proposer : `{"op":"update","type":"location","id":3,"data":{"proposed_roles":["sauvegarde"],"proposal_note":"indices observés"}}`. Demander confirmation **une seule fois** ; `proposed` = déjà en attente, ne pas reproposer ; `confirmed` = ne plus poser la question.
- Seul l'utilisateur confirme un rôle, change un chemin ou retire un emplacement (le serveur refuse sinon).
- Dossier pertinent non suivi : `{"op":"create","type":"location","data":{"path":"C:/…","proposed_roles":["…"],"proposal_note":"…"}}`.
- Inaccessible : le signaler, ne pas le retirer.

## Commandes

- `ph.py check-locations` : accessibilité, Git (sans verrou), dernière modification.
- `ph.py compare 1 2 [--subpath src]` : inventaire, SHA-256 des fichiers communs, fichiers différents ou absents, Git. Lecture seule, rapport conservé dans Project Hub.

Une date de modification ou un commit récent ne prouvent ni la récence de tout le contenu ni le fonctionnement : croiser empreintes, Git (y compris modifications non commitées) et versions documentées.
