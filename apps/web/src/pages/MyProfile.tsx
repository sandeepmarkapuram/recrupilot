import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Save } from 'lucide-react';
import { ROLE_LABEL, useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';
import { toast } from '../lib/toast';
import { Avatar, btnPrimary, inputCls, PageHeader } from '../components/ui';

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted">{label}</p>
      <p className="rounded-lg border border-line bg-card/40 px-3 py-2 text-sm">{value || '—'}</p>
    </div>
  );
}

export default function MyProfile() {
  const { profile, organizationName, isDemo, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
    setPhone(profile.phone ?? '');
    setLocation(profile.location ?? '');
    setBio(profile.bio ?? '');
  }, [profile]);

  if (!profile) return null;

  const saveDetails = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiJson('/api/profile/me', 'PATCH', { full_name: fullName, phone, location, bio });
      await refreshProfile();
      toast('Profile updated.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (next.length < 8) return setPwError('New password must be at least 8 characters.');
    if (next !== confirm) return setPwError('New passwords do not match.');
    setPwBusy(true);
    try {
      await apiJson('/api/profile/me', 'PATCH', { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      toast('Password changed.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not change password');
    } finally {
      setPwBusy(false);
    }
  };

  const lock = isDemo;

  return (
    <div>
      <PageHeader title="My Profile" subtitle="Update your own details and password" />
      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={(e) => void saveDetails(e)} className="glass grid gap-3 p-5">
          <div className="flex items-center gap-3">
            <Avatar name={profile.full_name} size={48} />
            <div>
              <p className="font-medium">{profile.full_name}</p>
              <p className="text-xs text-muted">{organizationName}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ReadOnly label="Organization Name" value={organizationName} />
            <ReadOnly label="Email" value={profile.email} />
            <ReadOnly label="Designation" value={profile.designation ?? ''} />
            <ReadOnly label="Permission Tier" value={ROLE_LABEL[profile.role] ?? profile.role} />
          </div>
          <div>
            <label htmlFor="pf-name" className="mb-1 block text-xs text-muted">Full Name</label>
            <input id="pf-name" required className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pf-phone" className="mb-1 block text-xs text-muted">Phone</label>
              <input id="pf-phone" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <label htmlFor="pf-loc" className="mb-1 block text-xs text-muted">Location</label>
              <input id="pf-loc" className={inputCls} value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="pf-bio" className="mb-1 block text-xs text-muted">Bio / Focus Areas</label>
            <textarea id="pf-bio" rows={4} maxLength={1000} className={inputCls} value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>
          <button type="submit" className={btnPrimary} disabled={saving || lock}>
            <Save size={14} /> {saving ? 'Saving…' : 'Save changes'}
          </button>
          {lock && <p className="text-xs text-muted">Demo mode: sign-in is not configured, so changes can't be saved.</p>}
        </form>

        <form onSubmit={(e) => void changePassword(e)} className="glass grid h-fit gap-3 p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} /> Change Password</h2>
          <div>
            <label htmlFor="pw-cur" className="mb-1 block text-xs text-muted">Current password</label>
            <input id="pw-cur" type="password" required autoComplete="current-password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pw-new" className="mb-1 block text-xs text-muted">New password</label>
            <input id="pw-new" type="password" required minLength={8} autoComplete="new-password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pw-conf" className="mb-1 block text-xs text-muted">Confirm new password</label>
            <input id="pw-conf" type="password" required autoComplete="new-password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          {pwError && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{pwError}</p>}
          <button type="submit" className={btnPrimary} disabled={pwBusy || lock}>
            {pwBusy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  );
}
