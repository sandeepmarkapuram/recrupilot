import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2, Plane } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { btnPrimary, inputCls } from '../components/ui';
import { WORKER_URL } from '../lib/supabase';

type Tab = 'signin' | 'signup';

export default function Login() {
  const { session, profile, loading, accessError, signIn, registerWorkspace } = useAuth();
  const [tab, setTab] = useState<Tab>('signin');
  const [agencyName, setAgencyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && session && profile) return <Navigate to="/candidates" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (tab === 'signup' && password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      if (tab === 'signin') await signIn(email, password);
      else await registerWorkspace({ agencyName: agencyName.trim(), fullName: fullName.trim(), email: email.trim(), password });
    } catch (err) {
      setError(
        err instanceof TypeError
          ? `Can't reach the worker at ${WORKER_URL}. Is it running?`
          : err instanceof Error
            ? err.message
            : 'Something went wrong',
      );
    } finally {
      setBusy(false);
    }
  };

  const tabs: [Tab, string][] = [
    ['signin', 'Sign In'],
    ['signup', 'Create Agency Workspace'],
  ];

  return (
    <div className="grid min-h-full place-items-center p-4">
      <div className="glass anim-pop w-full max-w-md p-6">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-400 to-cyan-400 text-white">
            <Plane size={20} />
          </div>
          <div>
            <p className="text-lg font-semibold leading-none tracking-tight">RecruPilot</p>
            <p className="mt-1 text-xs text-muted">AI Recruitment CRM</p>
          </div>
        </div>

        <div role="tablist" aria-label="Account" className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-line p-1">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`rounded-md px-2 py-1.5 text-sm transition ${tab === id ? 'bg-indigo-500 text-white shadow' : 'text-muted hover:text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void submit(e)} className="grid gap-3">
          {tab === 'signup' && (
            <>
              <div>
                <label htmlFor="agency" className="mb-1 block text-xs text-muted">Agency / Company Name</label>
                <input id="agency" required className={inputCls} value={agencyName} onChange={(e) => setAgencyName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="fullname" className="mb-1 block text-xs text-muted">Your Full Name</label>
                <input id="fullname" required autoComplete="name" className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
            </>
          )}
          <div>
            <label htmlFor="email" className="mb-1 block text-xs text-muted">Work Email</label>
            <input id="email" type="email" required autoComplete="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-xs text-muted">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={tab === 'signup' ? 8 : undefined}
              autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {tab === 'signup' && <p className="mt-1 text-[11px] text-muted">At least 8 characters. You become the Org Admin of the new workspace.</p>}
          </div>
          {(error || accessError) && (
            <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error ?? accessError}
            </p>
          )}
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            {tab === 'signin' ? 'Sign In' : 'Create Workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
