import { useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useQuery, invalidate } from '../../lib/hooks';
import { PHASE_STATUS, TASK_STATUS, PRIORITY, taskTone, priorityTone, label } from '../../lib/status';
import { Status, Pill, Progress, Empty, ErrorState, Skeleton, useToast } from '../../components/ui';
import { EntityForm, FieldDef, opts, StatusSelect, Segmented } from '../../components/forms';

type View = 'timeline' | 'list' | 'kanban';
const VIEW_KEY = 'ph.roadmap.view';

export function Roadmap({ pid }: { pid: number }) {
  const ph = useQuery<any[]>(`/projects/${pid}/phases`);
  const tk = useQuery<any[]>(`/projects/${pid}/tasks`);
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'timeline');
  const [editTask, setEditTask] = useState<any | null>(null);
  const [editPhase, setEditPhase] = useState<any | null>(null);

  if (ph.error || tk.error) return <ErrorState error={(ph.error ?? tk.error)!} onRetry={() => { ph.reload(); tk.reload(); }} />;
  if (!ph.data || !tk.data) return <Skeleton />;
  const phases = ph.data, tasks = tk.data;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const ctx = { phases, tasks, byId, openTask: (t: any) => setEditTask(t), openPhase: (p: any) => setEditPhase(p) };
  const change = (v: View) => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <Segmented value={view} onChange={change} items={[['timeline', 'Phases'], ['list', 'Liste'], ['kanban', 'Kanban']]} />
        <div className="flex gap-2">
          <button className="btn" onClick={() => setEditPhase({})}>Nouvelle phase</button>
          <button className="btn btn-primary" onClick={() => setEditTask({ phase_id: phases.find((p) => p.status !== 'done')?.id ?? null })}>Nouvelle tâche</button>
        </div>
      </div>

      {!phases.length && !tasks.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="La roadmap est vide" action={<button className="btn btn-primary" onClick={() => setEditPhase({})}>Créer une première phase</button>}>
            Découpez le projet en phases (par exemple « Fondations », « Fonctionnalités principales », « Livraison »), puis ajoutez des tâches avec des critères de validation.
          </Empty>
        </div>
      ) : view === 'timeline' ? <Timeline {...ctx} /> : view === 'list' ? <List {...ctx} /> : <Kanban {...ctx} />}

      <TaskForm task={editTask} onClose={() => setEditTask(null)} pid={pid} phases={phases} tasks={tasks} />
      <PhaseForm phase={editPhase} onClose={() => setEditPhase(null)} pid={pid} phases={phases} />
    </div>
  );
}

type Ctx = { phases: any[]; tasks: any[]; byId: Map<number, any>; openTask: (t: any) => void; openPhase: (p: any) => void };

/* ── Vue Phases (timeline verticale) ── */
function Timeline({ phases, tasks, byId, openTask, openPhase }: Ctx) {
  const groups = [...phases.map((p) => ({ phase: p, items: tasks.filter((t) => t.phase_id === p.id) }))];
  const orphans = tasks.filter((t) => !t.phase_id);
  return (
    <ol className="relative">
      {groups.map(({ phase, items }, i) => {
        const done = items.filter((t) => t.status === 'done').length;
        const pct = items.length ? Math.round((done / items.length) * 100) : 0;
        const dep = phases.find((p) => p.id === phase.depends_on);
        const last = i === groups.length - 1 && !orphans.length;
        return (
          <li key={phase.id} className="relative pl-9 pb-8">
            {!last && <span className="absolute left-[9px] top-[22px] bottom-0 w-[2px]" style={{ background: phase.status === 'done' ? 'var(--ok)' : 'var(--line)' }} />}
            <PhaseMarker status={phase.status} />
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <button className="text-[15px] font-semibold hover:underline underline-offset-2 decoration-line-strong text-left" onClick={() => openPhase(phase)}>{phase.name}</button>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  <Status tone={taskTone[phase.status as keyof typeof taskTone]} hollow={phase.status === 'todo'}>{label(PHASE_STATUS, phase.status)}</Status>
                  {items.length > 0 && <Progress value={pct} width={80} tone={phase.status === 'done' ? 'ok' : 'accent'} />}
                  {dep && <span className="text-[12.5px] text-text-3">Après « {dep.name} »{dep.status !== 'done' && phase.status !== 'done' ? ' (non terminée)' : ''}</span>}
                </div>
                {phase.description && <p className="text-[13px] text-text-2 mt-1.5 max-w-[680px]">{phase.description}</p>}
              </div>
            </div>
            {phase.criteria && (
              <div className="mt-2.5 text-[12.5px] text-text-2 max-w-[680px]">
                <span className="text-text-3">Critères de validation : </span>{phase.criteria}
              </div>
            )}
            <TaskRows items={items} byId={byId} openTask={openTask} />
          </li>
        );
      })}
      {orphans.length > 0 && (
        <li className="relative pl-9 pb-4">
          <span className="absolute left-[3px] top-[5px] size-[14px] rounded-full border-2 border-dashed border-line-strong" />
          <div className="text-[15px] font-semibold text-text-2">Sans phase</div>
          <TaskRows items={orphans} byId={byId} openTask={openTask} />
        </li>
      )}
    </ol>
  );
}

function PhaseMarker({ status }: { status: string }) {
  const base = 'absolute left-[2px] top-[3px] size-[16px] rounded-full flex items-center justify-center';
  if (status === 'done') return <span className={base} style={{ background: 'var(--ok)' }}><svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 5.2l2 2 4-4.4" stroke="var(--surface)" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg></span>;
  if (status === 'in_progress') return <span className={base} style={{ boxShadow: 'inset 0 0 0 2px var(--accent)', background: 'var(--surface)' }}><span className="size-[6px] rounded-full bg-accent" /></span>;
  if (status === 'blocked') return <span className={base} style={{ background: 'var(--bad)' }} />;
  return <span className={base} style={{ boxShadow: 'inset 0 0 0 2px var(--line-strong)', background: 'var(--surface)' }} />;
}

function TaskRows({ items, byId, openTask }: { items: any[]; byId: Map<number, any>; openTask: (t: any) => void }) {
  if (!items.length) return <div className="mt-3 text-[12.5px] text-text-3">Aucune tâche dans cette phase.</div>;
  return (
    <ul className="mt-3 border border-line rounded-md bg-surface divide-y divide-line max-w-[880px]">
      {items.map((t) => <TaskRow key={t.id} t={t} byId={byId} openTask={openTask} />)}
    </ul>
  );
}

function TaskRow({ t, byId, openTask, showPhase }: { t: any; byId: Map<number, any>; openTask: (t: any) => void; showPhase?: string }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2 hover:bg-hover transition-colors">
      <StatusSelect value={t.status} options={TASK_STATUS} url={`/tasks/${t.id}`} tones={taskTone} />
      <button className="flex-1 min-w-0 text-left" onClick={() => openTask(t)}>
        <div className={`text-[13.5px] truncate ${t.status === 'done' ? 'text-text-3 line-through decoration-line-strong' : ''}`}>{t.title}</div>
        {(t.blocked_by.length > 0 || showPhase) && (
          <div className="text-[12px] truncate">
            {showPhase && <span className="text-text-3">{showPhase}</span>}
            {t.blocked_by.length > 0 && <span className="text-warn">{showPhase ? ' · ' : ''}Attend : {t.blocked_by.map((d: number) => byId.get(d)?.title).join(', ')}</span>}
          </div>
        )}
      </button>
      {t.criteria && <span className="text-[12px] whitespace-nowrap" style={{ color: t.criteria_met ? 'var(--ok)' : 'var(--text-3)' }} title={t.criteria}>{t.criteria_met ? 'Critères OK' : 'Critères à vérifier'}</span>}
      {t.estimate && <span className="num text-[12px] text-text-3">{t.estimate}</span>}
      {(t.priority === 'high' || t.priority === 'critical') && <Pill tone={priorityTone[t.priority as keyof typeof priorityTone]}>{label(PRIORITY, t.priority)}</Pill>}
    </li>
  );
}

/* ── Vue Liste ── */
function List({ phases, tasks, byId, openTask }: Ctx) {
  const [filter, setFilter] = useState<'open' | 'all' | 'blocked'>('open');
  const phaseName = (id: number | null) => phases.find((p) => p.id === id)?.name ?? 'Sans phase';
  const shown = tasks.filter((t) => filter === 'all' ? true : filter === 'blocked' ? t.status === 'blocked' || t.blocked_by.length : t.status !== 'done');
  const blockedN = tasks.filter((t) => t.status === 'blocked' || t.blocked_by.length).length;
  return (
    <div className="max-w-[980px]">
      <div className="mb-3">
        <Segmented value={filter} onChange={setFilter} items={[['open', 'À faire', tasks.filter((t) => t.status !== 'done').length], ['blocked', 'Bloquées', blockedN], ['all', 'Toutes', tasks.length]]} />
      </div>
      {shown.length ? (
        <ul className="border border-line rounded-md bg-surface divide-y divide-line">
          {shown.map((t) => <TaskRow key={t.id} t={t} byId={byId} openTask={openTask} showPhase={phaseName(t.phase_id)} />)}
        </ul>
      ) : <p className="text-[13px] text-text-3 py-6">Aucune tâche dans ce filtre.</p>}
    </div>
  );
}

/* ── Vue Kanban ── */
function Kanban({ tasks, byId, openTask, phases }: Ctx) {
  const toast = useToast();
  const [over, setOver] = useState<string | null>(null);
  const [phase, setPhase] = useState<string>('all');
  const shown = phase === 'all' ? tasks : tasks.filter((t) => String(t.phase_id ?? 'none') === phase);
  async function move(id: number, status: string) {
    const t = byId.get(id);
    if (!t || t.status === status) return;
    try { await api.patch(`/tasks/${id}`, { status }); toast(`« ${t.title} » : ${label(TASK_STATUS, status)}`); invalidate(); }
    catch (e: any) { toast(e.message, 'bad'); }
  }
  return (
    <div>
      {phases.length > 1 && (
        <select className="select !w-auto mb-3" value={phase} onChange={(e) => setPhase(e.target.value)} aria-label="Filtrer par phase">
          <option value="all">Toutes les phases</option>
          {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <div className="grid grid-cols-5 gap-3 max-[1100px]:grid-cols-[repeat(5,240px)] overflow-x-auto pb-2">
        {Object.entries(TASK_STATUS).map(([k, l]) => {
          const col = shown.filter((t) => t.status === k);
          return (
            <section key={k}
              onDragOver={(e) => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); move(Number(e.dataTransfer.getData('text/plain')), k); }}
              className={`rounded-md p-2 min-h-[240px] transition-colors ${over === k ? 'bg-accent-soft' : 'bg-sunken'}`}>
              <h3 className="flex items-center justify-between px-1 pb-2">
                <Status tone={taskTone[k as keyof typeof taskTone]} hollow={k === 'todo'}>{l}</Status>
                <span className="num text-[12px] text-text-3">{col.length}</span>
              </h3>
              <div className="space-y-1.5">
                {col.map((t) => (
                  <button key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(t.id))} onClick={() => openTask(t)}
                    className="w-full text-left bg-surface border border-line rounded-[5px] px-2.5 py-2 hover:border-line-strong cursor-grab active:cursor-grabbing">
                    <div className="text-[13px] leading-snug">{t.title}</div>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {(t.priority === 'high' || t.priority === 'critical') && <Pill tone={priorityTone[t.priority as keyof typeof priorityTone]}>{label(PRIORITY, t.priority)}</Pill>}
                      {t.blocked_by.length > 0 && <span className="text-[11.5px] text-warn">Attend {t.blocked_by.length} tâche(s)</span>}
                      {t.criteria && !t.criteria_met && t.status !== 'done' && <span className="text-[11.5px] text-text-3">Critères à vérifier</span>}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-[12px] text-text-3 mt-2">Glissez une carte pour changer son statut.</p>
    </div>
  );
}

/* ── Formulaires ── */
function TaskForm({ task, onClose, pid, phases, tasks }: { task: any | null; onClose: () => void; pid: number; phases: any[]; tasks: any[] }) {
  const isNew = !task?.id;
  const fields = useMemo<FieldDef[]>(() => [
    { key: 'title', label: 'Titre', type: 'text', placeholder: 'Ex. Ajouter le paiement par carte' },
    { key: 'description', label: 'Description', type: 'textarea', rows: 3 },
    { key: 'status', label: 'Statut', type: 'select', options: opts(TASK_STATUS), half: true },
    { key: 'priority', label: 'Priorité', type: 'select', options: opts(PRIORITY), half: true },
    { key: 'phase_id', label: 'Phase', type: 'select', options: [['', 'Sans phase'], ...phases.map((p): [string, string] => [String(p.id), p.name])], half: true },
    { key: 'estimate', label: 'Estimation', type: 'text', placeholder: 'Facultatif — ex. 2 h, 1 j', half: true },
    { key: 'criteria', label: 'Critères de validation', type: 'textarea', rows: 2, hint: 'Ce qui doit être vrai pour considérer la tâche terminée.' },
    { key: 'criteria_met', label: 'Critères satisfaits', type: 'checkbox', hint: 'Obligatoire pour passer la tâche à « Terminé » si des critères sont définis.' },
    { key: 'depends_on', label: 'Dépend de', type: 'multi', options: tasks.filter((t) => t.id !== task?.id).map((t): [number, string] => [t.id, t.title]) },
  ], [phases, tasks, task]);
  if (!task) return null;
  return (
    <EntityForm open onClose={onClose} title={isNew ? 'Nouvelle tâche' : 'Modifier la tâche'} fields={fields}
      initial={{ title: '', description: '', status: 'todo', priority: 'medium', estimate: '', criteria: '', criteria_met: false, depends_on: [], ...task, phase_id: task.phase_id == null ? '' : String(task.phase_id) }}
      url={isNew ? `/projects/${pid}/tasks` : `/tasks/${task.id}`} method={isNew ? 'post' : 'patch'}
      successText={isNew ? 'Tâche ajoutée' : 'Tâche mise à jour'}
      danger={isNew ? undefined : { label: 'Supprimer', url: `/tasks/${task.id}`, confirm: 'Supprimer cette tâche ?' }} />
  );
}

function PhaseForm({ phase, onClose, pid, phases }: { phase: any | null; onClose: () => void; pid: number; phases: any[] }) {
  if (!phase) return null;
  const isNew = !phase.id;
  return (
    <EntityForm open onClose={onClose} title={isNew ? 'Nouvelle phase' : 'Modifier la phase'}
      fields={[
        { key: 'name', label: 'Nom', type: 'text', placeholder: 'Ex. Fondations' },
        { key: 'description', label: 'Description', type: 'textarea', rows: 2 },
        { key: 'status', label: 'Statut', type: 'select', options: opts(PHASE_STATUS), half: true },
        { key: 'depends_on', label: 'Après la phase', type: 'select', options: [['', 'Aucune'], ...phases.filter((p) => p.id !== phase.id).map((p): [string, string] => [String(p.id), p.name])], half: true },
        { key: 'criteria', label: 'Critères de validation', type: 'textarea', rows: 2, hint: 'Ce qui doit être vrai pour clore la phase.' },
      ]}
      initial={{ name: '', description: '', status: 'todo', criteria: '', ...phase, depends_on: phase.depends_on == null ? '' : String(phase.depends_on), ...(isNew ? { position: phases.length + 1 } : {}) }}
      url={isNew ? `/projects/${pid}/phases` : `/phases/${phase.id}`} method={isNew ? 'post' : 'patch'}
      successText={isNew ? 'Phase créée' : 'Phase mise à jour'}
      danger={isNew ? undefined : { label: 'Supprimer', url: `/phases/${phase.id}`, confirm: 'Les tâches resteront, sans phase.' }} />
  );
}
