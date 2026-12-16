// Retour arrière de la migration « mémoire » : sauvegarde, puis retire uniquement la table memory et ses index.
// Usage : npx tsx scripts/memory-down.mts   (PH_DATA_DIR pour une autre base). Les colonnes ajoutées à agent_sessions
// sont conservées (inoffensives) sauf avec --sessions.
import { db, MEMORY_DOWN, MEMORY_SESSION_COLS } from '../server/db.ts';
import { createBackup } from '../server/backup.ts';
const b = createBackup('avant-retrait-memoire');
db.exec(MEMORY_DOWN);
if (process.argv.includes('--sessions')) for (const c of MEMORY_SESSION_COLS) { try { db.exec(`ALTER TABLE agent_sessions DROP COLUMN ${c}`); } catch { /* absente */ } }
console.log(`Mémoire retirée. Sauvegarde préalable : ${b.name}`);
