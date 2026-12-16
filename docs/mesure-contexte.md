# Mesure du contexte — mémoire externe (16/12/2026)

Mesures réelles, en octets (≈ 4 octets par token pour du français). Base : Project Hub importé dans une base de test à partir de `data/import-project-hub.json` (5 phases, 13 fonctionnalités, 7 informations en mémoire). Serveur de test, port 4321.

| Ce que l'agent charge au démarrage | Octets |
|---|---|
| Lecture « classique » : CLAUDE.md + PROGRESS.md + cahier des charges + README | 34 477 |
| Skill 1.0 : SKILL.md | 5 768 |
| Skill 1.1 : SKILL.md | 3 451 (−40 %) |
| `context` complet (ancien comportement par défaut) | 6 771 |
| `context` compact (nouveau défaut) | 1 463 (−78 %) |
| Pour comparaison : contexte complet de SparkZ (mesuré à l'audit) | 11 425 |

Démarrage de session avec le skill : SKILL.md + contexte compact = **4 914 octets**, contre 12 539 avec le skill 1.0 (−61 %) et 34 477 avec la lecture classique des documents (−86 %).

Retrouver une décision : `recall "pourquoi sqlite"` renvoie la décision et sa raison en **256 octets** et une requête, au lieu de chercher dans le cahier des charges (27 398 octets) ou dans l'historique git.

Ce qui n'a **pas** été mesuré : la qualité du travail d'un agent sur une vraie session, le nombre de fichiers source qu'il évite de relire, et le comportement avec des centaines d'informations en mémoire. Les références (`references/*.md`, 14,7 Ko au total) ne sont lues qu'à la demande et ne sont pas comptées au démarrage.
