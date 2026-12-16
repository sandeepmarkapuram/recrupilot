import { useCallback, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ForcedPasswordReset } from './components/ForcedPasswordReset';
import Login from './pages/Login';
import { CommandBar } from './components/CommandBar';
import { Sidebar } from './components/Sidebar';
import { Toaster } from './components/ui';
import { demoCandidates, demoSubmissions } from './lib/demo';
import { toast } from './lib/toast';
import { useTable, useTableChanges, type RealtimeEvent } from './lib/useTable';
import type { Candidate, ClientSubmission } from './lib/types';
import Candidates from './pages/Candidates';
import Clients from './pages/Clients';
import MyProfile from './pages/MyProfile';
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

/** Gate for every app route: login first, then the forced password reset, then the app shell. */
function ProtectedLayout() {
  const { loading, session, profile } = useAuth();
  if (loading) {
    return (
      <div className="grid min-h-full place-items-center text-muted" role="status" aria-label="Loading">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!session || !profile) return <Navigate to="/login" replace />;
  if (profile.must_reset_password) return <ForcedPasswordReset />;
  return (
    <>
      <LiveNotifier />
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <CommandBar />
          <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            <div className="mx-auto max-w-[1600px]">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<ProtectedLayout />}>
            <Route path="/" element={<Navigate to="/candidates" replace />} />
            <Route path="/candidates" element={<Candidates />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/voice-screen" element={<VoiceScreen />} />
            <Route path="/screening" element={<Navigate to="/voice-screen" replace />} />
            <Route path="/team" element={<Team />} />
            <Route path="/profile" element={<MyProfile />} />
            <Route path="*" element={<Navigate to="/candidates" replace />} />
          </Route>
        </Routes>
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}
