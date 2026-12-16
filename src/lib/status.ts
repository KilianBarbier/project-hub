import {
  PROJECT_STATUS, TASK_STATUS, FEATURE_STATUS, ISSUE_STATUS, REQUEST_STATUS, MATURITY_STATUS, RELEASE_STAGE, SEVERITY, PRIORITY, ISSUE_KIND,
} from '../../shared/constants';
export * from '../../shared/constants';

type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad' | 'muted';

export const projectTone: Record<keyof typeof PROJECT_STATUS, Tone> = { active: 'accent', paused: 'muted', done: 'ok', archived: 'muted' };
export const taskTone: Record<keyof typeof TASK_STATUS, Tone> = { todo: 'muted', in_progress: 'accent', waiting: 'warn', blocked: 'bad', done: 'ok' };
export const featureTone: Record<keyof typeof FEATURE_STATUS, Tone> = {
  not_started: 'muted', in_progress: 'accent', implemented: 'warn', to_test: 'warn', tested: 'neutral', validated: 'ok', partial: 'warn', broken: 'bad',
};
export const issueTone: Record<keyof typeof ISSUE_STATUS, Tone> = { identified: 'bad', to_analyze: 'warn', fixing: 'accent', fixed: 'neutral', verified: 'ok', closed: 'muted' };
export const requestTone: Record<keyof typeof REQUEST_STATUS, Tone> = {
  new: 'accent', to_analyze: 'warn', to_validate: 'warn', accepted: 'ok', planned: 'ok', in_progress: 'accent', done: 'muted', rejected: 'muted',
};
export const maturityTone: Record<keyof typeof MATURITY_STATUS, Tone> = { not_started: 'muted', in_progress: 'accent', to_verify: 'warn', validated: 'ok', na: 'muted' };
export const releaseTone: Record<keyof typeof RELEASE_STAGE, Tone> = { development: 'neutral', dev_complete: 'neutral', verifying: 'warn', ready: 'ok', released: 'ok' };
export const severityTone: Record<keyof typeof SEVERITY, Tone> = { minor: 'muted', moderate: 'neutral', major: 'warn', critical: 'bad' };
export const priorityTone: Record<keyof typeof PRIORITY, Tone> = { low: 'muted', medium: 'neutral', high: 'warn', critical: 'bad' };

export const HEALTH = {
  good: { label: 'Sain', tone: 'ok' as Tone },
  watch: { label: 'À surveiller', tone: 'warn' as Tone },
  attention: { label: 'Intervention requise', tone: 'bad' as Tone },
  idle: { label: 'Inactif', tone: 'muted' as Tone },
};

export const label = (map: Record<string, string>, k: string) => map[k] ?? k;
export { ISSUE_KIND };
