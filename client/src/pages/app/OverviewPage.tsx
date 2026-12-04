import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FolderGit2,
  RefreshCw,
  User,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useAgentModule } from '../../context/AgentContext';
import { Badge, Button, buttonClasses, PageHeader, Panel, ProgressBar } from '../../components/ui/Primitives';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  RecordProvenanceBadge,
} from '../../components/ui/States';
import type {
  ApplicationRecord,
  AssessmentRecord,
  CareerRecord,
  CentralizedCareerSummary,
  LearningProgress,
  OpportunityRecord,
  ProjectProgressItem,
  RoadmapRecord,
  StudentProfile,
} from '@shared/types';

interface OverviewResponse {
  profile: StudentProfile;
  targetCareer: CareerRecord | null;
  assessment: AssessmentRecord | null;
  roadmap: RoadmapRecord | null;
  learningProgress: LearningProgress;
  projectProgress: ProjectProgressItem[];
  skillsCompleted: string[];
  skillsRemaining: string[];
  savedOpportunities: OpportunityRecord[];
  applications: ApplicationRecord[];
  resumesCount: number;
  recommendedNextAction: {
    title: string;
    description: string;
    route: string;
  };
  summary?: CentralizedCareerSummary;
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { user, enterDemoMode, resetDemoWorkspace } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  useAgentModule(
    'overview',
    data?.targetCareer
      ? { kind: 'career', id: data.targetCareer.career_id, title: data.targetCareer.role_name }
      : null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyReset, setBusyReset] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OverviewResponse>('/api/workspace/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, user?.uid]);

  const handleDemoAction = async (action: 'populated' | 'fresh', reset = false) => {
    setBusyReset(true);
    try {
      if (reset) {
        await resetDemoWorkspace(action);
      } else {
        await enterDemoMode(action);
      }
      await loadOverview();
    } finally {
      setBusyReset(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error || !data) return <ErrorBanner message={error || 'No data'} onRetry={loadOverview} />;

  const {
    profile,
    targetCareer,
    assessment,
    roadmap,
    learningProgress,
    projectProgress,
    skillsCompleted,
    skillsRemaining,
    savedOpportunities,
    applications,
    recommendedNextAction,
    summary,
  } = data;

  const isFreshUser = !assessment && !targetCareer && profile.technical_skills.length === 0;
  const completedMilestones = roadmap ? roadmap.milestones.filter((m) => m.completed).length : 0;
  const totalMilestones = roadmap ? roadmap.milestones.length : 0;
  const nextMilestone = roadmap?.milestones.find((m) => !m.completed) || null;
  const activeAlerts = summary?.alerts.slice(0, 3) || [];
  const earnedAchievements = summary?.achievements.filter((a) => a.earned) || [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={user?.isDemo ? 'Demo Student Workspace' : 'Student Workspace'}
        title={`Welcome, ${profile.display_name || 'Student'}`}
        description={
          targetCareer
            ? `Active goal: ${targetCareer.role_name} · ${profile.year_of_study || 'Undergraduate'} ${profile.branch || ''}`.trim()
            : 'Complete your profile and career discovery assessment to generate a personalized roadmap.'
        }
        actions={
          user?.isDemo ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busyReset}
                onClick={() =>
                  handleDemoAction(
                    user.uid === 'demo-student-ananya' ? 'fresh' : 'populated',
                    false
                  )
                }
              >
                {user.uid === 'demo-student-ananya'
                  ? 'Switch to Blank Onboarding'
                  : 'Switch to Populated Demo (Ananya)'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyReset}
                onClick={() =>
                  handleDemoAction(
                    user.uid === 'demo-student-ananya' ? 'populated' : 'fresh',
                    true
                  )
                }
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Demo
              </Button>
            </div>
          ) : (
            <Link
              to="/app/profile"
              className={buttonClasses({ variant: 'outline', size: 'sm' })}
            >
              <User className="w-3.5 h-3.5" aria-hidden="true" />
              Edit Profile
            </Link>
          )
        }
      />

      {isFreshUser ? (
        <div className="space-y-5">
          <EmptyState
            icon={<Compass className="w-5 h-5" />}
            title="Start with your guided career assessment"
            description="Your workspace currently has no assessment or target career saved. Update your academic profile or start Discover Careers to receive personalized recommendations grounded in structured datasets."
            actionLabel="Go to My Profile"
            onAction={() => navigate('/app/profile')}
          />
          <div className="grid sm:grid-cols-2 gap-4">
            <Panel>
              <h2 className="text-sm font-semibold text-[#172C43]">Step 1 — Complete Your Profile</h2>
              <p className="text-xs text-[#3E5266] mt-1 leading-relaxed">
                Add your branch, year of study, favourite subjects, and any skills you already know.
              </p>
              <Link
                to="/app/profile"
                className={buttonClasses({ variant: 'outline', size: 'sm', className: 'mt-3' })}
              >
                Update Profile
              </Link>
            </Panel>
            <Panel>
              <h2 className="text-sm font-semibold text-[#172C43]">Step 2 — Discover Careers</h2>
              <p className="text-xs text-[#3E5266] mt-1 leading-relaxed">
                Not sure what role fits yet? Take the structured assessment to compare top 3 and
                alternative engineering career paths.
              </p>
              <Link
                to="/app/discover"
                className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'mt-3' })}
              >
                Open Discover Careers
              </Link>
            </Panel>
          </div>
        </div>
      ) : (
        <>
          {/* Three Core CareerOS Questions + Action Card */}
          <Panel className="bg-[#E8F0EB] border-[#C9DBD1] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#23473D]">
                  Recommended Next Action · What Should I Do Next?
                </p>
                <h2 className="text-base font-semibold text-[#172C43] mt-1">
                  {recommendedNextAction.title}
                </h2>
                <p className="text-xs text-[#263F58] mt-1">{recommendedNextAction.description}</p>
              </div>
              <Link
                to={recommendedNextAction.route}
                className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}
              >
                Open Module
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            {summary && (
              <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#C9DBD1] text-xs">
                <div className="bg-white/80 rounded p-2.5 border border-[#C9DBD1]">
                  <p className="font-semibold text-[#23473D]">Where am I currently?</p>
                  <p className="text-[#172C43] mt-0.5">
                    {summary.overall_readiness_pct}% career readiness · {earnedAchievements.length} achievement(s) earned
                  </p>
                </div>
                <div className="bg-white/80 rounded p-2.5 border border-[#C9DBD1]">
                  <p className="font-semibold text-[#23473D]">What must I achieve next?</p>
                  <p className="text-[#172C43] mt-0.5">
                    {nextMilestone ? `${nextMilestone.week}: ${nextMilestone.title}` : 'Select or advance next target goal'}
                  </p>
                </div>
                <div className="bg-white/80 rounded p-2.5 border border-[#C9DBD1]">
                  <p className="font-semibold text-[#23473D]">By when?</p>
                  <p className="text-[#172C43] mt-0.5">
                    {nextMilestone?.due_date
                      ? `Target due ${nextMilestone.due_date} · ${summary.overdue_count} overdue`
                      : `Weekly deadline ${summary.weekly_plan.completion_deadline}`}
                  </p>
                </div>
              </div>
            )}
          </Panel>

          {activeAlerts.length > 0 && (
            <Panel className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172C43]">Upcoming Deadlines & Alerts</h2>
                <Link to="/app/roadmap" className="text-xs font-medium text-[#527C70] hover:underline">
                  Manage Schedule
                </Link>
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
                {activeAlerts.map((a) => (
                  <Link
                    key={a.id}
                    to={a.route}
                    className={`p-2.5 rounded border block ${
                      a.severity === 'danger'
                        ? 'bg-[#FEF2F2] border-[#FECACA]'
                        : a.severity === 'warning'
                        ? 'bg-[#FEF7E6] border-[#E8C987]'
                        : 'bg-[#F5F6F4] border-[#E1E5E2]'
                    }`}
                  >
                    <p className="font-semibold text-[#172C43]">{a.title}</p>
                    <p className="text-[#263F58] mt-0.5">{a.message}</p>
                  </Link>
                ))}
              </div>
            </Panel>
          )}

          {/* Real Persisted Progress Grid */}
          <div className="grid md:grid-cols-3 gap-4">
            <Panel>
              <p className="text-xs font-medium text-[#4A6075]">Roadmap Progress</p>
              <p className="text-lg font-semibold text-[#172C43] mt-1">
                {roadmap ? `${completedMilestones} of ${totalMilestones} milestones` : 'No roadmap yet'}
              </p>
              {roadmap && (
                <div className="mt-3">
                  <ProgressBar value={completedMilestones} max={totalMilestones} />
                  {nextMilestone && (
                    <p className="text-xs text-[#4A6075] mt-2">
                      Next: <span className="font-medium text-[#172C43]">{nextMilestone.title}</span>
                    </p>
                  )}
                </div>
              )}
            </Panel>

            <Panel>
              <p className="text-xs font-medium text-[#4A6075]">Target Career Skill Match</p>
              <p className="text-lg font-semibold text-[#172C43] mt-1">
                {targetCareer
                  ? `${skillsCompleted.length} of ${skillsCompleted.length + skillsRemaining.length} required skills`
                  : 'Select a target career'}
              </p>
              {targetCareer && (
                <div className="mt-3">
                  <ProgressBar
                    value={skillsCompleted.length}
                    max={skillsCompleted.length + skillsRemaining.length}
                  />
                  <p className="text-xs text-[#4A6075] mt-2">
                    Learning goal: {learningProgress.daily_goal_minutes} mins/day ·{' '}
                    {learningProgress.completed_course_ids.length} course(s) completed
                  </p>
                </div>
              )}
            </Panel>

            <Panel>
              <p className="text-xs font-medium text-[#4A6075]">Portfolio & Applications</p>
              <p className="text-lg font-semibold text-[#172C43] mt-1">
                {projectProgress.filter((p) => p.status === 'completed').length} completed project(s)
              </p>
              <p className="text-xs text-[#4A6075] mt-2">
                {projectProgress.filter((p) => p.status === 'in_progress').length} in progress ·{' '}
                {applications.length} tracked job application(s)
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {applications.map((a) => (
                  <Badge key={a.application_id} tone="neutral">
                    {a.status}: {a.company.split(' ')[0]}
                  </Badge>
                ))}
              </div>
            </Panel>
          </div>

          {/* Skills & Saved Opportunities */}
          <div className="grid lg:grid-cols-2 gap-5">
            <Panel className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#172C43]">Skills Readiness Breakdown</h2>
                <Link to="/app/profile" className="text-xs font-medium text-[#527C70] hover:underline">
                  Update skills
                </Link>
              </div>
              <div>
                <p className="text-xs font-medium text-[#2D5247] mb-1.5">
                  Skills Completed ({skillsCompleted.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {skillsCompleted.length > 0 ? (
                    skillsCompleted.map((s) => (
                      <Badge key={s} tone="sage">
                        <CheckCircle2 className="w-3 h-3" />
                        {s}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-[#4A6075]">No target skills matched yet.</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-[#4A6075] mb-1.5">
                  Skills Remaining ({skillsRemaining.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {skillsRemaining.length > 0 ? (
                    skillsRemaining.map((s) => (
                      <Badge key={s} tone="neutral">
                        {s}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-[#4A6075]">All listed target skills covered.</span>
                  )}
                </div>
              </div>
            </Panel>

            <Panel className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#172C43]">
                  Saved Opportunities ({savedOpportunities.length})
                </h2>
                <Link
                  to="/app/opportunities"
                  className="text-xs font-medium text-[#527C70] hover:underline"
                >
                  View hub
                </Link>
              </div>
              {savedOpportunities.length === 0 ? (
                <p className="text-xs text-[#4A6075]">
                  No opportunities bookmarked yet. Explore hackathons and fellowships in the
                  Opportunities Hub.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {savedOpportunities.map((opp) => (
                    <div
                      key={opp.opportunity_id}
                      className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[#172C43]">{opp.name}</p>
                        <Badge tone={opp.status === 'open' ? 'sage' : 'danger'}>
                          {opp.status === 'open' ? `Due ${opp.deadline}` : 'Closed'}
                        </Badge>
                      </div>
                      <RecordProvenanceBadge record={opp} />
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* Recent Activity */}
          <Panel>
            <div className="flex items-center gap-2 mb-3">
              <FolderGit2 className="w-4 h-4 text-[#527C70]" />
              <h2 className="text-base font-semibold text-[#172C43]">Recent Activity</h2>
            </div>
            {learningProgress.activity_log.length === 0 ? (
              <p className="text-xs text-[#4A6075]">No recorded activity yet.</p>
            ) : (
              <ul className="divide-y divide-[#E1E5E2] text-xs">
                {learningProgress.activity_log.map((item) => (
                  <li key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[#172C43]">{item.action}</span>
                    <span className="text-[#7A8C9E] shrink-0">
                      {new Date(item.timestamp).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
