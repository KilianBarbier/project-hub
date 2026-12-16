# Preuves (`evidence`)

Une preuve décrit **ce qui a été exécuté ou observé pendant cette session** (ou un résultat vérifiable : log, rapport CI, sortie de commande). Elle doit permettre à quelqu'un d'autre de refaire la vérification.

## Ce qui compte comme preuve

| Statut visé | Preuve adaptée |
|---|---|
| fonctionnalité `tested` | Tests automatiques lancés (commande + résultat : « npm test : 42/42 ») couvrant la fonctionnalité, ou essai manuel décrit (étapes, cas limites, résultat observé). |
| fonctionnalité `validated` | Comme `tested`, sur le cas d'usage réel et ses cas d'erreur ; idéalement confirmé par l'utilisateur. En cas de doute : `tested` et laisser l'utilisateur valider. |
| tâche `done` + `criteria_met` | Chaque critère de la tâche, avec la façon dont il a été vérifié. |
| problème `fixed` | Pas de preuve exigée, mais citer le correctif (fichier, fonction, commit). |
| problème `verified` / `closed` | Reproduction du scénario d'origine **après** correctif, résultat observé. Sécurité : `fixed` → `verified` → `closed`, jamais directement fermé. |
| maturité `validated` | Ce qui a été contrôlé pour la dimension (ex. « sauvegarde puis restauration testées sur une copie »). |

Éléments utiles à citer : fichiers et fonctions modifiés, commande lancée et sa sortie résumée, résultat de compilation, capture ou vérification manuelle décrite, commit ou PR (`github_link`).

## Ce qui n'est PAS une preuve

- « Le code est écrit », « devrait marcher », « logiquement correct ».
- Une compilation réussie seule (preuve de compilation, pas de fonctionnement).
- Un commit, une PR fusionnée ou une issue GitHub fermée seuls.
- Un test non lancé dans cette session, sauf résultat vérifiable (rapport CI de ce commit, log daté) — et le dire : « CI du commit a1b2c3d verte ».
- Des notes ou souvenirs non vérifiables : les citer comme tels (« d'après les notes de l'utilisateur ») et ne pas monter au-dessus de `implemented`/`to_test` sans accord de l'utilisateur.

## Règles

- Ne jamais inventer une preuve ni arrondir un résultat (« 41/42 » n'est pas « tests OK »).
- Un test échoué ou non lancé : le dire, statut `to_test` ou `broken`.
- Si la preuve manque, ne pas forcer : `implemented` / `to_test`, et une tâche « Tester … ».
- Statut déjà `validated` ou `verified` : demander à l'utilisateur avant de le changer.
