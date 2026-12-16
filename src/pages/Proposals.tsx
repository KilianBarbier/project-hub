import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { ago } from '../lib/format';
import { FEATURE_STATUS, label } from '../lib/status';
import { Empty, ErrorState, Skeleton, Status, useToast } from '../components/ui';
import { Segmented } from '../components/forms';

export function Proposals() {
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const { data, error, reload } = useQuery<any[]>('/proposals');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Skeleton />;
  const pending = data.filter((p) => p.status === 'pending');
  const done = data.filter((p) => p.status !== 'pending');
  const shown = tab === 'pending' ? pending : done;

  return (
    <div className="max-w-[920px] mx-auto px-8 py-7 max-[900px]:px-4 anim-in">
      <h1 className="text-[20px] font-semibold tracking-[-0.015em]">Propositions de Claude</h1>
      <p className="text-text-2 mt-0.5 mb-5">Changements de structure et imports de projets proposés par Claude. Rien n'est appliqué sans votre accord.</p>
      <Segmented value={tab} onChange={setTab} items={[['pending', 'En attente', pending.length], ['done', 'Traitées', done.length]]} />
      <div className="mt-4 space-y-4">
        {shown.length ? shown.map((p) => <ProposalCard key={p.id} p={p} />) : (
          <div className="border border-line rounded-md bg-surface">
            <Empty title={tab === 'pending' ? 'Aucune proposition en attente' : 'Aucune proposition traitée'}>
              Quand Claude propose de réorganiser une roadmap ou d'importer un projet existant, la proposition apparaît ici pour validation.
            </Empty>
          </div>
        )}
      </div>
    </div>
  );
}

function ProposalCard({ p }: { p: any }) {
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const pl = p.payload;
  async function decide(accept: boolean) {
    setBusy(true);
    try {
      const r = await api.post(`/proposals/${p.id}/${accept ? 'accept' : 'reject'}`);
      toast(accept ? 'Proposition appliquée' : 'Proposition refusée'); invalidate();
      if (accept && r.project_id) nav(`/p/${r.project_id}`);
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }
  return (
    <article className="border border-line rounded-md bg-surface">
      <header className="px-4 py-3 border-b border-line flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-medium">{p.title}</div>
          <div className="text-[12.5px] text-text-3">{p.kind === 'import' ? 'Import de projet' : `Roadmap · ${p.project_name}`} · {ago(p.created_at)}</div>
        </div>
        {p.status !== 'pending' && <Status tone={p.status === 'accepted' ? 'ok' : 'muted'}>{p.status === 'accepted' ? 'Acceptée' : 'Refusée'}</Status>}
      </header>
      <div className="px-4 py-3 text-[13px]">
        {pl.summary && <p className="whitespace-pre-wrap text-text-2 mb-3">{pl.summary}</p>}
        {p.kind === 'import' ? <ImportPreview imp={pl.import} /> : <OpsPreview ops={pl.ops} />}
      </div>
      {p.status === 'pending' && (
        <footer className="px-4 py-3 border-t border-line bg-sunken rounded-b-md flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={() => decide(false)}>Refuser</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => decide(true)}>{p.kind === 'import' ? 'Importer le projet' : 'Appliquer'}</button>
        </footer>
      )}
    </article>
  );
}

function ImportPreview({ imp }: { imp: any }) {
  const unc = (x: any) => x.uncertain && <span className="text-warn text-[12px] ml-1.5">À vérifier</span>;
  return (
    <div className="space-y-4">
      <div>
        <div className="font-medium">{imp.project.name}</div>
        {imp.project.description && <div className="text-text-2">{imp.project.description}</div>}
        {imp.project.path && <div className="num text-[12px] text-text-3 mt-0.5">{imp.project.path}</div>}
      </div>
      {imp.phases.length > 0 && (
        <Block title={`Phases et tâches (${imp.phases.length})`}>
          {imp.phases.map((ph: any, i: number) => (
            <div key={i} className="mb-2">
              <div className="font-medium">{ph.name}</div>
              <ul className="pl-4 text-text-2">{ph.tasks.map((t: any, j: number) => <li key={j}>— {t.title}{unc(t)}</li>)}</ul>
            </div>
          ))}
        </Block>
      )}
      {imp.features.length > 0 && (
        <Block title={`Fonctionnalités identifiées (${imp.features.length})`}>
          <ul>{imp.features.map((f: any, i: number) => <li key={i} className="text-text-2">— {f.name} <span className="text-text-3">({label(FEATURE_STATUS, f.status)})</span>{unc(f)}</li>)}</ul>
        </Block>
      )}
      {imp.issues.length > 0 && <Block title={`Problèmes apparents (${imp.issues.length})`}><ul>{imp.issues.map((x: any, i: number) => <li key={i} className="text-text-2">— {x.plain || x.title}</li>)}</ul></Block>}
      {imp.to_verify.length > 0 && <Block title="Points à vérifier"><ul>{imp.to_verify.map((x: string, i: number) => <li key={i} className="text-warn">— {x}</li>)}</ul></Block>}
      {imp.risks.length > 0 && <Block title="Risques"><ul>{imp.risks.map((x: string, i: number) => <li key={i} className="text-text-2">— {x}</li>)}</ul></Block>}
      <p className="text-[12px] text-text-3">Les éléments incertains seront importés avec la mention « À vérifier ». Aucune fonctionnalité ne sera marquée comme validée.</p>
    </div>
  );
}

const OP_LABEL: Record<string, string> = { create: 'Créer', update: 'Modifier', note: 'Note', deps: 'Dépendances', maturity: 'Maturité', analysis: 'Analyse' };
const TYPE_LABEL: Record<string, string> = { phase: 'phase', task: 'tâche', feature: 'fonctionnalité', issue: 'problème', request: 'demande', project: 'projet' };
function OpsPreview({ ops }: { ops: any[] }) {
  return (
    <ul className="space-y-1">
      {ops.map((o, i) => (
        <li key={i} className="flex gap-2">
          <span className="text-text-3 w-[90px] shrink-0">{OP_LABEL[o.op]} {o.type ? TYPE_LABEL[o.type] : ''}</span>
          <span className="text-text-2 min-w-0">{o.data.name ?? o.data.title ?? o.data.text ?? (o.id ? `#${o.id} ` : '') + Object.entries(o.data).map(([k, v]) => `${k} → ${v}`).join(', ')}{o.reason && <span className="text-text-3"> — {o.reason}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><div className="section-title mb-1.5">{title}</div>{children}</div>;
}
