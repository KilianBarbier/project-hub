/** Mémorise (dans ce navigateur) que le guide de démarrage a été vu ou sauté. */
const KEY = 'project-hub.guide-vu';
export const guideSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
export const markGuideSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* navigation privée : tant pis */ } };
