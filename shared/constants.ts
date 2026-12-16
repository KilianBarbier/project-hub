// Statuts et libellés partagés entre l'API et l'interface.
export const PROJECT_STATUS = {
  active: 'En cours',
  paused: 'En pause',
  done: 'Terminé',
  archived: 'Archivé',
} as const;

export const RELEASE_STAGE = {
  development: 'En développement',
  dev_complete: 'Développement terminé',
  verifying: 'Vérifications en cours',
  ready: 'Prêt pour publication',
  released: 'Publié',
} as const;

export const TASK_STATUS = {
  todo: 'À faire',
  in_progress: 'En cours',
  waiting: 'En attente',
  blocked: 'Bloqué',
  done: 'Terminé',
} as const;

export const PHASE_STATUS = TASK_STATUS;

export const PRIORITY = {
  low: 'Basse',
  medium: 'Moyenne',
  high: 'Haute',
  critical: 'Critique',
} as const;

export const FEATURE_STATUS = {
  not_started: 'Non implémentée',
  in_progress: "En cours d'implémentation",
  implemented: 'Implémentée',
  to_test: 'À tester',
  tested: 'Testée',
  validated: 'Validée',
  partial: 'Partiellement fonctionnelle',
  broken: 'Défectueuse',
} as const;

export const ISSUE_KIND = {
  bug: 'Bug',
  security: 'Sécurité',
  debt: 'Dette technique',
  performance: 'Performance',
  ux: 'Expérience utilisateur',
  investigate: 'À investiguer',
} as const;

export const ISSUE_STATUS = {
  identified: 'Identifié',
  to_analyze: 'À analyser',
  fixing: 'En cours de résolution',
  fixed: 'Corrigé',
  verified: 'Vérifié',
  closed: 'Fermé',
} as const;

export const SEVERITY = {
  minor: 'Mineure',
  moderate: 'Modérée',
  major: 'Majeure',
  critical: 'Critique',
} as const;

export const REQUEST_STATUS = {
  new: 'Nouvelle',
  to_analyze: 'À analyser',
  to_validate: 'À valider',
  accepted: 'Acceptée',
  planned: 'Planifiée',
  in_progress: 'En cours',
  done: 'Terminée',
  rejected: 'Refusée',
} as const;

export const MATURITY_STATUS = {
  not_started: 'Non commencé',
  in_progress: 'En cours',
  to_verify: 'À vérifier',
  validated: 'Validé',
  na: 'Non applicable',
} as const;

export const MATURITY_DIMENSIONS = [
  { key: 'core_features', label: 'Fonctionnalités principales', blocking: true },
  { key: 'secondary_features', label: 'Fonctionnalités secondaires', blocking: false },
  { key: 'functional_tests', label: 'Tests fonctionnels', blocking: true },
  { key: 'error_handling', label: 'Gestion des erreurs', blocking: true },
  { key: 'security', label: 'Sécurité', blocking: true },
  { key: 'auth', label: 'Authentification et utilisateurs', blocking: true },
  { key: 'data', label: 'Base de données et intégrité', blocking: true },
  { key: 'performance', label: 'Performance', blocking: false },
  { key: 'ux', label: 'Interface et expérience utilisateur', blocking: false },
  { key: 'docs', label: 'Documentation', blocking: false },
  { key: 'deployment', label: 'Déploiement', blocking: true },
  { key: 'backup', label: 'Sauvegarde et récupération', blocking: true },
] as const;

export type Labels = Record<string, string>;
export const keys = <T extends Labels>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
