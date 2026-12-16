import { useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { HEALTH, PROJECT_STATUS, projectTone, RELEASE_STAGE, releaseTone, label } from '../lib/status';
import { ErrorState, Skeleton, Empty, useToast, Modal } from '../components/ui';
import { ProjectForm } from '../components/ProjectForm';
import { Overview } from './project/Overview';
import { OverviewNext } from './project/OverviewNext';
import { display } from './NewUI';
import { History } from './project/History';
import { Roadmap } from './project/Roadmap';
import { Features } from './project/Features';
import { Issues } from './project/Issues';
import { Requests } from './project/Requests';
import { Maturity } from './project/Maturity';
import { Locations } from './project/Locations';
import { GitHub } from './project/GitHub';
import { Memory } from './project/Memory';
import { Readme } from './project/Readme';

const TABS = [
  { to: '', label: "Vue d'ensemble" },
  { to: 'roadmap', label: 'Roadmap' },
  { to: 'features', label: 'Fonctionnalités' },
  { to: 'issues', label: 'Problèmes' },
  { to: 'requests', label: 'Demandes' },
  { to: 'memory', label: 'Mémoire' },
  { to: 'maturity', label: 'Maturité' },
  { to: 'locations', label: 'Emplacements' },
  { to: 'github', label: 'GitHub' },
  { to: 'history', label: 'Historique' },
];

export function ProjectPage() {
  const { id } = useParams();
  const { data: p, error, loading, reload } = useQuery<any>(`/projects/${id}`);
  const [editing, setEditing] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  // Aperçu du nouveau style : /p/:id/apercu (l'onglet Vue d'ensemble actuel reste inchangé).
  const preview = useLocation().pathname.endsWith('/apercu');

  if (error) return (error as ApiError).status === 404
    ? <Empty title="Projet introuvable" action={<button className="btn" onClick={() => nav('/')}>Retour à l'accueil</button>}>Il a peut-être été supprimé.</Empty>
    : <ErrorState error={error} onRetry={reload} />;
  if (loading || !p) return <Skeleton rows={6} />;

  const h = HEALTH[p.summary.health as keyof typeof HEALTH];

  async function setStatus(status: string) {
    try {
      await api.patch(`/projects/${p.id}`, { status });
      toast(status === 'archived' ? 'Projet archivé' : `Statut : ${label(PROJECT_STATUS, status)}`);
      invalidate();
    } catch (e: any) { toast(e.message, 'bad'); }
  }

  return (
    <div className="anim-in">
      <header className={`border-b border-line ${preview ? 'bg-bg' : 'bg-surface'}`}>
        <div className="max-w-[1320px] mx-auto px-8 max-[900px]:px-4 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-text-3 flex gap-2 flex-wrap">
                {[p.category, label(RELEASE_STAGE, p.release_stage), p.version && `v${p.version.replace(/^v/, '')}`].filter(Boolean).join('  ·  ')}
              </p>
              <h1 className={`${display} text-[38px] leading-[1.05] font-extrabold tracking-[-0.035em] mt-1.5 max-[700px]:text-[28px]`}>{p.name}</h1>
              {p.description && <p className="text-[14px] text-text-2 mt-2 max-w-[760px] line-clamp-2" title={p.description}>{p.description}</p>}
              <div className="flex items-center gap-2 mt-3.5 flex-wrap">
                <Pill color={TONE_COLOR[projectTone[p.status as keyof typeof projectTone]]}>{label(PROJECT_STATUS, p.status)}</Pill>
                {p.status === 'active' && <Pill color={TONE_COLOR[h.tone]} strong={p.summary.health === 'attention'}>{h.label}</Pill>}
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              {p.status === 'archived'
                ? <button className="btn" onClick={() => setStatus('active')}>Désarchiver</button>
                : <>
                    {p.status === 'active' && <button className="btn" onClick={() => setStatus('paused')}>Mettre en pause</button>}
                    {p.status === 'paused' && <button className="btn" onClick={() => setStatus('active')}>Reprendre</button>}
                    <button className="btn" onClick={() => setConfirmArchive(true)}>Archiver</button>
                  </>}
              <button className="btn" onClick={() => setEditing(true)}>Modifier</button>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-5 mb-4">
          <NavLink to={`/p/${p.id}/readme`} title="README (GitHub)" aria-label="README"
            className={({ isActive }) => `shrink-0 size-[42px] grid place-items-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:underline ${isActive ? 'bg-text text-bg border-text' : 'bg-sunken border-line text-text-2 hover:text-text hover:bg-hover'}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
            </svg>
          </NavLink>
          <nav className="flex gap-0.5 p-1 min-w-0 w-fit max-w-full rounded-xl bg-sunken border border-line overflow-x-auto [scrollbar-width:none]" aria-label="Sections du projet">
            {TABS.map((t) => (
              <NavLink key={t.to} to={t.to ? `/p/${p.id}/${t.to}` : `/p/${p.id}`} end
                className={({ isActive }) => `px-3 py-1.5 rounded-lg text-[13.5px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:underline underline-offset-4 ${isActive ? 'bg-text text-bg font-semibold' : 'text-text-2 hover:text-text hover:bg-hover'}`}>
                {t.label}
                {t.to === 'issues' && p.summary.issues.open > 0 && <span className="num text-[11.5px] opacity-60 ml-1.5">{p.summary.issues.open}</span>}
                {t.to === 'requests' && p.summary.new_requests > 0 && <span className="num text-[11.5px] text-brand font-semibold ml-1.5">{p.summary.new_requests}</span>}
              </NavLink>
            ))}
          </nav>
          </div>
        </div>
      </header>

      <div className="max-w-[1320px] mx-auto px-8 py-6 max-[900px]:px-4">
        <Routes>
          <Route index element={<Overview p={p} />} />
          <Route path="apercu" element={<OverviewNext p={p} />} />
          <Route path="roadmap" element={<Roadmap pid={p.id} />} />
          <Route path="features" element={<Features pid={p.id} />} />
          <Route path="issues" element={<Issues pid={p.id} />} />
          <Route path="requests" element={<Requests pid={p.id} />} />
          <Route path="maturity" element={<Maturity p={p} />} />
          <Route path="locations" element={<Locations pid={p.id} />} />
          <Route path="github" element={<GitHub pid={p.id} />} />
          <Route path="memory" element={<Memory pid={p.id} />} />
          <Route path="history" element={<History pid={p.id} />} />
          <Route path="readme" element={<Readme pid={p.id} />} />
        </Routes>
      </div>

      <ProjectForm open={editing} onClose={() => setEditing(false)} project={p} />
      <Modal open={confirmArchive} onClose={() => setConfirmArchive(false)} title="Archiver ce projet ?" width={440}
        footer={<>
          <button className="btn" onClick={() => setConfirmArchive(false)}>Annuler</button>
          <button className="btn btn-primary" onClick={() => { setConfirmArchive(false); setStatus('archived'); }}>Archiver</button>
        </>}>
        <p className="text-text-2 text-[13.5px]">« {p.name} » disparaîtra du tableau de bord. Rien n'est supprimé : vous pourrez le désarchiver à tout moment.</p>
      </Modal>
    </div>
  );
}

const TONE_COLOR: Record<string, string> = { ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--brand)', accent: 'var(--text)', neutral: 'var(--text-2)', muted: 'var(--text-3)' };

/** Pastille d'état : fond teinté, point de couleur, texte lisible dans les deux thèmes. */
function Pill({ color, strong, children }: { color: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-full text-[12.5px] font-medium border"
      style={strong
        ? { background: color, borderColor: color, color: '#fff' }
        : { background: `color-mix(in srgb, ${color} 10%, transparent)`, borderColor: `color-mix(in srgb, ${color} 28%, transparent)` }}>
      <span className="size-[6px] rounded-full" style={{ background: strong ? '#fff' : color }} />{children}
    </span>
  );
}
