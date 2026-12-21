import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useQuery } from './lib/hooks';
import { HEALTH } from './lib/status';
import { Dashboard } from './pages/Dashboard';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectForm } from './components/ProjectForm';
import { Empty, Modal } from './components/ui';
import { QuickAdd } from './pages/project/Requests';
import { Proposals } from './pages/Proposals';
import { Settings } from './pages/Settings';
import { RestartButton } from './components/Restart';
import { KabeLogo } from './components/KabeLogo';
import { AssistantPanel } from './components/AssistantPanel';
import { MessageSquareText, BookOpen } from 'lucide-react';
import { UpdateBanner } from './components/UpdateBanner';
import { Onboarding } from './components/Onboarding';
import { guideSeen, markGuideSeen } from './lib/onboarding';

export function App() {
  // /new-ui (ancien aperçu) renvoie vers l'accueil, qui utilise désormais ce design.
  return useLocation().pathname.startsWith('/new-ui') ? <Navigate to="/" replace /> : <Shell />;
}

function Shell() {
  const [creating, setCreating] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [assisting, setAssisting] = useState(false);
  const [guide, setGuide] = useState(false);
  const nav = useNavigate();
  const location = useLocation();
  const { data: projects } = useQuery<any[]>('/projects');
  const { data: settings } = useQuery<any>('/settings');

  // Premier lancement (base vide, guide jamais vu) : ouverture automatique du guide de démarrage.
  const empty = projects ? projects.length === 0 : false;
  useEffect(() => { if (empty && !guideSeen()) setGuide(true); }, [empty]);
  const closeGuide = () => { markGuideSeen(); setGuide(false); };
  useEffect(() => { const open = () => setGuide(true); window.addEventListener('ph:guide', open); return () => window.removeEventListener('ph:guide', open); }, []);

  // Raccourci clavier : N = nouveau projet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.matches('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n') { e.preventDefault(); setCreating(true); }
      if (e.key === 'g') nav('/');
      if (e.key === 'd') { e.preventDefault(); setRequesting(true); }
      if (e.key === 'a') { e.preventDefault(); setAssisting((v) => !v); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  return (
    <div className="h-full grid grid-cols-[232px_1fr] max-[900px]:grid-cols-[1fr]">
      <aside className="border-r border-line bg-sunken flex flex-col min-h-0 max-[900px]:hidden">
        <div className="h-[52px] px-4 flex items-center gap-2 border-b border-line">
          <KabeLogo height={15} />
          <span className="w-px h-4 bg-line-strong" aria-hidden />
          <span className="font-[family-name:var(--font-display)] font-bold tracking-[-0.02em]">Project Hub</span>
        </div>
        <nav className="p-2 space-y-px">
          <SideLink to="/" end>Vue d'ensemble</SideLink>
          <button onClick={() => setRequesting(true)} className="w-full flex items-center justify-between h-[30px] px-2 rounded-[5px] text-[13.5px] text-text-2 hover:bg-hover hover:text-text">
            Nouvelle demande <span className="kbd">D</span>
          </button>
          <button onClick={() => setAssisting((v) => !v)} aria-expanded={assisting} className="w-full flex items-center justify-between h-[30px] px-2 rounded-[5px] text-[13.5px] text-text-2 hover:bg-hover hover:text-text">
            <span className="flex items-center gap-2"><MessageSquareText size={14} aria-hidden />Assistant</span> <span className="kbd">A</span>
          </button>
          <SideLink to="/proposals">
            <span className="flex-1">Propositions</span>
            {settings?.pending_proposals > 0 && <span className="num text-[11.5px] px-1.5 rounded bg-brand text-white font-semibold">{settings.pending_proposals}</span>}
          </SideLink>
          <SideLink to="/settings">Données et intégration</SideLink>
          <button onClick={() => setGuide(true)} className="w-full flex items-center gap-2 h-[30px] px-2 rounded-[5px] text-[13.5px] text-text-2 hover:bg-hover hover:text-text">
            <BookOpen size={14} aria-hidden />Guide de démarrage
          </button>
        </nav>
        <div className="px-4 pt-4 pb-1.5 flex items-center justify-between">
          <span className="section-title">Projets</span>
          <button className="btn-ghost btn btn-sm !px-1.5 !h-[22px]" onClick={() => setCreating(true)} aria-label="Nouveau projet" title="Nouveau projet (N)">+</button>
        </div>
        <nav className="px-2 pb-3 space-y-px overflow-y-auto min-h-0 flex-1">
          {projects?.map((p) => (
            <SideLink key={p.id} to={`/p/${p.id}`}>
              <span className="size-[7px] rounded-full shrink-0" style={{ background: `var(--${toneVar(HEALTH[p.summary.health as keyof typeof HEALTH].tone)})` }} />
              <span className="truncate">{p.name}</span>
            </SideLink>
          ))}
          {projects && !projects.length && <div className="px-2 text-[12.5px] text-text-3">Aucun projet</div>}
        </nav>
        <div className="px-3 py-2.5 border-t border-line text-[11.5px] text-text-3 flex flex-wrap gap-x-3 gap-y-1">
          <span><span className="kbd">N</span> nouveau</span>
          <span><span className="kbd">G</span> accueil</span>
          <span><span className="kbd">D</span> demande</span>
          <span className="ml-auto"><RestartButton /></span>
          {settings?.app_version && <span className="w-full num" title="Version de Project Hub">{settings.beta ? 'Beta ' : 'Version '}{settings.app_version}</span>}
        </div>
      </aside>

      <main className="min-w-0 overflow-y-auto">
        <UpdateBanner />
        <div className="hidden max-[900px]:flex items-center gap-2 h-[48px] px-4 border-b border-line bg-sunken sticky top-0 z-10">
          <NavLink to="/" aria-label="Vue d'ensemble"><KabeLogo height={14} /></NavLink>
          <select className="select !h-[30px] !w-auto max-w-[50vw]" aria-label="Aller au projet"
            value={location.pathname.match(/^\/p\/(\d+)/)?.[1] ?? ''}
            onChange={(e) => nav(e.target.value ? `/p/${e.target.value}` : '/')}>
            <option value="">Vue d'ensemble</option>
            {projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="flex-1" />
          <button className="btn btn-sm !px-2" onClick={() => setAssisting(true)} aria-label="Assistant" title="Assistant"><MessageSquareText size={14} /></button>
          <button className="btn btn-sm" onClick={() => setRequesting(true)}>Demande</button>
          <button className="btn btn-sm" onClick={() => setCreating(true)}>Projet</button>
        </div>
        <Routes>
          <Route path="/" element={<Dashboard onCreate={() => setCreating(true)} />} />
          <Route path="/p/:id/*" element={<ProjectPage />} />
          <Route path="/proposals" element={<Proposals />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page introuvable" action={<NavLink className="btn" to="/">Retour à l'accueil</NavLink>} />} />
        </Routes>
      </main>

      <AssistantPanel open={assisting} onClose={() => setAssisting(false)} projects={projects ?? []}
        projectId={Number(location.pathname.match(/^\/p\/(\d+)/)?.[1]) || null} />
      <QuickRequest open={requesting} onClose={() => setRequesting(false)} projects={projects ?? []} />
      <Onboarding open={guide} onClose={closeGuide} onCreate={() => setCreating(true)} />
      <ProjectForm open={creating} onClose={() => setCreating(false)} onSaved={(p) => nav(`/p/${p.id}`)} />
    </div>
  );
}

const toneVar = (t: string) => (t === 'muted' ? 'text-3' : t === 'neutral' ? 'text-2' : t);

function SideLink({ to, end, children }: { to: string; end?: boolean; children: React.ReactNode }) {
  return (
    <NavLink to={to} end={end}
      className={({ isActive }) => `flex items-center gap-2 h-[30px] px-2 rounded-[5px] text-[13.5px] transition-colors ${isActive ? 'bg-surface text-text font-medium shadow-[0_0_0_1px_var(--line)]' : 'text-text-2 hover:bg-hover hover:text-text'}`}>
      {children}
    </NavLink>
  );
}


function QuickRequest({ open, onClose, projects }: { open: boolean; onClose: () => void; projects: any[] }) {
  const m = location.pathname.match(/^\/p\/(\d+)/);
  const [pid, setPid] = useState<number | null>(null);
  useEffect(() => { if (open) setPid(m ? Number(m[1]) : projects[0]?.id ?? null); }, [open]); // eslint-disable-line
  return (
    <Modal open={open} onClose={onClose} title="Nouvelle demande de chantier" width={560}>
      {projects.length ? (
        <>
          <label className="block mb-3">
            <span className="label">Projet concerné</span>
            <select className="select" value={pid ?? ''} onChange={(e) => setPid(Number(e.target.value))}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <QuickAdd pid={pid} onDone={onClose} autoFocus />
        </>
      ) : <p className="text-[13px] text-text-2">Créez d'abord un projet.</p>}
    </Modal>
  );
}
