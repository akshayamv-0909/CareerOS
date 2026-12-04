import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AgentProvider, useAgent } from './context/AgentContext';
import { ContextualAgentDrawer } from './components/agent/ContextualAgentDrawer';
import { PublicLayout } from './layouts/PublicLayout';
import { WorkspaceLayout } from './layouts/WorkspaceLayout';
import { LandingPage } from './pages/public/LandingPage';
import { HowItWorksPage } from './pages/public/HowItWorksPage';
import { ExploreCareersPage } from './pages/public/ExploreCareersPage';
import { LoginPage } from './pages/public/LoginPage';
import { RegisterPage } from './pages/public/RegisterPage';
import { ErrorBanner, LoadingSkeleton } from './components/ui/States';

class RouteErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unable to render this section.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-3xl mx-auto p-6">
          <ErrorBanner
            message={this.state.message}
            onRetry={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy-load workspace & admin routes so initial public bundle stays lean
const OverviewPage = lazy(() =>
  import('./pages/app/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/app/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const DiscoverPage = lazy(() =>
  import('./pages/app/DiscoverPage').then((m) => ({ default: m.DiscoverPage }))
);
const CareerDetailPage = lazy(() =>
  import('./pages/app/CareerDetailPage').then((m) => ({ default: m.CareerDetailPage }))
);
const RoadmapPage = lazy(() =>
  import('./pages/app/RoadmapPage').then((m) => ({ default: m.RoadmapPage }))
);
const LearnPage = lazy(() =>
  import('./pages/app/LearnPage').then((m) => ({ default: m.LearnPage }))
);
const BuildPage = lazy(() =>
  import('./pages/app/BuildPage').then((m) => ({ default: m.BuildPage }))
);
const OpportunitiesPage = lazy(() =>
  import('./pages/app/OpportunitiesPage').then((m) => ({ default: m.OpportunitiesPage }))
);
const IdentityPage = lazy(() =>
  import('./pages/app/IdentityPage').then((m) => ({ default: m.IdentityPage }))
);
const JobsPage = lazy(() =>
  import('./pages/app/JobsPage').then((m) => ({ default: m.JobsPage }))
);
const ApplicationsPage = lazy(() =>
  import('./pages/app/ApplicationsPage').then((m) => ({ default: m.ApplicationsPage }))
);
const CompanionPage = lazy(() =>
  import('./pages/app/CompanionPage').then((m) => ({ default: m.CompanionPage }))
);
const AdminDatasetsPage = lazy(() =>
  import('./pages/admin/AdminDatasetsPage').then((m) => ({ default: m.AdminDatasetsPage }))
);

function WorkspaceShellWithAgent() {
  const { user, status, signOut } = useAuth();
  const { context, openDrawer } = useAgent();
  if (!user) return <Navigate to="/login" replace />;

  return (
    <>
      <WorkspaceLayout
        status={status}
        userLabel={user.display_name}
        isDemo={user.isDemo}
        agentContext={context}
        onOpenDrawer={() => openDrawer()}
        onSignOut={signOut}
      />
      <ContextualAgentDrawer />
    </>
  );
}

function ProtectedWorkspace() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  return (
    <AgentProvider>
      <RouteErrorBoundary>
        <Suspense
          fallback={
            <div className="max-w-4xl mx-auto p-8">
              <LoadingSkeleton rows={4} />
            </div>
          }
        >
          <WorkspaceShellWithAgent />
        </Suspense>
      </RouteErrorBoundary>
    </AgentProvider>
  );
}

function AppRoutes() {
  const { status } = useAuth();

  return (
    <Routes>
      <Route element={<PublicLayout status={status} />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/explore" element={<ExploreCareersPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route path="/app" element={<ProtectedWorkspace />}>
        <Route index element={<Navigate to="/app/overview" replace />} />
        <Route path="overview" element={<OverviewPage />} />
        <Route path="profile" element={<ProfilePage />} />

        {/* Group 1: Discover */}
        <Route path="discover" element={<DiscoverPage />} />
        <Route path="discover/:careerId" element={<CareerDetailPage />} />

        {/* Group 2: Career Development */}
        <Route path="roadmap" element={<RoadmapPage />} />
        <Route path="learn" element={<LearnPage />} />
        <Route path="build" element={<BuildPage />} />

        {/* Group 3: Career Launch */}
        <Route path="identity" element={<IdentityPage />} />
        <Route path="opportunities" element={<OpportunitiesPage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="applications" element={<ApplicationsPage />} />

        {/* Central AI Agent */}
        <Route path="companion" element={<CompanionPage />} />
      </Route>

      <Route path="/admin" element={<ProtectedWorkspace />}>
        <Route index element={<AdminDatasetsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
