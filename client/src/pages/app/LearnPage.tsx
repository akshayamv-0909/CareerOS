import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle2, CheckSquare, ExternalLink, Plus, RefreshCw, Square } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../../services/api';
import { useAgent, useAgentModule } from '../../context/AgentContext';
import { Badge, Button, Input, PageHeader, Panel, ProgressBar } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type {
  CareerRecord,
  CourseRecord,
  LearningProgress,
  SkillGapDetail,
  WeeklyActionPlan,
} from '@shared/types';

interface RankedCourse extends CourseRecord {
  covers_missing_skills: string[];
  relevance_score: number;
  connected_milestones?: { id: string; title: string; week: string; completed: boolean }[];
}

interface LearnResponse {
  targetCareer: CareerRecord;
  matchingSkills: string[];
  missingSkills: string[];
  skillBreakdown?: SkillGapDetail[];
  courses: RankedCourse[];
  learningProgress: LearningProgress;
  weeklyPlan?: WeeklyActionPlan;
}

export function LearnPage() {
  useAgentModule('learn', null);
  const { openDrawer } = useAgent();
  const [data, setData] = useState<LearnResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newTask, setNewTask] = useState('');
  const [dailyGoal, setDailyGoal] = useState(30);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<LearnResponse>('/api/learn');
      setData(res);
      setDailyGoal(res.learningProgress.daily_goal_minutes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load learning hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCourseAction = async (endpoint: '/api/learn/enroll' | '/api/learn/complete', courseId: string) => {
    setFeedback(null);
    const res = await apiFetch<{ learningProgress: LearningProgress; weeklyPlan?: WeeklyActionPlan }>(
      endpoint,
      {
        method: 'POST',
        body: JSON.stringify({ course_id: courseId }),
      }
    );
    setData((prev) =>
      prev
        ? {
            ...prev,
            learningProgress: res.learningProgress,
            weeklyPlan: res.weeklyPlan || prev.weeklyPlan,
          }
        : prev
    );
    setFeedback(
      endpoint === '/api/learn/complete'
        ? 'Course progress saved and synced with your connected roadmap milestones.'
        : 'Course started and added to your active learning tracker.'
    );
  };

  const handleWeeklyReview = async (confirmShift = false) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ review: { summary: string; schedule_impact: string }; learningProgress: LearningProgress; weeklyPlan?: WeeklyActionPlan }>(
        '/api/learn/weekly-review',
        {
          method: 'POST',
          body: JSON.stringify({ confirmShift }),
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              learningProgress: res.learningProgress,
              weeklyPlan: res.weeklyPlan || prev.weeklyPlan,
            }
          : prev
      );
      setFeedback(`${res.review.summary} ${res.review.schedule_impact}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete weekly review');
    }
  };

  const handleToggleWeekly = async (itemId: string) => {
    const res = await apiFetch<{ learningProgress: LearningProgress }>('/api/learn/goals', {
      method: 'PATCH',
      body: JSON.stringify({ toggleItemId: itemId }),
    });
    setData((prev) => (prev ? { ...prev, learningProgress: res.learningProgress } : prev));
  };

  const handleAddWeekly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    const res = await apiFetch<{ learningProgress: LearningProgress }>('/api/learn/goals', {
      method: 'PATCH',
      body: JSON.stringify({
        newTaskTitle: newTask.trim(),
        newTaskSkill: data?.missingSkills[0] || 'Core Skill',
        daily_goal_minutes: dailyGoal,
      }),
    });
    setData((prev) => (prev ? { ...prev, learningProgress: res.learningProgress } : prev));
    setNewTask('');
  };

  const handleSaveDailyGoal = async () => {
    const res = await apiFetch<{ learningProgress: LearningProgress }>('/api/learn/goals', {
      method: 'PATCH',
      body: JSON.stringify({ daily_goal_minutes: Number(dailyGoal) || 30 }),
    });
    setData((prev) => (prev ? { ...prev, learningProgress: res.learningProgress } : prev));
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error || !data) return <ErrorBanner message={error || 'Unable to load courses'} onRetry={load} />;

  const { targetCareer, matchingSkills, missingSkills, skillBreakdown = [], courses, learningProgress, weeklyPlan } = data;
  const chartData = [
    { name: 'Acquired Skills', count: matchingSkills.length },
    { name: 'Missing Skills', count: missingSkills.length },
    { name: 'Courses Enrolled', count: learningProgress.enrolled_course_ids.length },
    { name: 'Courses Done', count: learningProgress.completed_course_ids.length },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="2. Career Development · Learn & Upskill"
        title="Learning Hub & Skill-Gap Tracker"
        description={`Verified courses and weekly study goals aligned with ${targetCareer.role_name}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/app/roadmap" className="text-xs font-medium px-3 py-1.5 border border-[#E1E5E2] bg-white rounded-md text-[#172C43] hover:bg-[#F5F6F4]">
              View Roadmap
            </Link>
            <Button variant="outline" size="sm" onClick={() => openDrawer()}>
              Ask Companion for Study Plan
            </Button>
          </div>
        }
      />

      {feedback && (
        <div role="status" className="p-3 rounded-md bg-[#E8F0EB] border border-[#C9DBD1] text-xs text-[#23473D]">
          {feedback}
        </div>
      )}

      {/* Skill Gap + Chart + Weekly Plan */}
      <div className="grid lg:grid-cols-12 gap-5">
        <Panel className="lg:col-span-5 space-y-4">
          <h2 className="text-base font-semibold text-[#172C43]">
            Skill Gap: {targetCareer.role_name}
          </h2>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <XAxis
                  dataKey="name"
                  interval={0}
                  tick={{ fontSize: 10, fill: '#263F58' }}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#263F58' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#527C70" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 text-xs">
            <p className="font-medium text-[#172C43]">
              Priority Missing Skills ({missingSkills.length}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {missingSkills.length > 0 ? (
                missingSkills.map((s) => (
                  <Badge key={s} tone="amber">
                    {s}
                  </Badge>
                ))
              ) : (
                <Badge tone="sage">All core skills acquired</Badge>
              )}
            </div>
          </div>
        </Panel>

        <Panel className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#172C43]">Daily Goal & Weekly Plan</h2>
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="daily-goal-mins" className="text-[#3E5266]">
                Daily target (mins):
              </label>
              <input
                id="daily-goal-mins"
                type="number"
                min={10}
                max={360}
                value={dailyGoal}
                onChange={(e) => setDailyGoal(Number(e.target.value))}
                className="w-16 px-2 py-1 border border-[#E1E5E2] rounded text-xs"
              />
              <Button size="sm" variant="outline" onClick={handleSaveDailyGoal}>
                Save
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {learningProgress.weekly_plan_items.length === 0 ? (
              <p className="text-xs text-[#3E5266]">
                No weekly learning tasks yet. Add one below or ask AI Career Companion to generate a
                3-task weekly plan.
              </p>
            ) : (
              learningProgress.weekly_plan_items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={item.done}
                  onClick={() => handleToggleWeekly(item.id)}
                  className="w-full flex items-start gap-2.5 p-2.5 bg-[#F5F6F4] hover:bg-[#E8F0EB]/60 border border-[#E1E5E2] rounded-md text-left text-xs"
                >
                  {item.done ? (
                    <CheckSquare className="w-4 h-4 text-[#3E6358] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Square className="w-4 h-4 text-[#3E5266] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="flex-1">
                    <span className={item.done ? 'line-through text-[#3E5266]' : 'text-[#172C43] font-medium'}>
                      {item.title}
                    </span>
                    <span className="ml-2 text-[11px] text-[#3E6358]">({item.skill})</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <form onSubmit={handleAddWeekly} className="flex gap-2 pt-2 border-t border-[#E1E5E2]">
            <div className="flex-1">
              <Input
                placeholder="Add a weekly learning goal..."
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Task
            </Button>
          </form>

          {weeklyPlan && (
            <div className="pt-3 border-t border-[#E1E5E2] space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#172C43]">
                  Weekly Objective: <span className="font-normal text-[#263F58]">{weeklyPlan.weekly_objective}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => handleWeeklyReview(false)}>
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    End-of-Week Review
                  </Button>
                  {weeklyPlan.delayed_tasks_count > 0 && (
                    <Button size="sm" variant="secondary" onClick={() => handleWeeklyReview(true)}>
                      Rebalance {weeklyPlan.delayed_tasks_count} Overdue
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-[#4A6075]">
                Completion deadline: <strong className="text-[#172C43]">{weeklyPlan.completion_deadline}</strong> · Study target: {weeklyPlan.weekly_study_hours} hrs/wk
              </p>
            </div>
          )}
        </Panel>
      </div>

      {/* Required Career Skills Proficiency Breakdown */}
      {skillBreakdown.length > 0 && (
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">
            Required Skill Proficiency vs Target Role ({targetCareer.role_name})
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {skillBreakdown.map((sk) => (
              <div key={sk.skill} className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#172C43]">{sk.skill}</span>
                  <Badge tone={sk.status === 'mastered' ? 'sage' : sk.status === 'in_progress' ? 'navy' : 'amber'}>
                    {sk.status.replace('_', ' ')}
                  </Badge>
                </div>
                <ProgressBar value={sk.current_proficiency} max={100} />
                <p className="text-[11px] text-[#4A6075]">
                  Current {sk.current_proficiency}% · Target {sk.required_proficiency}%
                  {sk.gap_pct > 0 ? ` · Gap ${sk.gap_pct}%` : ' · Ready'}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Verified Course Catalog */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-[#172C43]">
          Career-Aligned Verified Courses ({courses.length})
        </h2>
        <div className="grid md:grid-cols-2 gap-4">
          {courses.map((course) => {
            const isEnrolled = learningProgress.enrolled_course_ids.includes(course.course_id);
            const isDone = learningProgress.completed_course_ids.includes(course.course_id);

            return (
              <Panel key={course.course_id} className="flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#527C70]">{course.provider}</p>
                      <h3 className="text-sm font-semibold text-[#172C43]">{course.course_name}</h3>
                    </div>
                    <Badge tone="neutral">
                      {course.difficulty} · {course.duration}
                    </Badge>
                  </div>

                  {course.covers_missing_skills.length > 0 && (
                    <p className="text-xs text-[#2D5247] bg-[#E8F0EB] px-2.5 py-1 rounded">
                      Closes skill gap: {course.covers_missing_skills.join(', ')}
                    </p>
                  )}

                  {course.connected_milestones && course.connected_milestones.length > 0 && (
                    <p className="text-[11px] text-[#3E5266]">
                      Roadmap milestone: <Link to="/app/roadmap" className="font-medium text-[#172C43] underline">{course.connected_milestones[0].week}: {course.connected_milestones[0].title}</Link>
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {course.related_skills.map((s) => (
                      <Badge key={s} tone="neutral">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E1E5E2] space-y-2.5">
                  <RecordProvenanceBadge record={course} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={course.resource_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        if (!isEnrolled && !isDone) {
                          void handleCourseAction('/api/learn/enroll', course.course_id);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#172C43] hover:underline"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#527C70]" aria-hidden="true" />
                      Start Learning (Official Course)
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>

                    <div className="flex gap-1.5">
                      {!isEnrolled && !isDone && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleCourseAction('/api/learn/enroll', course.course_id)}
                        >
                          Save / Enrol
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={isDone ? 'secondary' : 'outline'}
                        onClick={() => handleCourseAction('/api/learn/complete', course.course_id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {isDone ? 'Completed' : 'Mark Complete'}
                      </Button>
                    </div>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
    </div>
  );
}
