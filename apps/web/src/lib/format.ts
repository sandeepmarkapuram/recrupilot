export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  if (s < 604_800) return `${Math.round(s / 86_400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

const ACTION_LABELS: Record<string, string> = {
  source_candidates: 'Source candidates',
  assign_client: 'Assign to client',
  move_stage: 'Move stage',
  unknown: 'Not recognised',
};

export const actionLabel = (a: string | null | undefined) => (a ? (ACTION_LABELS[a] ?? a.replace(/_/g, ' ')) : 'Command');
