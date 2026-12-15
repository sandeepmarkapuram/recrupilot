import { WORKER_URL } from './supabase';
import { apiFetch } from './api';
import { toast } from './toast';

/** Fetches a candidate's resume from the worker and triggers a browser download. Returns true on success. */
export async function downloadResume(id: string, name: string): Promise<boolean> {
  try {
    const res = await apiFetch(`/api/candidates/${id}/resume`);
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `Download failed (${res.status})`);
    }
    const cd = res.headers.get('Content-Disposition') ?? '';
    const filename = /filename="([^"]+)"/.exec(cd)?.[1] ?? `${name}_resume.pdf`;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch (e) {
    toast(e instanceof TypeError ? `Can't reach the worker at ${WORKER_URL}.` : `Resume unavailable: ${e instanceof Error ? e.message : 'unknown error'}`, 'error');
    return false;
  }
}
