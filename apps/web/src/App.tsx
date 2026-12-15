import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CommandBar } from './components/CommandBar';
import { Sidebar } from './components/Sidebar';
import Candidates from './pages/Candidates';
import Pipeline from './pages/Pipeline';
import Team from './pages/Team';

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <CommandBar />
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            <Routes>
              <Route path="/" element={<Navigate to="/candidates" replace />} />
              <Route path="/candidates" element={<Candidates />} />
              <Route path="/pipeline" element={<Pipeline />} />
              <Route path="/team" element={<Team />} />
              <Route path="*" element={<Navigate to="/candidates" replace />} />
            </Routes>
          </main>
        </div>
      </div>
    </BrowserRouter>
  );
}
