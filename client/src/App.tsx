import React from 'react';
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
import { OverviewPage } from './pages/app/OverviewPage';
import { ProfilePage } from './pages/app/ProfilePage';
import { DiscoverPage } from './pages/app/DiscoverPage';
import { CareerDetailPage } from './pages/app/CareerDetailPage';
import { RoadmapPage } from './pages/app/RoadmapPage';
import { LearnPage } from './pages/app/LearnPage';
import { BuildPage } from './pages/app/BuildPage';
import { OpportunitiesPage } from './pages/app/OpportunitiesPage';
import { IdentityPage } from './pages/app/IdentityPage';
import { JobsPage } from './pages/app/JobsPage';
import { ApplicationsPage } from './pages/app/ApplicationsPage';
import { CompanionPage } from './pages/app/CompanionPage';
import { AdminDatasetsPage } from './pages/admin/AdminDatasetsPage';
import { LoadingSkeleton } from './components/ui/States';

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
      <WorkspaceShellWithAgent />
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
