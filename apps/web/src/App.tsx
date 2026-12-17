import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, hasRecruPilotAccess, useAuth } from './context/AuthContext';
import { ForcedPasswordReset } from './components/ForcedPasswordReset';
import Login from './pages/Login';
import { CommandBar } from './components/CommandBar';
import { Sidebar } from './components/Sidebar';
import { btnGhost, btnPrimary, Toaster } from './components/ui';
import { demoCandidates, demoSubmissions } from './lib/demo';
import { toast } from './lib/toast';
import { useTable, useTableChanges, type RealtimeEvent } from './lib/useTable';
import type { Candidate, ClientSubmission } from './lib/types';
import { defaultLandingRoute } from './lib/permissions';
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

/** Redirects Admin away from recruiting-only pages. */
function RecruitingOnly({ children }: { children: ReactNode }) {
  const { permissions } = useAuth();
  return permissions.canAccessRecruitingWorkspace ? <>{children}</> : <Navigate to="/clients" replace />;
}

/** Sends the user to the landing page for their role. */
function RoleHome() {
  const { profile } = useAuth();
  return <Navigate to={defaultLandingRoute(profile?.role)} replace />;
}

/** Gate for every app route: login first, then the forced password reset, then the app shell. */
function ProtectedLayout() {
  const { loading, session, profile, permissions, signOut, isDemo } = useAuth();
  if (loading) {
    return (
      <div className="grid min-h-full place-items-center text-muted" role="status" aria-label="Loading">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!session || !profile) return <Navigate to="/login" replace />;
  if (!isDemo && !hasRecruPilotAccess(profile)) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="glass max-w-md p-6 text-center" role="alert">
          <h1 className="text-lg font-semibold">Access restricted</h1>
          <p className="mt-2 text-sm text-muted">You don't have access to RecruPilot. Please open PulsePilot or contact your Admin.</p>
          <div className="mt-4 flex justify-center gap-2">
            <a className={btnPrimary} href="https://pulsepilot-app.vercel.app">Open PulsePilot</a>
            <button className={btnGhost} onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }
  if (profile.must_reset_password) return <ForcedPasswordReset />;
  return (
    <>
      <LiveNotifier />
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {permissions.canAccessRecruitingWorkspace && <CommandBar />}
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
            <Route path="/" element={<RoleHome />} />
            <Route path="/candidates" element={<RecruitingOnly><Candidates /></RecruitingOnly>} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/pipeline" element={<RecruitingOnly><Pipeline /></RecruitingOnly>} />
            <Route path="/voice-screen" element={<RecruitingOnly><VoiceScreen /></RecruitingOnly>} />
            <Route path="/screening" element={<RecruitingOnly><Navigate to="/voice-screen" replace /></RecruitingOnly>} />
            <Route path="/tasks" element={<RecruitingOnly><Navigate to="/team" replace /></RecruitingOnly>} />
            <Route path="/team" element={<Team />} />
            <Route path="/profile" element={<MyProfile />} />
            <Route path="*" element={<RoleHome />} />
          </Route>
        </Routes>
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  );
}
