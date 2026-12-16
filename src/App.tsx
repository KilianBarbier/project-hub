import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { useQuery } from './lib/hooks';
import { HEALTH } from './lib/status';
import { Dashboard } from './pages/Dashboard';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectForm } from './components/ProjectForm';
import { Empty } from './components/ui';

export function App() {
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const { data: projects } = useQuery<any[]>('/projects');

  // Raccourci clavier : N = nouveau projet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.matches('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n') { e.preventDefault(); setCreating(true); }
      if (e.key === 'g') nav('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  return (
    <div className="h-full grid grid-cols-[232px_1fr] max-[900px]:grid-cols-[1fr]">
      <aside className="border-r border-line bg-sunken flex flex-col min-h-0 max-[900px]:hidden">
        <div className="h-[52px] px-4 flex items-center gap-2 border-b border-line">
          <Mark />
          <span className="font-semibold tracking-[-0.01em]">Project Hub</span>
        </div>
        <nav className="p-2 space-y-px">
          <SideLink to="/" end>Vue d'ensemble</SideLink>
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
        <div className="p-3 border-t border-line text-[12px] text-text-3 flex gap-3">
          <span><span className="kbd">N</span> nouveau</span>
          <span><span className="kbd">G</span> accueil</span>
        </div>
      </aside>

      <main className="min-w-0 overflow-y-auto">
        <Routes>
          <Route path="/" element={<Dashboard onCreate={() => setCreating(true)} />} />
          <Route path="/p/:id/*" element={<ProjectPage />} />
          <Route path="*" element={<Empty title="Page introuvable" action={<NavLink className="btn" to="/">Retour à l'accueil</NavLink>} />} />
        </Routes>
      </main>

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

function Mark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1" y="1" width="16" height="16" rx="4" fill="var(--accent)" />
      <path d="M5 12V6M9 12V8M13 12V4.5" stroke="var(--accent-fg)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
