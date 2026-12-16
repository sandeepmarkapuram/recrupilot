import { useEffect, useRef, type ReactNode } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, useToasts } from '../lib/toast';
import type { Stage } from '../lib/types';

export type Tone = 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'violet' | 'slate';

const tones: Record<Tone, string> = {
  indigo: 'bg-indigo-500/12 text-indigo-300 border-indigo-400/30',
  emerald: 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30',
  amber: 'bg-amber-500/12 text-amber-300 border-amber-400/30',
  rose: 'bg-rose-500/12 text-rose-300 border-rose-400/30',
  cyan: 'bg-cyan-500/12 text-cyan-300 border-cyan-400/30',
  violet: 'bg-violet-500/12 text-violet-300 border-violet-400/30',
  slate: 'bg-white/5 text-muted border-line',
};

export function Badge({ tone = 'slate', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export const stageTone: Record<Stage, Tone> = {
  Sourced: 'slate',
  'AI Voice Screen': 'cyan',
  'Submitted to Client': 'indigo',
  'Client Interview': 'violet',
  Offer: 'amber',
  Hired: 'emerald',
};

/** Badge colour for a candidate status. */
export const statusTone = (status: string): Tone =>
  ({ Screening: 'cyan', Shortlisted: 'indigo', 'Submitted to Client': 'indigo', Interviewing: 'violet', Offered: 'amber', Joined: 'emerald', Rejected: 'rose' } as Record<string, Tone>)[status] ?? 'slate';

const portalTones: Record<string, Tone> = { LinkedIn: 'indigo', GitHub: 'violet', 'Stack Overflow': 'amber', Naukri: 'cyan', Indeed: 'emerald', 'Resume Upload': 'rose', Instahyre: 'violet', Hirist: 'amber', Cutshort: 'cyan', Wellfound: 'emerald', Glassdoor: 'emerald', Upwork: 'emerald', 'Public Portfolios': 'rose' };
export const portalTone = (p: string): Tone => portalTones[p] ?? 'slate';

const avatarGradients = [
  'from-indigo-500 to-cyan-400',
  'from-violet-500 to-indigo-400',
  'from-emerald-500 to-cyan-400',
  'from-amber-500 to-rose-400',
  'from-cyan-500 to-blue-500',
];

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const hash = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white ${avatarGradients[hash % avatarGradients.length]}`}
    >
      {initials || '?'}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/** Keeps Tab focus inside `ref`, closes on Escape, and restores focus to the opener on unmount. */
function useDialogFocus(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () =>
      el ? [...el.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((n) => !n.hasAttribute('disabled')) : [];
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="glass anim-pop w-full max-w-md p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button aria-label="Close dialog" onClick={onClose} className="rounded-md p-1 text-muted transition hover:bg-white/10 hover:text-fg">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Right-hand slide-over panel. Full width on phones, 480px from `sm` up. */
export function Drawer({ title, onClose, header, children }: { title: string; onClose: () => void; header?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div className="fixed inset-0 z-50">
      <div className="anim-fade absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="candidate-drawer"
        className="anim-drawer absolute inset-y-0 right-0 flex w-full flex-col border-l border-line bg-bg shadow-2xl sm:w-[480px]"
      >
        <div className="header-glow flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">{header ?? <h2 className="text-base font-semibold">{title}</h2>}</div>
          <button aria-label="Close panel" onClick={onClose} className="rounded-md p-1.5 text-muted transition hover:bg-white/10 hover:text-fg">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </aside>
    </div>
  );
}

const toastStyle = {
  success: { cls: 'border-emerald-400/30 text-emerald-300', Icon: CheckCircle2 },
  error: { cls: 'border-rose-400/30 text-rose-300', Icon: XCircle },
  info: { cls: 'border-cyan-400/30 text-cyan-300', Icon: Info },
};

export function Toaster() {
  const toasts = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((t) => {
        const { cls, Icon } = toastStyle[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`glass anim-toast pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 text-sm ${cls}`}
          >
            <Icon size={16} className="mt-0.5 shrink-0" />
            <p className="flex-1 text-fg">{t.message}</p>
            <button aria-label="Dismiss notification" onClick={() => dismissToast(t.id)} className="text-muted hover:text-fg">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export const inputCls =
  'w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-fg outline-none transition placeholder:text-muted focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60';

export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-b from-indigo-500 to-indigo-600 px-3 py-2 text-sm font-medium text-white shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_8px_20px_-10px_rgb(99_102_241/0.8)] transition hover:from-indigo-400 hover:to-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100';

export const btnGhost =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-fg transition hover:border-line-strong hover:bg-surface-strong active:scale-[0.98] disabled:opacity-50';

export function DemoBanner({ isDemo, error }: { isDemo: boolean; error: string | null }) {
  if (!isDemo && !error) return null;
  return (
    <div className="mb-4 rounded-lg border border-amber-400/25 bg-amber-500/8 px-3 py-2 text-xs text-amber-300">
      {isDemo
        ? 'Demo mode: Supabase env vars are not set, so changes live in memory only.'
        : `Supabase error: ${error}`}
    </div>
  );
}

/** AI job-match score badge: emerald >= 80, amber 60-79, rose below 60. */
export function MatchBadge({ score }: { score: number }) {
  const tone: Tone = score >= 80 ? 'emerald' : score >= 60 ? 'amber' : 'rose';
  return (
    <Badge tone={tone} className="tabular-nums">
      <span data-testid="match-score">{score}%</span> match
    </Badge>
  );
}
