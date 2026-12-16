import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Building2, ClipboardCheck, Columns3, LogOut, Mic, Moon, Plane, Sun, UserCircle, Users } from 'lucide-react';
import { ROLE_LABEL, useAuth } from '../context/AuthContext';
import { Avatar, Badge } from './ui';
import { useRealtimeStatus } from '../lib/useTable';

const allLinks = [
  { to: '/candidates', label: 'Talent Pool', icon: Users, recruiting: true },
  { to: '/pipeline', label: 'Pipeline', icon: Columns3, recruiting: true },
  { to: '/clients', label: 'Clients', icon: Building2, recruiting: false },
  { to: '/voice-screen', label: 'Voice Screen', icon: Mic, recruiting: true },
  { to: '/team', label: 'Team & EOD', icon: ClipboardCheck, recruiting: false },
  { to: '/profile', label: 'My Profile', icon: UserCircle, recruiting: false },
];

const liveStyles = {
  live: { dot: 'bg-emerald-400 live-dot', text: 'Live sync', title: 'Supabase Realtime connected' },
  connecting: { dot: 'bg-amber-400 live-dot', text: 'Connecting', title: 'Connecting to Supabase Realtime' },
  error: { dot: 'bg-rose-400', text: 'Sync error', title: 'Realtime failed: check the supabase_realtime publication' },
  off: { dot: 'bg-slate-500', text: 'Demo data', title: 'Supabase not configured' },
};

export function Sidebar() {
  const status = useRealtimeStatus();
  const { profile, organizationName, signOut, isDemo, permissions } = useAuth();
  const links = allLinks.filter((l) => !l.recruiting || permissions.canAccessRecruitingWorkspace).map((l) => (l.to === '/team' && !permissions.canAccessTasksAndEod ? { ...l, label: 'Team' } : l));
  const live = liveStyles[status];
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('recrupilot-theme', next);
    } catch {
      /* storage unavailable (private mode): theme just won't persist */
    }
    setTheme(next);
  };

  return (
    <aside className="flex w-16 shrink-0 flex-col border-r border-line bg-card/60 p-2 backdrop-blur md:w-60 md:p-4">
      <div className="mb-7 flex items-center gap-2.5 px-1 pt-1">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-400 to-cyan-400 text-white shadow-[0_8px_24px_-8px_rgb(99_102_241/0.8)]">
          <Plane size={18} />
        </div>
        <div className="hidden md:block">
          <p className="text-[15px] font-semibold leading-none tracking-tight">RecruPilot</p>
          <p className="mt-1 text-[11px] text-muted">AI Recruitment CRM</p>
        </div>
      </div>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            title={label}
            className={({ isActive }) =>
              `relative flex items-center justify-center gap-3 rounded-lg px-3 py-2.5 text-sm transition md:justify-start ${
                isActive
                  ? 'bg-indigo-500/12 font-medium text-fg ring-1 ring-inset ring-indigo-400/25 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-indigo-400'
                  : 'text-muted hover:bg-white/5 hover:text-fg'
              }`
            }
          >
            <Icon size={18} />
            <span className="hidden md:block">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div title={live.title} className="mb-2 flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs text-muted md:justify-start">
        <span className={`h-2 w-2 shrink-0 rounded-full ${live.dot}`} aria-hidden="true" />
        <span className="hidden md:inline" role="status">{live.text}</span>
      </div>

      <button
        onClick={toggle}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        className="flex items-center justify-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-white/5 hover:text-fg md:justify-start"
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        <span className="hidden md:block">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>

      {profile && (
        <div className="mt-2 border-t border-line pt-3">
          <NavLink to="/profile" className="flex items-center justify-center gap-2.5 rounded-lg px-1 py-1 transition hover:bg-white/5 md:justify-start" title={`My Profile · ${profile.full_name} · ${organizationName}`}>
            <Avatar name={profile.full_name} size={32} />
            <div className="hidden min-w-0 md:block">
              <p className="truncate text-[11px] text-muted" data-testid="org-name">{organizationName}</p>
              <p className="truncate text-sm font-medium">{profile.full_name}</p>
              <Badge tone="indigo" className="mt-1">{ROLE_LABEL[profile.role] ?? profile.role}</Badge>
            </div>
          </NavLink>
          {!isDemo && (
            <button
              onClick={() => void signOut()}
              aria-label="Sign out"
              className="mt-2 flex w-full items-center justify-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-white/5 hover:text-fg md:justify-start"
            >
              <LogOut size={18} />
              <span className="hidden md:block">Sign out</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
