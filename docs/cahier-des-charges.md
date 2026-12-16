# PROJECT HUB
## Internal Project Management & Development Tracking System
**Cahier des charges fonctionnel et technique — Version 1.0**

---

# 1. OBJECTIF DU PROJET

Créer un outil interne permettant de centraliser le suivi de plusieurs projets logiciels développés avec l'assistance de Claude.

Le problème à résoudre est simple : un projet peut évoluer pendant plusieurs semaines ou plusieurs mois sans que son avancement réel, ses fonctionnalités terminées, ses problèmes restants ou les prochaines étapes soient clairement identifiés.

L'utilisateur ne dispose pas nécessairement des connaissances techniques nécessaires pour évaluer seul l'état d'avancement d'un projet.

Project Hub doit donc devenir un tableau de bord central permettant de répondre rapidement à ces questions :

- Où en est réellement mon projet ?
- Qu'est-ce qui fonctionne déjà ?
- Qu'est-ce qui reste à développer ?
- Qu'est-ce qui a été implémenté mais pas encore testé ?
- Quels sont les problèmes connus ?
- Quelles sont les prochaines étapes ?
- Qu'est-ce qui bloque l'avancement ?
- Le projet est-il réellement prêt à être publié ?
- Quelles idées ou améliorations ai-je mises de côté ?

L'application doit être compréhensible par un utilisateur non spécialiste, tout en proposant suffisamment de précision pour être exploitée directement par Claude Code.

**Principe fondamental : Project Hub doit permettre à l'utilisateur de piloter ses projets sans avoir à comprendre l'intégralité de leur architecture technique.**

---

# 2. DESIGN SYSTEM & EXIGENCES UI/UX

La qualité de l'interface est une exigence centrale du projet. Il ne s'agit pas de produire un dashboard générique assemblant des composants préfabriqués.

L'interface doit être conçue à partir de véritables principes d'ergonomie, de hiérarchie visuelle et de conception d'interfaces contemporaines.

## 2.1 Recherche préalable obligatoire

Avant de concevoir l'interface, effectuer une recherche sur les principes et références suivants :

**Fondamentaux UX :**
- Nielsen Norman Group : heuristiques d'utilisabilité, architecture de l'information, charge cognitive et progressive disclosure.
- Apple Human Interface Guidelines.
- Material Design.
- WCAG 2.2 et principes d'accessibilité.

**Références d'interfaces contemporaines :**
- Linear.
- Raycast.
- Vercel.
- Stripe.
- Notion.
- Attio.
- Supabase.

Étudier leurs véritables interfaces, leur organisation, leurs interactions, leur densité d'information et leurs choix ergonomiques.

Rechercher également les pratiques UI/UX contemporaines pertinentes en 2026 : interfaces sobres, densité maîtrisée, progressive disclosure, navigation orientée clavier, interfaces orientées décision, feedback immédiat et design systems cohérents.

Cette recherche doit guider les décisions de conception. Il ne s'agit pas de reproduire visuellement un produit existant.

## 2.2 Principes de conception

L'interface doit respecter les principes suivants :

- Hiérarchie visuelle immédiatement compréhensible.
- Réduction de la charge cognitive.
- Cohérence entre les différentes vues.
- Prévisibilité des interactions.
- Feedback clair après chaque action.
- Informations importantes visibles sans navigation excessive.
- Densité d'information maîtrisée.
- Accessibilité lorsque cela est applicable.
- Navigation simple et logique.
- États vides, chargements, erreurs et confirmations correctement conçus.

L'utilisateur doit pouvoir comprendre une information sans avoir à interpréter une multitude d'indicateurs techniques.

## 2.3 Direction artistique

Rechercher une interface sobre, élégante, fonctionnelle, précise et contemporaine.

Le design doit notamment comporter :

- Une typographie soigneusement sélectionnée.
- Une palette de couleurs limitée et cohérente.
- Des couleurs sémantiques utilisées uniquement lorsqu'elles apportent une information.
- Un système d'espacement régulier.
- Une grille et des alignements rigoureux.
- Des séparateurs subtils.
- Des états interactifs travaillés.
- Des graphiques informatifs, jamais décoratifs.
- Des transitions discrètes et utiles.
- Une bonne lisibilité en utilisation prolongée.

Le mode sombre et le mode clair peuvent être prévus si leur intégration ne compromet pas le délai de livraison.

## 2.4 Interdiction de l'AI slop

Éviter les recettes visuelles génériques trop souvent associées aux interfaces générées par IA :

- Dégradés violets ou bleus omniprésents.
- Glassmorphism gratuit.
- Ombres excessives.
- Coins arrondis systématiques.
- Cartes imbriquées dans d'autres cartes.
- Titres disproportionnés.
- Statistiques décoratives sans valeur opérationnelle.
- Graphiques artificiels.
- Badges colorés sur chaque élément.
- Animations distrayantes.
- Icônes utilisées uniquement pour remplir l'espace.
- Composants shadcn/ui laissés dans leur configuration par défaut.
- Apparence de template SaaS généré automatiquement.

Ne pas utiliser systématiquement des cartes pour organiser l'information. Les tableaux, listes, timelines, vues hiérarchiques et autres présentations peuvent être plus adaptées.

Le Bento Grid peut être utilisé lorsqu'il améliore réellement la compréhension ou l'organisation des informations.

## 2.5 Design system interne

Établir un petit système de conception avant de multiplier les composants :

- Couleurs et variables.
- Typographie.
- Espacements.
- Rayons et bordures.
- Boutons.
- Champs de saisie.
- Menus.
- Modales.
- Badges de statut.
- Tableaux.
- Composants de progression.

L'objectif est la cohérence, pas la création d'une architecture de design system disproportionnée.

## 2.6 UX orientée tâches réelles

L'interface doit faciliter en priorité les actions suivantes :

1. Comprendre l'état global des projets.
2. Identifier les éléments nécessitant une intervention.
3. Consulter l'avancement d'un projet.
4. Comprendre les prochaines étapes de développement.
5. Ajouter rapidement une demande de chantier.
6. Identifier les blocages.
7. Vérifier si un projet approche de sa finalisation.

Ne pas multiplier les fonctionnalités secondaires au détriment de ces usages.

## 2.7 Vérification visuelle obligatoire

Ne pas considérer une interface comme terminée simplement parce que le code compile.

Lancer réellement l'application et inspecter les écrans rendus.

Vérifier :
- Alignements et espacements.
- Hiérarchie visuelle.
- Cohérence des composants.
- Lisibilité.
- Comportement des menus et interactions.
- États vides et états d'erreur.
- Responsive desktop et tablette.
- Absence de débordements ou de problèmes de mise en page.

Corriger les défauts visuels constatés avant livraison.

**Exigence finale : privilégier une interface simple parfaitement exécutée plutôt qu'une interface spectaculaire mais incohérente. Le design doit servir le produit, pas l'inverse.**

---

# 3. DASHBOARD GLOBAL

Créer une page d'accueil présentant une vue synthétique de l'ensemble des projets.

Elle doit permettre de visualiser :

- Nombre total de projets.
- Projets en cours.
- Projets en pause.
- Projets terminés.
- Projets nécessitant une intervention.
- Progression globale des projets.
- Activité récente.
- Prochaines échéances ou étapes importantes.
- Demandes de chantier récemment ajoutées.

Chaque projet doit être représenté avec les informations essentielles :

- Nom.
- Description courte.
- Statut.
- Progression.
- Dernière activité.
- Indicateur de santé.
- Prochaine étape.

L'utilisateur doit pouvoir accéder directement à une fiche projet.

Ne pas confondre progression quantitative et maturité réelle. Un projet affichant 90 % d'avancement ne doit pas nécessairement être considéré comme presque prêt à publier.

---

# 4. GESTION DES PROJETS

Chaque projet dispose de sa propre fiche.

## 4.1 Informations générales

- Nom du projet.
- Description.
- Catégorie.
- Statut : En cours, En pause, Terminé, Archivé.
- Date de création.
- Dernière mise à jour.
- Version actuelle, si applicable.
- Objectif principal.
- Notes générales.

## 4.2 Vue d'ensemble

Afficher une synthèse compréhensible :

- État général.
- Progression.
- Fonctionnalités terminées.
- Fonctionnalités restantes.
- Bugs ouverts.
- Blocages.
- Prochaine étape.
- Niveau de maturité.
- Éventuels risques identifiés.

Les informations techniques doivent être traduites en explications compréhensibles lorsque cela est possible.

Exemple :

Au lieu de simplement afficher « Échec de validation du middleware JWT », afficher également une explication telle que « Le système de connexion ne vérifie pas encore correctement toutes les sessions utilisateur ».

---

# 5. ROADMAP VISUELLE

Créer une roadmap permettant de comprendre le développement du projet dans le temps.

Elle doit être suffisamment visuelle pour identifier immédiatement les étapes terminées, en cours et à venir.

## 5.1 Organisation

La roadmap est organisée en phases.

Chaque phase contient :
- Un nom.
- Une description.
- Un statut.
- Des tâches.
- Des critères de validation.
- Des dépendances éventuelles.
- Une progression.

Chaque tâche possède :
- Un titre.
- Une description.
- Un statut.
- Une priorité.
- Une estimation facultative.
- Des critères de validation.
- Des dépendances éventuelles.

## 5.2 Statuts

Utiliser des statuts explicites :

- À faire.
- En cours.
- En attente.
- Bloqué.
- Terminé.

Une tâche ne peut être considérée comme terminée que lorsque ses critères de validation sont satisfaits.

## 5.3 Vues

Prévoir des présentations adaptées :

- Timeline ou roadmap visuelle.
- Liste détaillée.
- Kanban.

Ne pas multiplier les vues si elles n'apportent pas de valeur réelle.

## 5.4 Dépendances

Permettre d'identifier les tâches qui dépendent d'autres tâches.

Une tâche bloquée par une dépendance non terminée doit être identifiable.

---

# 6. SUIVI DES FONCTIONNALITÉS

Créer un espace permettant de suivre précisément les fonctionnalités d'un projet.

Chaque fonctionnalité dispose de :

- Nom.
- Description.
- Catégorie.
- Priorité.
- Statut.
- Phase associée.
- Critères de validation.
- Notes.
- Historique.

Distinguer impérativement les états suivants :

- Non implémentée.
- En cours d'implémentation.
- Implémentée.
- À tester.
- Testée.
- Validée.
- Partiellement fonctionnelle.
- Défectueuse.

**Une fonctionnalité implémentée n'est pas automatiquement une fonctionnalité validée.**

Cette distinction est essentielle pour éviter de considérer un projet comme terminé alors que certaines fonctionnalités n'ont jamais été vérifiées.

---

# 7. BUGS, SÉCURITÉ ET DETTE TECHNIQUE

Prévoir un espace centralisé pour les problèmes identifiés.

Chaque entrée peut correspondre à :

- Un bug.
- Une vulnérabilité ou un problème de sécurité.
- Une dette technique.
- Un problème de performance.
- Un problème d'expérience utilisateur.
- Une anomalie à investiguer.

Informations associées :

- Titre.
- Description.
- Catégorie.
- Gravité.
- Priorité.
- Statut.
- Fonctionnalité ou module concerné.
- Solution envisagée.
- Notes techniques.

Statuts :
- Identifié.
- À analyser.
- En cours de résolution.
- Corrigé.
- Vérifié.
- Fermé.

Ne pas présenter un problème de sécurité comme résolu uniquement parce qu'une correction a été implémentée. Une vérification doit être effectuée.

---

# 8. DEMANDES DE CHANTIER

Créer un espace indépendant de la roadmap appelé **Demandes de chantier**.

Son objectif est de permettre à l'utilisateur de déposer rapidement une idée, une amélioration ou un besoin sans devoir immédiatement déterminer où il s'intègre dans le développement.

Il doit être possible de créer une demande en quelques secondes.

## 8.1 Création

Champs :

- Titre obligatoire.
- Description libre.
- Projet concerné.
- Catégorie facultative.
- Priorité facultative.

La description doit accepter du texte libre sans imposer de format technique.

Exemple :

« J'aimerais ajouter un système permettant aux utilisateurs de récupérer leur compte s'ils perdent l'accès à leur adresse e-mail. »

L'utilisateur n'a pas besoin de savoir comment cette fonctionnalité doit être développée.

## 8.2 Statuts

Chaque demande peut avoir les statuts suivants :

- Nouvelle.
- À analyser.
- À valider.
- Acceptée.
- Planifiée.
- En cours.
- Terminée.
- Refusée.

## 8.3 Analyse par Claude

Claude doit pouvoir consulter les demandes et produire une analyse structurée :

- Compréhension du besoin.
- Faisabilité.
- Intérêt pour le projet.
- Difficulté estimée.
- Dépendances.
- Risques.
- Impacts techniques.
- Éventuels conflits avec l'existant.
- Proposition de mise en œuvre.
- Proposition d'intégration dans la roadmap.

Claude peut recommander une priorité et une phase de développement.

## 8.4 Validation humaine obligatoire

Claude ne doit jamais intégrer automatiquement une demande à la roadmap.

Le processus doit être le suivant :

1. L'utilisateur crée une demande.
2. Claude peut l'analyser.
3. Claude propose une intégration éventuelle.
4. L'utilisateur accepte ou refuse.
5. Si elle est acceptée, la demande peut être transformée en tâche ou en ensemble de tâches dans la roadmap.
6. La demande initiale reste conservée et liée aux éléments créés.

L'historique de la demande doit rester consultable.

Une demande refusée ne doit pas être supprimée automatiquement.

---

# 9. MATURITÉ ET PRÉPARATION À LA PUBLICATION

Créer une vue permettant d'évaluer si un projet est réellement proche de sa publication.

Ne pas utiliser uniquement un pourcentage arbitraire.

Évaluer plusieurs dimensions :

- Fonctionnalités principales.
- Fonctionnalités secondaires.
- Tests fonctionnels.
- Gestion des erreurs.
- Sécurité.
- Authentification et gestion des utilisateurs, si applicable.
- Base de données et intégrité des données.
- Performance.
- Interface et expérience utilisateur.
- Documentation.
- Déploiement.
- Sauvegarde et récupération.

Chaque dimension doit pouvoir avoir un statut explicite :

- Non commencé.
- En cours.
- À vérifier.
- Validé.
- Non applicable.

Afficher une synthèse de maturité et les éléments qui empêchent une publication.

**Règle fondamentale : un projet ne doit jamais être déclaré prêt à publier si des critères bloquants restent ouverts ou non vérifiés.**

L'outil doit distinguer :
- Développement terminé.
- Vérifications en cours.
- Prêt pour une publication.
- Publié.

---

# 10. HISTORIQUE ET ACTIVITÉ

Conserver un historique des modifications importantes :

- Création et modification de projets.
- Changements de statut.
- Modifications de roadmap.
- Création et validation de demandes.
- Modifications des fonctionnalités.
- Bugs ouverts et résolus.
- Modifications des critères de validation.

Afficher une chronologie récente dans le dashboard et dans chaque fiche projet.

L'objectif est de comprendre ce qui a changé et pourquoi.

---

# 11. INTÉGRATION AVEC CLAUDE CODE

L'intégration avec Claude est une fonctionnalité essentielle.

Project Hub doit pouvoir être piloté directement depuis Claude Code, sans nécessiter de manipulation manuelle permanente dans l'interface.

L'outil doit exposer une API REST locale documentée, structurée et facile à utiliser.

## 11.1 API dédiée à l'IA

Prévoir des endpoints permettant notamment :

- De consulter les projets.
- De consulter l'état détaillé d'un projet.
- De récupérer sa roadmap.
- De consulter ses fonctionnalités.
- De consulter les bugs et problèmes.
- De consulter les demandes de chantier.
- De créer ou modifier des éléments.
- De mettre à jour les statuts.
- D'ajouter des notes.
- De créer des demandes de chantier.
- De proposer des changements de roadmap.

Exemples d'endpoints :

`GET /api/ai/projects`

`GET /api/ai/context/{projectId}`

`GET /api/ai/help`

`POST /api/ai/sync`

`POST /api/ai/requests`

`POST /api/ai/proposals`

Les noms définitifs peuvent être adaptés à l'architecture retenue.

## 11.2 Synchronisation compacte

Créer un endpoint dédié à la synchronisation avec Claude :

`POST /api/ai/sync`

Il doit permettre de transmettre un ensemble de modifications dans une seule requête.

Exemples :
- Mise à jour de plusieurs tâches.
- Validation de plusieurs fonctionnalités.
- Ajout de notes.
- Mise à jour de progression.
- Enregistrement de problèmes identifiés.

Prévoir des opérations groupées afin d'éviter une succession de requêtes inutiles.

## 11.3 Contexte optimisé

Claude doit pouvoir récupérer un résumé compact du projet.

Ce contexte doit inclure uniquement les informations utiles à son travail :

- Objectif du projet.
- État actuel.
- Phase en cours.
- Prochaines tâches.
- Fonctionnalités concernées.
- Problèmes ouverts.
- Demandes pertinentes.
- Dernières modifications importantes.

Ne pas transmettre systématiquement l'intégralité de la base de données.

L'objectif est de réduire au maximum la consommation de tokens.

## 11.4 Documentation destinée à Claude

Fournir une documentation courte et exploitable :

- Endpoints disponibles.
- Schémas JSON.
- Exemples de requêtes.
- Règles de synchronisation.
- Règles de validation.
- Gestion des erreurs.
- Opérations autorisées.

Prévoir un fichier de documentation à la racine du projet, par exemple `CLAUDE.md`, expliquant comment Claude doit utiliser Project Hub.

Claude doit pouvoir comprendre rapidement comment consulter et mettre à jour les données sans devoir analyser l'ensemble du code source.

## 11.5 Règles de fonctionnement

Claude peut :
- Lire les données.
- Analyser l'avancement.
- Proposer des modifications.
- Mettre à jour les informations correspondant à un travail réellement effectué.
- Enregistrer les résultats de tests.
- Signaler les problèmes rencontrés.

Claude ne doit pas :
- Inventer des fonctionnalités terminées.
- Déclarer une fonctionnalité validée sans vérification.
- Modifier arbitrairement la roadmap.
- Supprimer des demandes ou des historiques.
- Déclarer un projet prêt à publier sans satisfaire les critères bloquants.

Les changements structurants doivent être soumis à validation humaine lorsque cela est nécessaire.

---

# 12. INITIALISATION DE PROJETS EXISTANTS

L'outil doit pouvoir accueillir des projets déjà commencés.

Prévoir un processus d'initialisation assisté par Claude.

L'utilisateur fournit le chemin d'un projet existant.

Claude peut alors analyser :
- La structure des fichiers.
- Les technologies utilisées.
- Les fonctionnalités identifiables.
- Les modules existants.
- La documentation.
- Les tests présents.
- Les problèmes apparents.
- Les éléments qui semblent incomplets.

À partir de cette analyse, Claude propose une première organisation dans Project Hub.

Cette proposition peut contenir :
- Une description du projet.
- Les grandes phases.
- Les fonctionnalités identifiées.
- Les tâches restantes supposées.
- Les risques éventuels.
- Les points à vérifier.

**Aucune information inconnue ne doit être présentée comme un fait.**

Les éléments incertains doivent être explicitement marqués comme « À vérifier ».

L'importation doit être soumise à validation avant d'être enregistrée définitivement.

---

# 13. ARCHITECTURE TECHNIQUE

L'application doit rester simple, locale et peu coûteuse à maintenir.

## 13.1 Architecture indicative

Stack recommandée :

- Frontend : React + TypeScript.
- Styling : Tailwind CSS.
- Backend : Node.js.
- API : REST JSON.
- Base de données : SQLite.

Cette stack est indicative. Claude peut choisir une alternative plus simple si elle répond mieux aux besoins et permet une livraison plus rapide.

## 13.2 Fonctionnement

L'application doit pouvoir fonctionner localement sur la machine de l'utilisateur.

Aucun service IA externe ne doit être nécessaire.

Claude communique avec l'application via son API locale.

## 13.3 Données

Prévoir :
- Persistance locale.
- Sauvegarde de la base de données.
- Export des données.
- Import de sauvegardes.
- Gestion des erreurs.
- Protection contre les pertes de données accidentelles.

Ne pas introduire de système de stockage complexe inutile.

## 13.4 Sécurité

Même si l'application est initialement locale :

- Valider les données reçues par l'API.
- Éviter les accès non autorisés.
- Protéger les opérations sensibles.
- Ne pas exposer l'API sans mécanisme de protection adapté.
- Ne pas stocker de secrets en clair.
- Prévoir une séparation claire entre les données et les opérations autorisées.

---

# 14. MODULARITÉ ET ÉVOLUTIVITÉ

L'application doit être suffisamment modulaire pour permettre l'ajout de fonctionnalités futures sans réécriture complète.

Cependant, ne pas anticiper des besoins hypothétiques.

Privilégier :
- Des modules fonctionnels clairement séparés.
- Des composants réutilisables.
- Une API cohérente.
- Des structures de données compréhensibles.
- Une architecture facile à modifier.

Les fonctionnalités futures non indispensables doivent rester dans une liste d'idées ou un backlog.

Ne pas construire une architecture de plugins, un système d'extensions ou une infrastructure complexe pour des besoins qui ne sont pas encore établis.

---

# 15. LIVRABLES DE LA VERSION 1.0

La première version doit contenir :

1. Une application fonctionnelle et utilisable.
2. Un dashboard global.
3. La gestion des projets.
4. Les fiches projet.
5. La roadmap visuelle.
6. Le suivi des fonctionnalités.
7. Le suivi des bugs et problèmes.
8. Les demandes de chantier.
9. L'évaluation de maturité.
10. L'historique des modifications.
11. Une API exploitable par Claude Code.
12. Un système de synchronisation compact.
13. La documentation d'intégration Claude.
14. La possibilité d'initialiser un projet existant.
15. Un système de sauvegarde et de restauration.

La qualité de réalisation de ces fonctionnalités est prioritaire sur l'ajout de fonctionnalités secondaires.

---

# 16. CONTRAINTE ABSOLUE : ÉVITER UN PROJET SANS FIN

Project Hub est un outil destiné à faire gagner du temps sur les autres projets.

Son développement ne doit pas devenir un projet interminable.

La V1 doit être réalisable en **2 à 3 sessions de travail maximum**, dans des conditions normales de développement avec Claude Code.

## 16.1 Périmètre strict

Limiter le développement à trois grandes phases :

**Phase 1 — Fondations**
- Initialisation du projet.
- Architecture.
- Base de données.
- Design system.
- Dashboard.
- Gestion des projets.

**Phase 2 — Fonctionnalités principales**
- Roadmap.
- Fonctionnalités.
- Bugs et problèmes.
- Demandes de chantier.
- Maturité et publication.
- Historique.

**Phase 3 — Intégration et livraison**
- API Claude.
- Synchronisation.
- Initialisation de projets existants.
- Tests.
- Vérification UI/UX.
- Documentation.
- Sauvegarde et restauration.

## 16.2 Fonctionnalités explicitement reportées

Ne pas développer dans la V1 :

- Système multi-utilisateur.
- Collaboration en temps réel.
- Synchronisation cloud.
- Application mobile.
- Plugins.
- Agent IA autonome.
- Notifications complexes.
- Intégration GitHub avancée.
- Automatisations élaborées.
- Analytics avancés.
- Fonctionnalités non nécessaires au fonctionnement principal.

Ces idées peuvent être conservées dans un backlog futur.

## 16.3 Règle de livraison

Une fois les fonctionnalités essentielles implémentées, les tests principaux réussis et les défauts bloquants corrigés, la V1 doit être considérée comme terminée.

Ne pas inventer de nouvelles phases de développement.

Ne pas proposer systématiquement de nouvelles fonctionnalités.

Ne pas transformer chaque amélioration esthétique en chantier supplémentaire.

**La priorité est de livrer un outil réellement utilisable, pas de construire l'outil de gestion de projet ultime.**

---

# 17. MÉTHODE DE TRAVAIL IMPOSÉE À CLAUDE

Au démarrage :

1. Examiner l'environnement de développement.
2. Vérifier les outils et dépendances disponibles.
3. Identifier les contraintes réelles.
4. Choisir l'architecture la plus simple adaptée au besoin.
5. Définir un plan court correspondant aux trois phases.
6. Commencer immédiatement le développement.

Ne pas poser de questions techniques inutiles à l'utilisateur.

Lorsque plusieurs choix techniques sont possibles, choisir la solution la plus simple, maintenable et adaptée au périmètre.

Pendant le développement :

- Travailler par fonctionnalités complètes.
- Tester les fonctionnalités réellement implémentées.
- Mettre à jour l'avancement.
- Éviter les refactorisations non nécessaires.
- Ne pas réécrire des éléments fonctionnels sans raison.
- Conserver une documentation concise.
- Signaler clairement les problèmes qui nécessitent une décision utilisateur.

À la fin de chaque session :

- Indiquer ce qui est terminé.
- Indiquer ce qui reste à faire.
- Identifier les éventuels blocages.
- Mettre à jour le suivi du projet.
- Préparer un résumé compact pour la session suivante.

---

# 18. CRITÈRES D'ACCEPTATION FINAUX

La V1 est considérée comme livrée lorsque :

- L'application démarre correctement.
- Les données sont persistantes.
- Les projets peuvent être créés, modifiés et archivés.
- Le dashboard présente des informations cohérentes.
- La roadmap permet de suivre les phases et les tâches.
- Les fonctionnalités disposent de statuts distincts.
- Les bugs et problèmes peuvent être suivis.
- Les demandes de chantier peuvent être créées, analysées et validées.
- Les demandes acceptées peuvent être reliées à la roadmap.
- La maturité d'un projet est compréhensible.
- Les critères bloquants empêchent une déclaration prématurée de publication.
- L'historique conserve les modifications importantes.
- Claude Code peut consulter et mettre à jour les informations via l'API.
- La synchronisation ne nécessite pas une multitude de requêtes.
- Un projet existant peut être analysé et importé avec validation.
- Les données peuvent être sauvegardées et restaurées.
- L'interface a été testée visuellement et fonctionnellement.
- La documentation permet à Claude de comprendre rapidement comment utiliser l'outil.

---

# INSTRUCTION FINALE

Construis Project Hub comme un véritable outil interne de pilotage de projets logiciels.

L'utilisateur doit pouvoir comprendre l'état de ses projets sans devoir interpréter du code ou des informations techniques complexes.

Claude doit pouvoir exploiter l'outil directement, avec un minimum de consommation de tokens et sans avoir à relire inutilement l'intégralité des projets.

L'interface doit être particulièrement soignée, cohérente et agréable à utiliser. La simplicité fonctionnelle, la qualité ergonomique et la fiabilité des données sont prioritaires.

Respecte strictement le périmètre de la V1 et la limite de 2 à 3 sessions de développement.

**Ne cherche pas à construire davantage que ce qui est demandé. Construis correctement ce qui est demandé, teste-le, puis livre-le.**