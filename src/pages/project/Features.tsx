import { useState } from 'react';
import { useQuery } from '../../lib/hooks';
import { ago } from '../../lib/format';
import { FEATURE_STATUS, PRIORITY, featureTone, priorityTone, label } from '../../lib/status';
import { Pill, Empty, ErrorState, Skeleton } from '../../components/ui';
import { EntityForm, opts, StatusSelect, Segmented } from '../../components/forms';
import { ActivityList } from '../../components/ActivityList';

type F = 'all' | 'unverified' | 'problem' | 'validated' | 'todo';
const GROUP: Record<F, string[] | null> = {
  all: null, todo: ['not_started', 'in_progress'], unverified: ['implemented', 'to_test', 'tested'], problem: ['partial', 'broken'], validated: ['validated'],
};

export function Features({ pid }: { pid: number }) {
  const { data, error, reload } = useQuery<any[]>(`/projects/${pid}/features`);
  const { data: phases } = useQuery<any[]>(`/projects/${pid}/phases`);
  const [filter, setFilter] = useState<F>('all');
  const [edit, setEdit] = useState<any | null>(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const n = (f: F) => (GROUP[f] ? data.filter((x) => GROUP[f]!.includes(x.status)).length : data.length);
  const shown = GROUP[filter] ? data.filter((x) => GROUP[filter]!.includes(x.status)) : data;
  const phaseName = (id: number | null) => phases?.find((p) => p.id === id)?.name;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <Segmented value={filter} onChange={setFilter} items={[
          ['all', 'Toutes', n('all')], ['todo', 'À développer', n('todo')], ['unverified', 'Non vérifiées', n('unverified')],
          ['problem', 'Avec problèmes', n('problem')], ['validated', 'Validées', n('validated')],
        ]} />
        <button className="btn btn-primary" onClick={() => setEdit({})}>Nouvelle fonctionnalité</button>
      </div>
      {filter === 'unverified' && n('unverified') > 0 && (
        <p className="text-[13px] text-text-2 mb-3">Ces fonctionnalités ont été développées mais personne n'a encore confirmé qu'elles fonctionnent comme prévu.</p>
      )}

      {!data.length ? (
        <div className="border border-line rounded-md bg-surface">
          <Empty title="Aucune fonctionnalité suivie" action={<button className="btn btn-primary" onClick={() => setEdit({})}>Ajouter une fonctionnalité</button>}>
            Listez ce que le produit doit savoir faire. Chaque fonctionnalité passe de « Non implémentée » à « Validée » : implémentée ne veut pas dire vérifiée.
          </Empty>
        </div>
      ) : shown.length ? (
        <div className="border border-line rounded-md bg-surface overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="text-[12px] text-text-3 border-b border-line">
                <th className="font-medium px-4 py-2">Fonctionnalité</th>
                <th className="font-medium px-3 py-2 w-[220px]">Statut</th>
                <th className="font-medium px-3 py-2 w-[100px]">Priorité</th>
                <th className="font-medium px-3 py-2 w-[180px]">Phase</th>
                <th className="font-medium px-4 py-2 w-[120px] text-right">Mise à jour</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((f) => (
                <tr key={f.id} className="hover:bg-hover transition-colors">
                  <td className="px-4 py-2.5">
                    <button className="text-left" onClick={() => setEdit(f)}>
                      <div className="font-medium text-[13.5px] hover:underline underline-offset-2 decoration-line-strong">{f.name}</div>
                      {(f.description || f.category) && <div className="text-[12.5px] text-text-3 line-clamp-1">{[f.category, f.description].filter(Boolean).join(' · ')}</div>}
                    </button>
                  </td>
                  <td className="px-3 py-2.5"><StatusSelect value={f.status} options={FEATURE_STATUS} url={`/features/${f.id}`} tones={featureTone} /></td>
                  <td className="px-3 py-2.5"><Pill tone={priorityTone[f.priority as keyof typeof priorityTone]}>{label(PRIORITY, f.priority)}</Pill></td>
                  <td className="px-3 py-2.5 text-[13px] text-text-2 truncate">{phaseName(f.phase_id) ?? <span className="text-text-3">—</span>}</td>
                  <td className="px-4 py-2.5 text-right text-[12.5px] text-text-3 whitespace-nowrap">{ago(f.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-[13px] text-text-3 py-6">Aucune fonctionnalité dans ce filtre.</p>}

      {edit && (
        <EntityForm open onClose={() => setEdit(null)} title={edit.id ? edit.name : 'Nouvelle fonctionnalité'}
          fields={[
            { key: 'name', label: 'Nom', type: 'text', placeholder: 'Ex. Connexion par e-mail' },
            { key: 'description', label: 'Description', type: 'textarea', rows: 2, placeholder: 'Ce que l’utilisateur peut faire, en langage courant.' },
            { key: 'status', label: 'Statut', type: 'select', options: opts(FEATURE_STATUS), half: true },
            { key: 'priority', label: 'Priorité', type: 'select', options: opts(PRIORITY), half: true },
            { key: 'category', label: 'Catégorie', type: 'text', half: true, placeholder: 'Ex. Comptes' },
            { key: 'phase_id', label: 'Phase', type: 'select', half: true, options: [['', 'Aucune'], ...(phases ?? []).map((p): [string, string] => [String(p.id), p.name])] },
            { key: 'criteria', label: 'Critères de validation', type: 'textarea', rows: 2, hint: 'Comment vérifier que la fonctionnalité marche ?' },
            { key: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
          ]}
          initial={{ name: '', description: '', status: 'not_started', priority: 'medium', category: '', criteria: '', notes: '', ...edit, phase_id: edit.phase_id == null ? '' : String(edit.phase_id) }}
          url={edit.id ? `/features/${edit.id}` : `/projects/${pid}/features`} method={edit.id ? 'patch' : 'post'}
          successText={edit.id ? 'Fonctionnalité mise à jour' : 'Fonctionnalité ajoutée'}
          danger={edit.id ? { label: 'Supprimer', url: `/features/${edit.id}`, confirm: 'Supprimer cette fonctionnalité ?' } : undefined}
          extra={edit.id ? <FeatureHistory id={edit.id} /> : undefined} />
      )}
    </div>
  );
}

function FeatureHistory({ id }: { id: number }) {
  const { data } = useQuery<any[]>(`/features/${id}/history`);
  if (!data?.length) return null;
  return (
    <details className="mt-2 border-t border-line pt-3">
      <summary className="text-[12.5px] text-text-2 cursor-pointer select-none">Historique ({data.length})</summary>
      <div className="mt-3"><ActivityList items={data} compact /></div>
    </details>
  );
}
