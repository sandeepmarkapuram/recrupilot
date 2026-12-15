import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Columns3, Moon, Plane, Sun, Users, ClipboardCheck } from 'lucide-react';

const links = [
  { to: '/candidates', label: 'Talent Pool', icon: Users },
  { to: '/pipeline', label: 'Pipeline', icon: Columns3 },
  { to: '/team', label: 'Team & EOD', icon: ClipboardCheck },
];

export function Sidebar() {
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'),
  );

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
    <aside className="flex w-16 shrink-0 flex-col border-r border-line bg-surface p-2 md:w-60 md:p-4">
      <div className="mb-6 flex items-center gap-2 px-1">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-400 text-white">
          <Plane size={18} />
        </div>
        <span className="hidden text-lg font-semibold tracking-tight md:block">RecruPilot</span>
      </div>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                isActive
                  ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-400/30'
                  : 'text-muted hover:bg-white/5 hover:text-fg'
              }`
            }
          >
            <Icon size={18} />
            <span className="hidden md:block">{label}</span>
          </NavLink>
        ))}
      </nav>

      <button
        onClick={toggle}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-white/5 hover:text-fg"
      >
        {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        <span className="hidden md:block">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>
    </aside>
  );
}
