import { readFileSync } from 'node:fs';
/** Version de l'application (package.json) et de l'API IA. Augmenter API_VERSION si le contrat de /api/ai change de façon incompatible. */
export const APP_VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const API_VERSION = 2;
