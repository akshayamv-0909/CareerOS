import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Map,
  PlayCircle,
  RefreshCw,
  Save,
  Square,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import {
  Badge,
  Button,
  Input,
  PageHeader,
  Panel,
  ProgressBar,
  Select,
  Textarea,
} from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type {
  CareerRecord,
  CentralizedCareerSummary,
  CourseRecord,
  LearningPace,
  ProjectRecord,
  RoadmapRecord,
} from '@shared/types';

interface RoadmapResponse {
  roadmap: RoadmapRecord | null;
  targetCareer: CareerRecord | null;
  careers: CareerRecord[];
  courses: CourseRecord[];
  projects: ProjectRecord[];
  summary?: CentralizedCareerSummary;
}

export function RoadmapPage() {
  const [data, setData] = useState<RoadmapResponse | null>(null);
  useAgentModule(
    'roadmap',
    data?.targetCareer
      ? { kind: 'career', id: data.targetCareer.career_id, title: data.targetCareer.role_name }
      : null
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedCareerId, setSelectedCareerId] = useState('ai-ml-engineer');
  const [learningPace, setLearningPace] = useState<LearningPace>('balanced');
  const [weeklyHours, setWeeklyHours] = useState(8);
  const [expandedMs, setExpandedMs] = useState<Record<string, boolean>>({});
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, { note: string; url: string }>>({});
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    milestoneId: string;
    taskId?: string;
    date: string;
    title: string;
  } | null>(null);

  const [editingGoals, setEditingGoals] = useState(false);
  const [shortGoalsText, setShortGoalsText] = useState('');
  const [longGoalsText, setLongGoalsText] = useState('');

  const loadRoadmap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<RoadmapResponse>('/api/roadmap');
      setData(res);
      if (res.roadmap) {
        setSelectedCareerId(res.roadmap.career_id);
        setLearningPace(res.roadmap.learning_pace || 'balanced');
        setWeeklyHours(res.roadmap.weekly_study_hours || 8);
        setShortGoalsText(res.roadmap.short_term_goals.join('\n'));
        setLongGoalsText(res.roadmap.long_term_goals.join('\n'));
        const firstOpen = res.roadmap.milestones.find((m) => !m.completed) || res.roadmap.milestones[0];
        if (firstOpen) {
          setExpandedMs((prev) => (Object.keys(prev).length === 0 ? { [firstOpen.id]: true } : prev));
        }
      } else if (res.careers.length > 0) {
        setSelectedCareerId(res.careers[0].career_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load roadmap');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoadmap();
  }, [loadRoadmap]);

  const handleGenerate = async (careerId: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ roadmap: RoadmapRecord; targetCareer: CareerRecord }>(
        '/api/roadmap/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            career_id: careerId,
            learning_pace: learningPace,
            weekly_study_hours: weeklyHours,
          }),
        }
      );
      setData((prev) =>
        prev ? { ...prev, roadmap: res.roadmap, targetCareer: res.targetCareer } : prev
      );
      setShortGoalsText(res.roadmap.short_term_goals.join('\n'));
      setLongGoalsText(res.roadmap.long_term_goals.join('\n'));
      if (res.roadmap.milestones[0]) {
        setExpandedMs({ [res.roadmap.milestones[0].id]: true });
      }
      setFeedback(`Generated ${res.roadmap.milestones.length}-phase personalised roadmap for ${res.targetCareer.role_name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate roadmap');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMilestone = async (milestoneId: string, currentCompleted: boolean) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ roadmap: RoadmapRecord }>('/api/roadmap', {
        method: 'PATCH',
        body: JSON.stringify({ milestoneId, completed: !currentCompleted }),
      });
      setData((prev) => (prev ? { ...prev, roadmap: res.roadmap } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update milestone');
    }
  };

  const handleTaskAction = async (
    milestoneId: string,
    taskId: string,
    taskStatus: 'pending' | 'in_progress' | 'completed'
  ) => {
    setError(null);
    setFeedback(null);
    const draft = evidenceDrafts[taskId];
    try {
      const res = await apiFetch<{ roadmap: RoadmapRecord }>('/api/roadmap', {
        method: 'PATCH',
        body: JSON.stringify({
          milestoneId,
          taskId,
          taskStatus,
          ...(draft?.note ? { evidence_note: draft.note } : {}),
          ...(draft?.url ? { evidence_url: draft.url } : {}),
        }),
      });
      setData((prev) => (prev ? { ...prev, roadmap: res.roadmap } : prev));
      setFeedback(
        taskStatus === 'completed'
          ? 'Task marked completed and saved to your career roadmap.'
          : taskStatus === 'in_progress'
          ? 'Task started.'
          : 'Task reopened.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task');
    }
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ roadmap: RoadmapRecord }>('/api/roadmap', {
        method: 'PATCH',
        body: JSON.stringify({
          milestoneId: rescheduleTarget.milestoneId,
          ...(rescheduleTarget.taskId ? { taskId: rescheduleTarget.taskId } : {}),
          rescheduleDueDate: rescheduleTarget.date,
          confirmReschedule: true,
        }),
      });
      setData((prev) => (prev ? { ...prev, roadmap: res.roadmap } : prev));
      setFeedback(`Rescheduled "${rescheduleTarget.title}" to ${rescheduleTarget.date} (original deadline preserved).`);
      setRescheduleTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reschedule deadline');
    }
  };

  const handleSaveGoals = async () => {
    setBusy(true);
    setError(null);
    try {
      const short_term_goals = shortGoalsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const long_term_goals = longGoalsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ roadmap: RoadmapRecord }>('/api/roadmap', {
        method: 'PATCH',
        body: JSON.stringify({ short_term_goals, long_term_goals }),
      });
      setData((prev) => (prev ? { ...prev, roadmap: res.roadmap } : prev));
      setEditingGoals(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save goals');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (!data) return <ErrorBanner message={error || 'Unable to load roadmap'} onRetry={loadRoadmap} />;

  const { roadmap, careers, courses, projects, summary } = data;
  const completedCount = roadmap ? roadmap.milestones.filter((m) => m.completed).length : 0;
  const upcomingMilestones = roadmap ? roadmap.milestones.filter((m) => !m.completed) : [];
  const achievements = summary?.achievements || [];
  const earnedCount = achievements.filter((a) => a.earned).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Module 02 · Personal Career Roadmap"
        title={roadmap ? `Roadmap: ${roadmap.career_name}` : 'Personal Career Roadmap'}
        description="Your central source of truth connecting courses, portfolio builds, deadlines, and job readiness."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target career"
              value={selectedCareerId}
              onChange={(e) => setSelectedCareerId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-[#E1E5E2] rounded-md text-[#172C43]"
            >
              {careers.map((c) => (
                <option key={c.career_id} value={c.career_id}>
                  {c.role_name}
                </option>
              ))}
            </select>
            <select
              aria-label="Learning pace"
              value={learningPace}
              onChange={(e) => setLearningPace(e.target.value as LearningPace)}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E1E5E2] rounded-md text-[#172C43]"
            >
              <option value="steady">Steady Pace</option>
              <option value="balanced">Balanced Pace</option>
              <option value="intensive">Intensive Pace</option>
            </select>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => handleGenerate(selectedCareerId)}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              {roadmap ? 'Regenerate Roadmap' : 'Generate Roadmap'}
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}
      {feedback && (
        <div role="status" className="p-3 rounded-md bg-[#E8F0EB] border border-[#C9DBD1] text-xs text-[#23473D]">
          {feedback}
        </div>
      )}

      {!roadmap ? (
        <div className="space-y-4">
          <EmptyState
            icon={<Map className="w-5 h-5" />}
            title="No career roadmap generated yet"
            description="Complete Discover Careers to find your best-matching paths, or select a career above to generate a personalized step-by-step milestone plan."
            actionLabel="Generate Roadmap for Selected Career"
            onAction={() => handleGenerate(selectedCareerId)}
          />
          <div className="text-center">
            <Link to="/app/discover" className="text-xs font-medium text-[#527C70] hover:underline">
              Not sure which career to pick? Take the Guided Career Assessment →
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Progress + Upcoming Focus + Readiness */}
          <div className="grid md:grid-cols-3 gap-4">
            <Panel className="md:col-span-2 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#172C43]">Overall Completion & Readiness</h2>
                <span className="text-xs text-[#4A6075]">
                  {completedCount} of {roadmap.milestones.length} phases completed
                  {summary ? ` · ${summary.overall_readiness_pct}% overall career readiness` : ''}
                </span>
              </div>
              <ProgressBar value={completedCount} max={Math.max(1, roadmap.milestones.length)} />
              <div className="flex flex-wrap gap-3 text-xs text-[#4A6075]">
                <span>Pace: <strong className="text-[#172C43] capitalize">{roadmap.learning_pace || learningPace}</strong> ({roadmap.weekly_study_hours || weeklyHours} hrs/wk)</span>
                {summary && (
                  <>
                    <span>· Upcoming deadlines: <strong className="text-[#172C43]">{summary.upcoming_deadlines_count}</strong></span>
                    <span>· Overdue: <strong className={summary.overdue_count > 0 ? 'text-[#991B1B]' : 'text-[#23473D]'}>{summary.overdue_count}</strong></span>
                  </>
                )}
              </div>
            </Panel>

            <Panel className="bg-[#E8F0EB] border-[#C9DBD1] space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2D5247]">
                Upcoming Focus
              </p>
              {upcomingMilestones.length > 0 ? (
                <>
                  <p className="text-sm font-semibold text-[#172C43]">
                    {upcomingMilestones[0].week}: {upcomingMilestones[0].title}
                  </p>
                  <p className="text-xs text-[#263F58]">
                    Skills: {upcomingMilestones[0].skills.join(', ')}
                  </p>
                  {upcomingMilestones[0].due_date && (
                    <p className="text-[11px] font-medium text-[#23473D]">
                      Target deadline: {upcomingMilestones[0].due_date}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm font-semibold text-[#172C43]">
                  All roadmap milestones completed!
                </p>
              )}
            </Panel>
          </div>

          {rescheduleTarget && (
            <Panel className="bg-[#FEF7E6] border-[#E8C987] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#6E4000]">
                  Confirm Schedule Change: {rescheduleTarget.title}
                </p>
                <span className="text-[11px] text-[#6E4000]">Original deadlines are always preserved in history.</span>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  label="New target due date"
                  type="date"
                  value={rescheduleTarget.date}
                  onChange={(e) =>
                    setRescheduleTarget((prev) => (prev ? { ...prev, date: e.target.value } : null))
                  }
                />
                <Button size="sm" variant="secondary" onClick={handleConfirmReschedule}>
                  Confirm Reschedule
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRescheduleTarget(null)}>
                  Cancel
                </Button>
              </div>
            </Panel>
          )}

          {/* Achievements Strip */}
          {achievements.length > 0 && (
            <Panel className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#527C70]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#172C43]">
                    Career Achievements ({earnedCount} of {achievements.length} unlocked)
                  </h2>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {achievements.slice(0, 6).map((ach) => (
                  <div
                    key={ach.id}
                    className={`p-2.5 rounded border ${
                      ach.earned
                        ? 'bg-[#E8F0EB] border-[#C9DBD1] text-[#172C43]'
                        : 'bg-[#F5F6F4] border-[#E1E5E2] text-[#4A6075]'
                    }`}
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      {ach.earned && <CheckCircle2 className="w-3.5 h-3.5 text-[#3E6358]" aria-hidden="true" />}
                      {ach.title}
                    </p>
                    <p className="text-[11px] mt-0.5">{ach.criteria}</p>
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {/* Short-term & Long-term Goals */}
          <Panel className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#172C43]">Short-Term & Long-Term Goals</h2>
              {!editingGoals ? (
                <Button size="sm" variant="outline" onClick={() => setEditingGoals(true)}>
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit Goals
                </Button>
              ) : (
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditingGoals(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={handleSaveGoals}>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    Save Goals
                  </Button>
                </div>
              )}
            </div>

            {editingGoals ? (
              <div className="grid md:grid-cols-2 gap-4">
                <Textarea
                  label="Short-Term Goals (one per line)"
                  rows={4}
                  value={shortGoalsText}
                  onChange={(e) => setShortGoalsText(e.target.value)}
                />
                <Textarea
                  label="Long-Term Goals (one per line)"
                  rows={4}
                  value={longGoalsText}
                  onChange={(e) => setLongGoalsText(e.target.value)}
                />
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md">
                  <p className="font-semibold text-[#172C43] mb-2">Short-Term Goals</p>
                  <ul className="list-disc pl-4 space-y-1 text-[#263F58]">
                    {roadmap.short_term_goals.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md">
                  <p className="font-semibold text-[#172C43] mb-2">Long-Term Goals</p>
                  <ul className="list-disc pl-4 space-y-1 text-[#263F58]">
                    {roadmap.long_term_goals.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </Panel>

          {/* Phases & Interactive Tasks */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-[#172C43]">Personalised Phases & Tasks</h2>
            {roadmap.milestones.map((ms) => {
              const linkedCourses = courses.filter((c) =>
                ms.recommended_course_ids.includes(c.course_id)
              );
              const linkedProjects = projects.filter((p) =>
                ms.suggested_project_ids.includes(p.project_id)
              );
              const isExpanded = Boolean(expandedMs[ms.id]);

              return (
                <Panel
                  key={ms.id}
                  className={ms.completed ? 'bg-[#F5F6F4] border-[#C9DBD1]' : 'bg-white'}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={ms.completed}
                      onClick={() => handleToggleMilestone(ms.id, ms.completed)}
                      className="mt-0.5 text-[#3E6358] hover:text-[#172C43]"
                      aria-label={`Toggle milestone ${ms.title}`}
                    >
                      {ms.completed ? (
                        <CheckSquare className="w-5 h-5" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>

                    <div className="flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={ms.completed ? 'sage' : 'navy'}>{ms.week}</Badge>
                          {ms.priority && <Badge tone={ms.priority === 'high' ? 'amber' : 'neutral'}>{ms.priority} priority</Badge>}
                          <h3
                            className={`text-sm font-semibold ${
                              ms.completed ? 'line-through text-[#4A6075]' : 'text-[#172C43]'
                            }`}
                          >
                            {ms.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          {ms.due_date && (
                            <span className="text-[11px] text-[#4A6075]">
                              Due {ms.due_date}
                              {ms.original_due_date && ms.original_due_date !== ms.due_date
                                ? ` (orig ${ms.original_due_date})`
                                : ''}
                            </span>
                          )}
                          {ms.completed && ms.completed_at && (
                            <span className="text-[11px] text-[#2D5247]">
                              Completed {new Date(ms.completed_at).toLocaleDateString()}
                            </span>
                          )}
                          {(ms.tasks?.length || ms.learning_objectives?.length) ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setExpandedMs((prev) => ({ ...prev, [ms.id]: !prev[ms.id] }))
                              }
                            >
                              {isExpanded ? (
                                <>
                                  Hide Details <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                </>
                              ) : (
                                <>
                                  Open Phase <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                </>
                              )}
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <p className="text-xs text-[#4A6075] leading-relaxed">{ms.description}</p>

                      <div className="flex flex-wrap gap-1.5">
                        {ms.skills.map((s) => (
                          <Badge key={s} tone="neutral">
                            {s}
                          </Badge>
                        ))}
                        {ms.estimated_duration && (
                          <Badge tone="neutral">{ms.estimated_duration}</Badge>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-[#E1E5E2] space-y-4 text-xs">
                          <div className="grid sm:grid-cols-2 gap-3">
                            {ms.learning_objectives && ms.learning_objectives.length > 0 && (
                              <div className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded">
                                <p className="font-semibold text-[#172C43] mb-1">Learning Objectives</p>
                                <ul className="list-disc pl-4 space-y-0.5 text-[#263F58]">
                                  {ms.learning_objectives.map((o, idx) => (
                                    <li key={idx}>{o}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            <div className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded space-y-1">
                              {ms.expected_deliverables && ms.expected_deliverables.length > 0 && (
                                <>
                                  <p className="font-semibold text-[#172C43]">Expected Deliverable</p>
                                  <p className="text-[#263F58]">{ms.expected_deliverables.join('; ')}</p>
                                </>
                              )}
                              {ms.completion_criteria && (
                                <p className="text-[#4A6075]">
                                  <strong className="text-[#172C43]">Criteria:</strong> {ms.completion_criteria}
                                </p>
                              )}
                            </div>
                          </div>

                          {ms.tasks && ms.tasks.length > 0 && (
                            <div className="space-y-2">
                              <p className="font-semibold text-[#172C43]">Actionable Tasks & Evidence</p>
                              {ms.tasks.map((task) => {
                                const draft = evidenceDrafts[task.id] || {
                                  note: task.evidence_note || '',
                                  url: task.evidence_url || '',
                                };
                                return (
                                  <div
                                    key={task.id}
                                    className="p-3 bg-white border border-[#E1E5E2] rounded space-y-2"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge tone={task.status === 'completed' ? 'sage' : task.status === 'in_progress' ? 'navy' : 'neutral'}>
                                          {task.status.replace('_', ' ')}
                                        </Badge>
                                        <Badge tone="neutral">{task.cadence}</Badge>
                                        <span className="font-semibold text-[#172C43]">{task.title}</span>
                                      </div>
                                      <span className="text-[11px] text-[#4A6075]">
                                        Due {task.due_date}
                                        {task.original_due_date && task.original_due_date !== task.due_date
                                          ? ` (orig ${task.original_due_date})`
                                          : ''}
                                      </span>
                                    </div>

                                    <p className="text-[#263F58]"><strong>What to do:</strong> {task.what_to_do}</p>
                                    <p className="text-[#4A6075]"><strong>Why it matters:</strong> {task.why_it_matters}</p>
                                    <p className="text-[#4A6075]"><strong>Measured by:</strong> {task.completion_criteria}</p>

                                    {task.status !== 'completed' && (
                                      <div className="grid sm:grid-cols-2 gap-2 pt-1">
                                        <Input
                                          label="Completion note / evidence"
                                          placeholder="Describe what you built or learned..."
                                          value={draft.note}
                                          onChange={(e) =>
                                            setEvidenceDrafts((prev) => ({
                                              ...prev,
                                              [task.id]: { ...draft, note: e.target.value },
                                            }))
                                          }
                                        />
                                        <Input
                                          label="Deliverable / repo URL (optional)"
                                          placeholder="https://github.com/..."
                                          value={draft.url}
                                          onChange={(e) =>
                                            setEvidenceDrafts((prev) => ({
                                              ...prev,
                                              [task.id]: { ...draft, url: e.target.value },
                                            }))
                                          }
                                        />
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                      {task.status === 'pending' && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleTaskAction(ms.id, task.id, 'in_progress')}
                                        >
                                          <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                          Start Task
                                        </Button>
                                      )}
                                      {task.status !== 'completed' && (
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          onClick={() => handleTaskAction(ms.id, task.id, 'completed')}
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                          Complete Task
                                        </Button>
                                      )}
                                      {task.status !== 'completed' && (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() =>
                                            setRescheduleTarget({
                                              milestoneId: ms.id,
                                              taskId: task.id,
                                              date: task.due_date,
                                              title: task.title,
                                            })
                                          }
                                        >
                                          <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                                          Reschedule
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {(linkedCourses.length > 0 || linkedProjects.length > 0) && (
                        <div className="pt-2 border-t border-[#E1E5E2] grid sm:grid-cols-2 gap-3 text-xs">
                          {linkedCourses.length > 0 && (
                            <div>
                              <p className="font-medium text-[#172C43] mb-1">Recommended Courses</p>
                              <ul className="space-y-1">
                                {linkedCourses.map((c) => (
                                  <li key={c.course_id} className="flex flex-wrap items-center gap-2">
                                    <a
                                      href={c.resource_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[#527C70] hover:underline"
                                    >
                                      {c.course_name} ({c.provider})
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                    <Link to="/app/learn" className="text-[11px] font-medium text-[#172C43] underline">
                                      Learn →
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {linkedProjects.length > 0 && (
                            <div>
                              <p className="font-medium text-[#172C43] mb-1">Suggested Project</p>
                              <ul className="space-y-1 text-[#263F58]">
                                {linkedProjects.map((p) => (
                                  <li key={p.project_id} className="flex flex-wrap items-center gap-2">
                                    <span>{p.title} ({p.difficulty})</span>
                                    <Link to="/app/build" className="text-[11px] font-medium text-[#172C43] underline">
                                      Open Studio →
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
