import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckSquare,
  Edit3,
  ExternalLink,
  Map,
  RefreshCw,
  Save,
  Square,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import {
  Badge,
  Button,
  PageHeader,
  Panel,
  ProgressBar,
  Textarea,
} from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type { CareerRecord, CourseRecord, ProjectRecord, RoadmapRecord } from '@shared/types';

interface RoadmapResponse {
  roadmap: RoadmapRecord | null;
  targetCareer: CareerRecord | null;
  careers: CareerRecord[];
  courses: CourseRecord[];
  projects: ProjectRecord[];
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
  const [selectedCareerId, setSelectedCareerId] = useState('ai-ml-engineer');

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
        setShortGoalsText(res.roadmap.short_term_goals.join('\n'));
        setLongGoalsText(res.roadmap.long_term_goals.join('\n'));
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
    try {
      const res = await apiFetch<{ roadmap: RoadmapRecord; targetCareer: CareerRecord }>(
        '/api/roadmap/generate',
        {
          method: 'POST',
          body: JSON.stringify({ career_id: careerId }),
        }
      );
      setData((prev) =>
        prev ? { ...prev, roadmap: res.roadmap, targetCareer: res.targetCareer } : prev
      );
      setShortGoalsText(res.roadmap.short_term_goals.join('\n'));
      setLongGoalsText(res.roadmap.long_term_goals.join('\n'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate roadmap');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMilestone = async (milestoneId: string, currentCompleted: boolean) => {
    setError(null);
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

  const { roadmap, careers, courses, projects } = data;
  const completedCount = roadmap ? roadmap.milestones.filter((m) => m.completed).length : 0;
  const upcomingMilestones = roadmap ? roadmap.milestones.filter((m) => !m.completed) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Module 02 · Personal Career Roadmap"
        title={roadmap ? `Roadmap: ${roadmap.career_name}` : 'Personal Career Roadmap'}
        description="A structured milestone plan generated around your current skills and target career, persisted to your profile."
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
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => handleGenerate(selectedCareerId)}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {roadmap ? 'Regenerate Roadmap' : 'Generate Roadmap'}
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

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
          {/* Progress + Upcoming Tasks */}
          <div className="grid md:grid-cols-3 gap-4">
            <Panel className="md:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#172C43]">Overall Completion</h2>
                <span className="text-xs text-[#4A6075]">
                  {completedCount} of {roadmap.milestones.length} milestones completed
                </span>
              </div>
              <ProgressBar value={completedCount} max={roadmap.milestones.length} />
              <p className="text-xs text-[#4A6075]">
                Last updated {new Date(roadmap.updated_at).toLocaleString()}
              </p>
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
                </>
              ) : (
                <p className="text-sm font-semibold text-[#172C43]">
                  All roadmap milestones completed!
                </p>
              )}
            </Panel>
          </div>

          {/* Short-term & Long-term Goals */}
          <Panel className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#172C43]">Short-Term & Long-Term Goals</h2>
              {!editingGoals ? (
                <Button size="sm" variant="outline" onClick={() => setEditingGoals(true)}>
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Goals
                </Button>
              ) : (
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditingGoals(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={handleSaveGoals}>
                    <Save className="w-3.5 h-3.5" />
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

          {/* Weekly Milestones */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-[#172C43]">Weekly Milestones</h2>
            {roadmap.milestones.map((ms) => {
              const linkedCourses = courses.filter((c) =>
                ms.recommended_course_ids.includes(c.course_id)
              );
              const linkedProjects = projects.filter((p) =>
                ms.suggested_project_ids.includes(p.project_id)
              );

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

                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={ms.completed ? 'sage' : 'navy'}>{ms.week}</Badge>
                          <h3
                            className={`text-sm font-semibold ${
                              ms.completed ? 'line-through text-[#4A6075]' : 'text-[#172C43]'
                            }`}
                          >
                            {ms.title}
                          </h3>
                        </div>
                        {ms.completed && ms.completed_at && (
                          <span className="text-[11px] text-[#2D5247]">
                            Completed {new Date(ms.completed_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#4A6075] leading-relaxed">{ms.description}</p>

                      <div className="flex flex-wrap gap-1.5">
                        {ms.skills.map((s) => (
                          <Badge key={s} tone="neutral">
                            {s}
                          </Badge>
                        ))}
                      </div>

                      {(linkedCourses.length > 0 || linkedProjects.length > 0) && (
                        <div className="pt-2 border-t border-[#E1E5E2] grid sm:grid-cols-2 gap-3 text-xs">
                          {linkedCourses.length > 0 && (
                            <div>
                              <p className="font-medium text-[#172C43] mb-1">Recommended Courses</p>
                              <ul className="space-y-1">
                                {linkedCourses.map((c) => (
                                  <li key={c.course_id}>
                                    <a
                                      href={c.resource_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[#527C70] hover:underline"
                                    >
                                      {c.course_name} ({c.provider})
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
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
                                  <li key={p.project_id}>
                                    {p.title} ({p.difficulty})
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
