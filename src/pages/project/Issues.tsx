import { useState } from 'react';
import { useQuery } from '../../lib/hooks';
import { ago } from '../../lib/format';
import { ISSUE_KIND, ISSUE_STATUS, SEVERITY, PRIORITY, issueTone, severityTone, label } from '../../lib/status';
import { Pill, Empty, ErrorState, Skeleton } from '../../components/ui';
import { EntityForm, opts, StatusSelect, Segmented } from '../../components/forms';

const OPEN = ['identified', 'to_analyze', 'fixing', 'fixed'];

export function Issues({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any[]>(`/projects/${pid}/issues`);
  const { data: features } = useQuery<any[]>(`/projects/${pid}/features`);
  const [filter, setFilter] = useState<'open' | 'security' | 'all'>('open');
  const [kind, setKind] = useState('');
  const [edit, setEdit] = useState<any | null>(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const open = data.filter((i) => OPEN.includes(i.status));
  let shown = filter === 'open' ? open : filter === 'security' ? data.filter((i) => i.kind === 'security') : data;
  if (kind) shown = shown.filter((i) => i.kind === kind);
  const fixedUnverified = data.filter((i) => i.status === 'fixed').length;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <Segmented value={filter} onChange={setFilter} items={[['open', 'Ouverts', open.length], ['security', 'Sécurité', data.filter((i) => i.kind === 'security').length], ['all', 'Tous', data.length]]} />
          <select className="select !w-auto !h-[30px]" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Catégorie">
            <option value="">Toutes catégories</option>
            {Object.entries(ISSUE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <button className="btn btn-primary" onClick={() => setEdit({})}>Signaler un problème</button>
      </div>
      {fixedUnverified > 0 && filter !== 'all' && (
        <p className="text-[13px] text-text-2 mb-3">{fixedUnverified} problème(s) corrigé(s) mais pas encore vérifié(s). Une correction n'est considérée comme acquise qu'après vérification.</p>
      )}

      {!data.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="Aucun problème signalé" action={<button className="btn" onClick={() => setEdit({})}>Signaler un problème</button>}>
            Bugs, failles de sécurité, lenteurs, dette technique ou points d'ergonomie : tout ce qui doit être corrigé avant de publier.
          </Empty>
        </div>
      ) : shown.length ? (
        <ul className="border border-line rounded-md bg-surface divide-y divide-line">
          {shown.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-4 py-3 hover:bg-hover transition-colors">
              <span className="mt-[7px] size-[7px] rounded-full shrink-0" style={{ background: `var(--${{ muted: 'text-3', neutral: 'text-2' }[severityTone[i.severity as keyof typeof severityTone] as string] ?? severityTone[i.severity as keyof typeof severityTone]})` }} title={`Gravité : ${label(SEVERITY, i.severity)}`} />
              <button className="flex-1 min-w-0 text-left" onClick={() => setEdit(i)}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[13.5px] font-medium ${['verified', 'closed'].includes(i.status) ? 'text-text-3' : ''}`}>{i.title}</span>
                  {i.kind === 'security' && <Pill tone="bad">Sécurité</Pill>}
                </div>
                {i.plain && <div className="text-[13px] text-text-2 mt-0.5">{i.plain}</div>}
                <div className="text-[12px] text-text-3 mt-0.5">{label(ISSUE_KIND, i.kind)} · Gravité {label(SEVERITY, i.severity).toLowerCase()}{i.module ? ` · ${i.module}` : ''} · {ago(i.created_at)}</div>
              </button>
              <StatusSelect value={i.status} options={ISSUE_STATUS} url={`/issues/${i.id}`} tones={issueTone} />
            </li>
          ))}
        </ul>
      ) : <p className="text-[13px] text-text-3 py-6">Aucun problème dans ce filtre.</p>}

      {edit && (
        <EntityForm open onClose={() => setEdit(null)} title={edit.id ? 'Modifier le problème' : 'Signaler un problème'}
          fields={[
            { key: 'title', label: 'Titre', type: 'text', placeholder: 'Ex. Échec de validation du middleware JWT' },
            { key: 'plain', label: 'En clair', type: 'text', placeholder: 'Ex. La connexion ne vérifie pas encore correctement toutes les sessions', hint: 'Explication compréhensible sans connaissances techniques.' },
            { key: 'kind', label: 'Catégorie', type: 'select', options: opts(ISSUE_KIND), half: true },
            { key: 'severity', label: 'Gravité', type: 'select', options: opts(SEVERITY), half: true },
            { key: 'status', label: 'Statut', type: 'select', options: opts(ISSUE_STATUS), half: true },
            { key: 'priority', label: 'Priorité', type: 'select', options: opts(PRIORITY), half: true },
            { key: 'feature_id', label: 'Fonctionnalité concernée', type: 'select', half: true, options: [['', 'Aucune'], ...(features ?? []).map((f): [string, string] => [String(f.id), f.name])] },
            { key: 'module', label: 'Module', type: 'text', half: true, placeholder: 'Facultatif' },
            { key: 'description', label: 'Description', type: 'textarea', rows: 3 },
            { key: 'solution', label: 'Solution envisagée', type: 'textarea', rows: 2 },
            { key: 'notes', label: 'Notes techniques', type: 'textarea', rows: 2 },
          ]}
          initial={{ title: '', plain: '', kind: 'bug', severity: 'moderate', status: 'identified', priority: 'medium', module: '', description: '', solution: '', notes: '', ...edit, feature_id: edit.feature_id == null ? '' : String(edit.feature_id) }}
          url={edit.id ? `/issues/${edit.id}` : `/projects/${pid}/issues`} method={edit.id ? 'patch' : 'post'}
          successText={edit.id ? 'Problème mis à jour' : 'Problème signalé'}
          danger={edit.id ? { label: 'Supprimer', url: `/issues/${edit.id}`, confirm: 'Supprimer définitivement ?' } : undefined} />
      )}
    </div>
  );
}
