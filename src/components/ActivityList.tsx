import { Link } from 'react-router-dom';
import { ago } from '../lib/format';

export function ActivityList({ items, showProject, compact }: { items: any[]; showProject?: boolean; compact?: boolean }) {
  if (!items?.length) return <p className="text-[13px] text-text-3">Aucune activité enregistrée.</p>;
  return (
    <ol className="relative">
      {items.map((a, i) => (
        <li key={a.id} className={`relative pl-5 ${compact ? 'pb-3' : 'pb-4'}`}>
          {i < items.length - 1 && <span className="absolute left-[3px] top-[14px] bottom-0 w-px bg-line" />}
          <span className="absolute left-0 top-[7px] size-[7px] rounded-full" style={{ background: a.actor !== 'user' ? 'var(--accent)' : 'var(--line-strong)' }} />
          <div className="text-[13px] leading-snug">{a.summary}</div>
          {a.reason && <div className="text-[12.5px] text-text-2 mt-0.5">Raison : {a.reason}</div>}
          <div className="text-[12px] text-text-3 mt-0.5">
            {showProject && a.project_name && <><Link to={`/p/${a.project_id}`} className="hover:underline">{a.project_name}</Link> · </>}
            {a.actor === 'claude' ? 'Claude' : a.actor === 'assistant' ? 'Assistant' : 'Vous'} · {ago(a.created_at)}
          </div>
        </li>
      ))}
    </ol>
  );
}
