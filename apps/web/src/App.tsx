import { useCallback, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CommandBar } from './components/CommandBar';
import { Sidebar } from './components/Sidebar';
import { Toaster } from './components/ui';
import { demoCandidates, demoSubmissions } from './lib/demo';
import { toast } from './lib/toast';
import { useTable, useTableChanges, type RealtimeEvent } from './lib/useTable';
import type { Candidate, ClientSubmission } from './lib/types';
import Candidates from './pages/Candidates';
import Pipeline from './pages/Pipeline';
import Team from './pages/Team';
import VoiceScreen from './pages/VoiceScreen';

/**
 * Keeps the candidates and submissions Realtime channels open on every page, and announces
 * rows created elsewhere (the Playwright sourcer, voice commands, teammates).
 */
function LiveNotifier() {
  const candidates = useTable<Candidate>('candidates', demoCandidates);
  useTable<ClientSubmission>('client_submissions', demoSubmissions);
  const names = useRef(new Map<string, string>());
  useEffect(() => {
    names.current = new Map(candidates.rows.map((c) => [c.id, c.full_name]));
  }, [candidates.rows]);

  const onCandidate = useCallback((event: RealtimeEvent, row: Candidate) => {
    if (event === 'INSERT') toast(`New candidate sourced: ${row.full_name}${row.portal ? ` (${row.portal})` : ''}`, 'info');
  }, []);
  const onSubmission = useCallback((event: RealtimeEvent, row: ClientSubmission) => {
    if (event === 'UPDATE' && row.stage) toast(`${names.current.get(row.candidate_id) ?? 'A candidate'} moved to ${row.stage}`, 'info');
  }, []);
  useTableChanges('candidates', onCandidate);
  useTableChanges('client_submissions', onSubmission);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <LiveNotifier />
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <CommandBar />
          <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            <div className="mx-auto max-w-[1600px]">
              <Routes>
                <Route path="/" element={<Navigate to="/candidates" replace />} />
                <Route path="/candidates" element={<Candidates />} />
                <Route path="/pipeline" element={<Pipeline />} />
                <Route path="/voice-screen" element={<VoiceScreen />} />
                <Route path="/team" element={<Team />} />
                <Route path="*" element={<Navigate to="/candidates" replace />} />
              </Routes>
            </div>
          </main>
        </div>
      </div>
      <Toaster />
    </BrowserRouter>
  );
}
