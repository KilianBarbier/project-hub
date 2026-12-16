import { useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useQuery, invalidate } from '../lib/hooks';
import { HEALTH, PROJECT_STATUS, projectTone, RELEASE_STAGE, releaseTone, label } from '../lib/status';
import { Status, ErrorState, Skeleton, Empty, useToast, Modal } from '../components/ui';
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
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className={preview ? `${display} text-[40px] leading-none font-extrabold tracking-[-0.035em] max-[700px]:text-[30px]` : 'text-[20px] font-semibold tracking-[-0.015em]'}>{p.name}</h1>
                {p.version && <span className="num text-[12px] text-text-3">v{p.version.replace(/^v/, '')}</span>}
              </div>
              {p.description && <p className={`text-text-2 ${preview ? 'mt-2' : 'mt-0.5'}`}>{p.description}</p>}
              <div className="flex items-center gap-4 mt-2.5 flex-wrap">
                <Status tone={projectTone[p.status as keyof typeof projectTone]}>{label(PROJECT_STATUS, p.status)}</Status>
                <Status tone={releaseTone[p.release_stage as keyof typeof releaseTone]} hollow>{label(RELEASE_STAGE, p.release_stage)}</Status>
                {p.status === 'active' && <Status tone={h.tone}>{h.label}</Status>}
                {p.category && <span className="text-[13px] text-text-3">{p.category}</span>}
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
          <nav className="flex gap-0.5 mt-5 mb-4 p-1 w-fit max-w-full rounded-xl bg-sunken border border-line overflow-x-auto [scrollbar-width:none]" aria-label="Sections du projet">
            {TABS.map((t) => (
              <NavLink key={t.to} to={t.to ? `/p/${p.id}/${t.to}` : `/p/${p.id}`} end
                className={({ isActive }) => `px-3 py-1.5 rounded-lg text-[13.5px] whitespace-nowrap transition-colors ${isActive ? 'bg-text text-bg font-semibold' : 'text-text-2 hover:text-text hover:bg-hover'}`}>
                {t.label}
                {t.to === 'issues' && p.summary.issues.open > 0 && <span className="num text-[11.5px] opacity-60 ml-1.5">{p.summary.issues.open}</span>}
                {t.to === 'requests' && p.summary.new_requests > 0 && <span className="num text-[11.5px] text-brand font-semibold ml-1.5">{p.summary.new_requests}</span>}
              </NavLink>
            ))}
          </nav>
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
