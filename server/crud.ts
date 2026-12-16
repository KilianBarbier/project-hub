import { z } from 'zod';
import { all, get, run, log } from './db.ts';
import { notFound, HttpError } from './http.ts';

/**
 * Fabrique d'opérations CRUD journalisées pour une table rattachée à un projet.
 * `rules` permet d'imposer des règles métier avant écriture.
 */
export type EntityDef = {
  table: string;
  entity: string;            // nom dans l'historique
  noun: string;              // libellé FR : « Tâche »
  titleField: string;
  create: z.ZodObject<any>;
  update: z.ZodObject<any>;
  statusLabels?: Record<string, string>;
  rules?: (before: any | null, next: any) => void;
  orderBy?: string;
  touch?: boolean;           // colonne updated_at
  masc?: boolean;            // accord : « ajouté » / « modifié »
};

export function entity(def: EntityDef) {
  const { table, entity: ent, noun, titleField } = def;

  const one = (eid: number) => {
    const r = get(`SELECT * FROM ${table} WHERE id=?`, eid);
    if (!r) throw notFound(noun);
    return r;
  };

  return {
    def,
    one,
    list(pid: number) {
      return all(`SELECT * FROM ${table} WHERE project_id=? ORDER BY ${def.orderBy ?? 'id'}`, pid);
    },
    create(pid: number, input: any, actor = 'user') {
      const data = def.create.parse(input);
      if (!get('SELECT 1 FROM projects WHERE id=?', pid)) throw notFound('Projet');
      def.rules?.(null, data);
      const { reason, ...fields } = data as any;
      const cols = Object.keys(fields).filter((k) => fields[k] !== undefined);
      const r = run(
        `INSERT INTO ${table} (project_id${cols.map((c) => ',' + c).join('')}) VALUES (?${cols.map(() => ',?').join('')})`,
        pid, ...cols.map((c) => norm(fields[c])),
      );
      const eid = Number(r.lastInsertRowid);
      log({ project_id: pid, entity: ent, entity_id: eid, action: 'create', reason, actor, summary: `${noun} « ${fields[titleField]} » ${def.masc ? 'ajouté' : 'ajoutée'}` });
      return one(eid);
    },
    update(eid: number, input: any, actor = 'user') {
      const before = one(eid);
      const data = def.update.parse(input);
      const { reason, ...fields } = data as any;
      const merged = { ...before, ...strip(fields) };
      def.rules?.(before, merged);
      const cols = Object.keys(fields).filter((k) => fields[k] !== undefined && norm(fields[k]) !== before[k]);
      if (!cols.length) return before;
      run(
        `UPDATE ${table} SET ${cols.map((c) => `${c}=?`).join(',')}${def.touch !== false ? ", updated_at=datetime('now')" : ''} WHERE id=?`,
        ...cols.map((c) => norm(fields[c])), eid,
      );
      const name = merged[titleField];
      if (cols.includes('status') && def.statusLabels) {
        log({ project_id: before.project_id, entity: ent, entity_id: eid, action: 'status', reason, actor,
          summary: `${noun} « ${name} » : ${def.statusLabels[before.status] ?? before.status} → ${def.statusLabels[fields.status] ?? fields.status}` });
      }
      const other = cols.filter((c) => c !== 'status' && c !== 'position');
      if (other.length) {
        log({ project_id: before.project_id, entity: ent, entity_id: eid, action: other.includes('criteria') ? 'criteria' : 'update', reason, actor,
          summary: `${noun} « ${name} » ${def.masc ? 'modifié' : 'modifiée'} (${other.map(fr).join(', ')})` });
      }
      return one(eid);
    },
    remove(eid: number, actor = 'user') {
      const before = one(eid);
      run(`DELETE FROM ${table} WHERE id=?`, eid);
      log({ project_id: before.project_id, entity: ent, entity_id: eid, action: 'delete', actor, summary: `${noun} « ${before[titleField]} » ${def.masc ? 'supprimé' : 'supprimée'}` });
      return { ok: true };
    },
  };
}

const norm = (v: any) => (typeof v === 'boolean' ? (v ? 1 : 0) : v);
const strip = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, norm(v)]));

const FR: Record<string, string> = {
  title: 'titre', name: 'nom', description: 'description', priority: 'priorité', criteria: 'critères', criteria_met: 'critères satisfaits',
  phase_id: 'phase', estimate: 'estimation', notes: 'notes', category: 'catégorie', severity: 'gravité', kind: 'catégorie',
  solution: 'solution', module: 'module', plain: 'explication', feature_id: 'fonctionnalité', depends_on: 'dépendance', analysis: 'analyse',
};
const fr = (c: string) => FR[c] ?? c;

export const reject = (msg: string, details?: unknown) => { throw new HttpError(409, msg, details); };
