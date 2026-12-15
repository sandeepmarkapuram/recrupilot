import { useRef, useState } from 'react';
import { FileText, Loader2, UploadCloud } from 'lucide-react';
import { demoJobOrders } from '../lib/demo';
import { WORKER_URL } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { toast } from '../lib/toast';
import { useTable } from '../lib/useTable';
import type { JobOrder } from '../lib/types';
import { btnGhost, btnPrimary, inputCls, MatchBadge, Modal } from './ui';

interface UploadResult {
  candidate: { id: string; full_name: string };
  match: { match_score: number; match_reasoning: string; job_title: string } | null;
}

const MAX_BYTES = 25 * 1024 * 1024;

export function ResumeUploadModal({ onClose, onUploaded }: { onClose: () => void; onUploaded: (candidateId: string) => void }) {
  const jobOrders = useTable<JobOrder>('job_orders', demoJobOrders);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [jobOrderId, setJobOrderId] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) return setError('Please choose a PDF file.');
    if (f.size > MAX_BYTES) return setError('That PDF is larger than 25 MB.');
    setError(null);
    setFile(f);
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('resume', file);
      if (jobOrderId) form.append('jobOrderId', jobOrderId);
      const res = await apiFetch('/api/candidates/upload-resume', { method: 'POST', body: form });
      const body = (await res.json().catch(() => ({}))) as Partial<UploadResult> & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Upload failed (${res.status})`);
      const done = body as UploadResult;
      setResult(done);
      toast(`${done.candidate.full_name} added to the talent pool.`);
      onUploaded(done.candidate.id);
    } catch (e) {
      setError(e instanceof TypeError ? `Can't reach the worker at ${WORKER_URL}. Is it running?` : e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const openJobs = jobOrders.rows.filter((j) => j.status !== 'Closed');

  return (
    <Modal title="Upload Resume (PDF)" onClose={onClose}>
      {result ? (
        <div className="grid gap-3" data-testid="resume-result">
          <p className="text-sm">
            <span className="font-medium">{result.candidate.full_name}</span> was parsed and saved.
          </p>
          {result.match ? (
            <div className="glass grid gap-2 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">Match for {result.match.job_title}</p>
                <MatchBadge score={result.match.match_score} />
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed">{result.match.match_reasoning}</p>
            </div>
          ) : (
            <p className="text-xs text-muted">No job order selected, so no match score was calculated.</p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button className={btnGhost} onClick={onClose}>Close</button>
            <button className={btnPrimary} onClick={() => onUploaded(result.candidate.id)}>View candidate</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose or drop a resume PDF"
            data-testid="resume-dropzone"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pick(e.dataTransfer.files[0]);
            }}
            className={`grid cursor-pointer place-items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
              dragging ? 'border-indigo-400 bg-indigo-500/10' : 'border-line hover:border-line-strong hover:bg-white/[0.03]'
            }`}
          >
            {file ? <FileText size={26} className="text-indigo-300" /> : <UploadCloud size={26} className="text-muted" />}
            <p className="text-sm font-medium">{file ? file.name : 'Drag & drop a resume PDF here'}</p>
            <p className="text-xs text-muted">{file ? `${(file.size / 1024).toFixed(0)} KB · click to change` : 'or click to browse · max 25 MB'}</p>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              data-testid="resume-input"
              className="hidden"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </div>

          <label htmlFor="resume-job" className="text-xs text-muted">Score against a job order (optional)</label>
          <select id="resume-job" className={inputCls} value={jobOrderId} onChange={(e) => setJobOrderId(e.target.value)}>
            <option value="">No job order, parse only</option>
            {openJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
                {j.location ? ` · ${j.location}` : ''}
              </option>
            ))}
          </select>

          {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button className={btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
            <button className={btnPrimary} disabled={!file || busy} onClick={() => void submit()}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
              {busy ? 'Parsing…' : jobOrderId ? 'Parse & score' : 'Parse resume'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
