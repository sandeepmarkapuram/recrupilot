import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, UserPlus } from 'lucide-react';
import { ROLE_LABEL, useAuth, type MemberRole, type Profile } from '../context/AuthContext';
import { apiJson } from '../lib/api';
import { supabase } from '../lib/supabase';
import { toast } from '../lib/toast';
import { Avatar, Badge, btnGhost, btnPrimary, inputCls, Modal } from './ui';

const ASSIGNABLE: MemberRole[] = ['recruiter', 'team_lead', 'org_admin'];

interface Credentials {
  name: string;
  email: string;
  tempPassword: string;
  emailSent: boolean;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={btnGhost}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function InviteModal({ onClose, onInvited }: { onClose: () => void; onInvited: (c: Credentials) => void }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('recruiter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ member: Profile; tempPassword: string; emailSent: boolean }>('/api/team/invite', 'POST', {
        fullName: fullName.trim(),
        email: email.trim(),
        role,
      });
      onInvited({ name: res.member.full_name, email: res.member.email, tempPassword: res.tempPassword, emailSent: res.emailSent });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Invite Recruiter" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-3">
        <div>
          <label htmlFor="inv-name" className="mb-1 block text-xs text-muted">Full Name</label>
          <input id="inv-name" required className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="inv-email" className="mb-1 block text-xs text-muted">Work Email</label>
          <input id="inv-email" type="email" required className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label htmlFor="inv-role" className="mb-1 block text-xs text-muted">Role</label>
          <select id="inv-role" className={inputCls} value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
            <option value="recruiter">Recruiter</option>
            <option value="team_lead">Team Lead</option>
            <option value="org_admin">Org Admin</option>
          </select>
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? 'Sending…' : 'Send invite'}
        </button>
      </form>
    </Modal>
  );
}

export function TeamMembers() {
  const { profile, isAdmin, isDemo } = useAuth();
  const [members, setMembers] = useState<Profile[]>(profile && isDemo ? [profile] : []);
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('team_members').select('*').order('created_at', { ascending: true });
    if (err) setError(err.message);
    else {
      setError(null);
      setMembers((data ?? []) as Profile[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = async (m: Profile, body: { role?: MemberRole; is_active?: boolean }) => {
    setBusyId(m.id);
    try {
      await apiJson(`/api/team/${m.id}`, 'PATCH', body);
      toast(`${m.full_name} updated.`);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = async (m: Profile) => {
    setBusyId(m.id);
    try {
      const res = await apiJson<{ tempPassword: string; emailSent: boolean }>(`/api/team/${m.id}/reset-temp-password`, 'POST');
      setCreds({ name: m.full_name, email: m.email, tempPassword: res.tempPassword, emailSent: res.emailSent });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Reset failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Team directory</h2>
        {isAdmin && !isDemo && (
          <button className={btnPrimary} onClick={() => setInviting(true)}>
            <UserPlus size={14} /> Invite Recruiter
          </button>
        )}
      </div>

      {creds && (
        <div role="status" className="glass mb-4 border-emerald-400/30 p-4">
          <p className="text-sm font-medium">
            {creds.name} ({creds.email}) has a new temporary password.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code data-testid="temp-password" className="rounded-md border border-line bg-card px-2.5 py-1.5 text-sm tracking-wide">{creds.tempPassword}</code>
            <CopyButton text={creds.tempPassword} />
          </div>
          <p className={`mt-2 text-xs ${creds.emailSent ? 'text-emerald-300' : 'text-amber-300'}`}>
            {creds.emailSent
              ? `Welcome email sent to ${creds.email}.`
              : 'Email was not sent (Resend is not configured or failed). Share this password manually: it is shown only once.'}
          </p>
          <button className="mt-2 text-xs text-muted underline" onClick={() => setCreds(null)}>Dismiss</button>
        </div>
      )}

      {error && <p className="mb-3 rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">Couldn't load team: {error}</p>}
      {loading && <p className="glass p-6 text-center text-sm text-muted">Loading team…</p>}

      <ul className="grid gap-2">
        {members.map((m) => {
          const self = m.id === profile?.id;
          const busy = busyId === m.id;
          return (
            <li key={m.id} data-testid="member-item" className="glass flex flex-wrap items-center gap-3 p-3.5">
              <Avatar name={m.full_name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {m.full_name} {self && <span className="text-xs text-muted">(you)</span>}
                </p>
                <p className="truncate text-xs text-muted">{m.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {m.must_reset_password && <Badge tone="amber">Temp password</Badge>}
                <Badge tone={m.is_active ? 'emerald' : 'rose'}>{m.is_active ? 'Active' : 'Deactivated'}</Badge>
                {isAdmin && !isDemo && !self ? (
                  <>
                    <select
                      aria-label={`Role for ${m.full_name}`}
                      className={`${inputCls} !w-auto !py-1`}
                      value={ASSIGNABLE.includes(m.role) ? m.role : ''}
                      disabled={busy}
                      onChange={(e) => void patch(m, { role: e.target.value as MemberRole })}
                    >
                      {!ASSIGNABLE.includes(m.role) && <option value="">{ROLE_LABEL[m.role]}</option>}
                      {ASSIGNABLE.map((r) => (
                        <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                      ))}
                    </select>
                    <button className={btnGhost} disabled={busy} onClick={() => void patch(m, { is_active: !m.is_active })}>
                      {m.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className={btnGhost} disabled={busy} onClick={() => void resetPassword(m)}>
                      <KeyRound size={14} /> Reset Temp Password
                    </button>
                  </>
                ) : (
                  <Badge tone="indigo">{ROLE_LABEL[m.role] ?? m.role}</Badge>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {inviting && <InviteModal onClose={() => setInviting(false)} onInvited={(c) => { setCreds(c); void load(); }} />}
    </div>
  );
}
