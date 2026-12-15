import { useState, type FormEvent } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { toast } from '../lib/toast';
import { btnGhost, btnPrimary, inputCls } from './ui';

/** Full-screen blocker shown while `profile.must_reset_password` is true. Nothing else renders behind it. */
export function ForcedPasswordReset() {
  const { completePasswordReset, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError(null);
    try {
      await completePasswordReset(password);
      toast('Password updated. Welcome aboard!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-full place-items-center p-4">
      <form onSubmit={(e) => void submit(e)} role="dialog" aria-modal="true" aria-label="Set a new password" className="glass anim-pop grid w-full max-w-md gap-3 p-6">
        <div className="flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-500/15 text-amber-300">
            <KeyRound size={18} />
          </div>
          <div>
            <h1 className="text-base font-semibold">Set a new password</h1>
            <p className="text-xs text-muted">You signed in with a temporary password. Choose your own to continue.</p>
          </div>
        </div>
        <div>
          <label htmlFor="new-password" className="mb-1 block text-xs text-muted">New password (min. 8 characters)</label>
          <input id="new-password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <label htmlFor="confirm-password" className="mb-1 block text-xs text-muted">Confirm new password</label>
          <input id="confirm-password" type="password" required autoComplete="new-password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy && <Loader2 size={14} className="animate-spin" />}
          Update password
        </button>
        <button type="button" className={btnGhost} onClick={() => void signOut()}>
          Sign out
        </button>
      </form>
    </div>
  );
}
