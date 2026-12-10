import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { RouteFallback } from '@/components/RouteFallback';
import { NotFoundPage } from '@/features/misc/NotFoundPage';

const LandingPage = lazy(() => import('@/features/landing/LandingPage').then((m) => ({ default: m.LandingPage })));
const WorkspacePage = lazy(() => import('@/features/workspace/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const ProjectPage = lazy(() => import('@/features/projects/ProjectPage').then((m) => ({ default: m.ProjectPage })));
const EnginesPage = lazy(() => import('@/features/engines/EnginesPage').then((m) => ({ default: m.EnginesPage })));
const EnginePage = lazy(() => import('@/features/engines/EnginePage').then((m) => ({ default: m.EnginePage })));
const KnowledgePage = lazy(() => import('@/features/knowledge/KnowledgePage').then((m) => ({ default: m.KnowledgePage })));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const OverviewPage = lazy(() => import('@/features/overview/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const MathLabPage = lazy(() => import('@/features/math/MathLabPage').then((m) => ({ default: m.MathLabPage })));
const EngineeringLabPage = lazy(() => import('@/features/engineering/EngineeringLabPage').then((m) => ({ default: m.EngineeringLabPage })));
const StudyPage = lazy(() => import('@/features/study/StudyPage').then((m) => ({ default: m.StudyPage })));
const VisualizationPage = lazy(() => import('@/features/visualization/VisualizationPage').then((m) => ({ default: m.VisualizationPage })));
const AgentWorkspace = lazy(() => import('@/features/agents/AgentWorkspace').then((m) => ({ default: m.AgentWorkspace })));

/**
 * The shell is never inside the shared Suspense boundary, so top navigation and
 * the provider status stay mounted while a route chunk loads. AppShell owns the
 * per-route Suspense and error boundary.
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={<RouteFallback />}>
              <LandingPage />
            </Suspense>
          }
        />
        <Route element={<AppShell />}>
          <Route path="overview" element={<OverviewPage />} />
          <Route path="workspace" element={<WorkspacePage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectPage />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="math" element={<MathLabPage />} />
          <Route path="engineering" element={<EngineeringLabPage />} />
          <Route path="study" element={<StudyPage />} />
          <Route path="visualization" element={<VisualizationPage />} />
          <Route path="agents" element={<AgentWorkspace />} />
          <Route path="engines" element={<EnginesPage />} />
          <Route path="engines/:engineId" element={<EnginePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
