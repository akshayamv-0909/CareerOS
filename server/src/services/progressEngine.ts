import type {
  CareerAchievement,
  CareerAlert,
  CareerRecord,
  CentralizedCareerSummary,
  CourseRecord,
  JobRecord,
  OpportunityRecord,
  ProjectRecord,
  SkillGapDetail,
  SkillRecord,
  WeeklyActionPlan,
} from '../../../shared/types.js';
import type { DemoUserBundle } from '../data/demoStudent.js';

export interface CatalogData {
  careers: CareerRecord[];
  skills: SkillRecord[];
  courses: CourseRecord[];
  projects: ProjectRecord[];
  opportunities: OpportunityRecord[];
  jobs: JobRecord[];
}

function norm(s: string): string {
  return s.trim().toLowerCase();
}

export function getTodayIso(now = new Date(), timezone?: string): string {
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) return parts;
    } catch {
      // fall back to UTC date string
    }
  }
  return now.toISOString().slice(0, 10);
}

export function diffDaysIso(targetDate: string, baseDate: string): number {
  const a = Date.parse(`${targetDate}T00:00:00Z`);
  const b = Date.parse(`${baseDate}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.round((a - b) / 86_400_000);
}

export function computeSkillBreakdown(
  bundle: DemoUserBundle,
  catalog: CatalogData,
  targetCareer: CareerRecord | null
): SkillGapDetail[] {
  if (!targetCareer) return [];

  const declared = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(norm)
  );
  const completedCourses = new Set(bundle.learningProgress.completed_course_ids);
  const enrolledCourses = new Set(bundle.learningProgress.enrolled_course_ids);
  const completedProjects = bundle.projectProgress.filter((p) => p.status === 'completed');
  const activeProjects = bundle.projectProgress.filter((p) => p.status === 'in_progress');
  const completedMilestones = (bundle.roadmap?.milestones || []).filter((m) => m.completed);

  return targetCareer.required_skills.map((skill) => {
    const sNorm = norm(skill);
    const hasDeclared = declared.has(sNorm);
    const hasCompletedCourse = catalog.courses.some(
      (c) => completedCourses.has(c.course_id) && c.related_skills.some((rs) => norm(rs) === sNorm)
    );
    const hasEnrolledCourse = catalog.courses.some(
      (c) => enrolledCourses.has(c.course_id) && c.related_skills.some((rs) => norm(rs) === sNorm)
    );
    const hasCompletedProject = completedProjects.some((pp) => {
      const proj = catalog.projects.find((p) => p.project_id === pp.project_id);
      return Boolean(proj?.required_skills.some((rs) => norm(rs) === sNorm));
    });
    const hasActiveProject = activeProjects.some((pp) => {
      const proj = catalog.projects.find((p) => p.project_id === pp.project_id);
      return Boolean(proj?.required_skills.some((rs) => norm(rs) === sNorm));
    });
    const hasCompletedMilestone = completedMilestones.some((m) =>
      m.skills.some((ms) => norm(ms) === sNorm)
    );

    let proficiency = 0;
    if (hasDeclared || (hasCompletedCourse && hasCompletedProject)) {
      proficiency = 100;
    } else if (hasCompletedCourse || hasCompletedProject) {
      proficiency = 80;
    } else if (hasCompletedMilestone) {
      proficiency = 65;
    } else if (hasEnrolledCourse || hasActiveProject) {
      proficiency = 40;
    }

    const required = 80;
    const status: SkillGapDetail['status'] =
      proficiency >= required ? 'mastered' : proficiency > 0 ? 'in_progress' : 'missing';

    return {
      skill,
      current_proficiency: proficiency,
      required_proficiency: required,
      gap_pct: Math.max(0, required - proficiency),
      status,
    };
  });
}

export function computeAchievements(
  bundle: DemoUserBundle,
  catalog: CatalogData
): CareerAchievement[] {
  const milestones = bundle.roadmap?.milestones || [];
  const completedMilestones = milestones.filter((m) => m.completed);
  const completedCourses = bundle.learningProgress.completed_course_ids;
  const verifiedCompletedProjects = bundle.projectProgress.filter(
    (p) =>
      p.status === 'completed' &&
      (Boolean(p.github_repo_url?.trim()) ||
        Boolean(p.live_url?.trim()) ||
        (p.completed_steps?.length || 0) > 0)
  );
  const submittedApps = bundle.applications.filter((a) =>
    ['Applied', 'Interview', 'Selected'].includes(a.status)
  );

  const achievements: CareerAchievement[] = [
    {
      id: 'ach-discover',
      title: 'Career Clarity Unlocked',
      description: 'Completed Guided Career Discovery assessment and identified matching roles.',
      module: 'discover',
      earned: Boolean(bundle.assessment),
      earned_at: bundle.assessment?.created_at,
      criteria: 'Submit Guided Career Discovery assessment.',
    },
    {
      id: 'ach-roadmap',
      title: 'Personal Career Blueprint Created',
      description: bundle.roadmap
        ? `Generated roadmap for ${bundle.roadmap.career_name}.`
        : 'Select a target career goal to lock in structured milestones.',
      module: 'roadmap',
      earned: Boolean(bundle.roadmap),
      earned_at: bundle.roadmap?.generated_at || bundle.roadmap?.updated_at,
      criteria: 'Select a career goal and generate a roadmap.',
    },
    {
      id: 'ach-learn',
      title: 'Verified Skill Builder',
      description: 'Completed at least 1 recommended course aligned with your roadmap.',
      module: 'learn',
      earned: completedCourses.length > 0,
      criteria: 'Complete a career-relevant course in Learn & Upskill.',
    },
    {
      id: 'ach-build',
      title: 'Portfolio Builder',
      description: 'Completed a practical project with GitHub repository or live deployment evidence.',
      module: 'build',
      earned: verifiedCompletedProjects.length > 0,
      earned_at: verifiedCompletedProjects[0]?.updated_at,
      criteria: 'Finish a project in Build & Showcase with repository or live URL.',
    },
    {
      id: 'ach-identity',
      title: 'Professional Identity Audited',
      description: 'Uploaded and reviewed resume alignment against target career expectations.',
      module: 'identity',
      earned: bundle.resumes.length > 0,
      earned_at: bundle.resumes[0]?.created_at,
      criteria: 'Run a resume analysis in Professional Identity.',
    },
    {
      id: 'ach-apply',
      title: 'Active Career Applicant',
      description: 'Tracked at least 1 submitted internship or job application.',
      module: 'jobs',
      earned: submittedApps.length > 0,
      earned_at: submittedApps[0]?.updated_at,
      criteria: 'Move a tracked role to Applied or Interview stage.',
    },
  ];

  // Add milestone-level achievements unlocked or pending
  for (const ms of milestones) {
    if (ms.achievement_title) {
      achievements.push({
        id: `ach-ms-${ms.id}`,
        title: ms.achievement_title,
        description: ms.title,
        module: 'roadmap',
        earned: ms.completed,
        earned_at: ms.completed_at,
        criteria: ms.completion_criteria || `Complete ${ms.week}: ${ms.title}.`,
      });
    }
  }

  // Keep reference to catalog to mark verified project names if needed cleanly
  void catalog;
  void completedMilestones;
  return achievements;
}

export function computeDeadlineAlerts(
  bundle: DemoUserBundle,
  catalog: CatalogData,
  now = new Date()
): CareerAlert[] {
  const today = getTodayIso(now, bundle.profile.timezone);
  const readSet = new Set(bundle.learningProgress.read_alert_ids || []);
  const prefs = bundle.profile.reminder_preferences || {
    upcoming_deadlines: true,
    overdue_alerts: true,
    weekly_digest: true,
  };

  const alerts: CareerAlert[] = [];
  const seenIds = new Set<string>();
  const pushAlert = (alert: Omit<CareerAlert, 'read'>) => {
    if (seenIds.has(alert.id)) return;
    seenIds.add(alert.id);
    alerts.push({ ...alert, read: readSet.has(alert.id) });
  };

  const milestones = bundle.roadmap?.milestones || [];
  let overdueTaskCount = 0;

  for (const ms of milestones) {
    if (!ms.completed && ms.due_date && prefs.upcoming_deadlines) {
      const diff = diffDaysIso(ms.due_date, today);
      if (diff < 0 && prefs.overdue_alerts) {
        pushAlert({
          id: `alert-ms-overdue-${ms.id}-${ms.due_date}`,
          kind: 'overdue',
          severity: 'danger',
          title: 'Overdue Roadmap Milestone',
          message: `You have missed your "${ms.title}" deadline (${ms.due_date}). Review pending tasks and update your schedule.`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: ms.id,
          due_date: ms.due_date,
          created_at: now.toISOString(),
        });
      } else if (diff === 0) {
        pushAlert({
          id: `alert-ms-today-${ms.id}-${ms.due_date}`,
          kind: 'due_today',
          severity: 'warning',
          title: 'Milestone Due Today',
          message: `Your "${ms.title}" milestone is due today (${ms.due_date}).`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: ms.id,
          due_date: ms.due_date,
          created_at: now.toISOString(),
        });
      } else if (diff > 0 && diff <= 3) {
        pushAlert({
          id: `alert-ms-soon-${ms.id}-${ms.due_date}`,
          kind: 'upcoming_deadline',
          severity: 'info',
          title: 'Upcoming Milestone Deadline',
          message: `Your "${ms.title}" milestone is due in ${diff} day${diff > 1 ? 's' : ''} (${ms.due_date}).`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: ms.id,
          due_date: ms.due_date,
          created_at: now.toISOString(),
        });
      }
    }

    if (ms.completed && ms.completed_at) {
      const completedDate = ms.completed_at.slice(0, 10);
      if (Math.abs(diffDaysIso(today, completedDate)) <= 7) {
        pushAlert({
          id: `alert-ach-${ms.id}`,
          kind: 'achievement',
          severity: 'success',
          title: 'Achievement Unlocked',
          message: `Congratulations! You completed "${ms.title}"${ms.achievement_title ? ` (${ms.achievement_title})` : ''}.`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: ms.id,
          created_at: ms.completed_at,
        });
      }
    }

    for (const task of ms.tasks || []) {
      if (task.status === 'completed' || task.reminder_enabled === false || !task.due_date) continue;
      const diff = diffDaysIso(task.due_date, today);
      if (diff < 0) {
        overdueTaskCount += 1;
        if (prefs.overdue_alerts) {
          pushAlert({
            id: `alert-task-overdue-${task.id}-${task.due_date}`,
            kind: 'overdue',
            severity: 'danger',
            title: 'Overdue Task',
            message: `Task "${task.title}" was due on ${task.due_date}. Review or reschedule with confirmation.`,
            module: 'roadmap',
            route: '/app/roadmap',
            target_id: task.id,
            due_date: task.due_date,
            created_at: now.toISOString(),
          });
        }
      } else if (diff === 0 && prefs.upcoming_deadlines) {
        pushAlert({
          id: `alert-task-today-${task.id}-${task.due_date}`,
          kind: 'due_today',
          severity: 'warning',
          title: 'Task Due Today',
          message: `Your "${task.title}" task is due today.`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: task.id,
          due_date: task.due_date,
          created_at: now.toISOString(),
        });
      } else if (diff > 0 && diff <= 2 && prefs.upcoming_deadlines) {
        pushAlert({
          id: `alert-task-soon-${task.id}-${task.due_date}`,
          kind: 'upcoming_deadline',
          severity: 'info',
          title: 'Task Due Soon',
          message: `"${task.title}" is due in ${diff} day${diff > 1 ? 's' : ''} (${task.due_date}).`,
          module: 'roadmap',
          route: '/app/roadmap',
          target_id: task.id,
          due_date: task.due_date,
          created_at: now.toISOString(),
        });
      }
    }
  }

  if (overdueTaskCount > 0 && prefs.overdue_alerts) {
    pushAlert({
      id: `alert-delay-${today}`,
      kind: 'delay',
      severity: 'warning',
      title: 'Delayed Progress Review Suggested',
      message: `You have ${overdueTaskCount} overdue roadmap task(s). Run a weekly plan review to rebalance upcoming dates.`,
      module: 'learn',
      route: '/app/learn',
      created_at: now.toISOString(),
    });
  }

  // Saved opportunity deadlines
  if (prefs.upcoming_deadlines) {
    const savedOpps = catalog.opportunities.filter((o) =>
      bundle.savedOpportunityIds.includes(o.opportunity_id)
    );
    for (const opp of savedOpps) {
      const diff = diffDaysIso(opp.deadline, today);
      if (opp.status === 'open' && diff >= 0 && diff <= 14) {
        pushAlert({
          id: `alert-opp-${opp.opportunity_id}-${opp.deadline}`,
          kind: 'opportunity_deadline',
          severity: diff <= 2 ? 'warning' : 'info',
          title: 'Saved Opportunity Deadline',
          message: `${opp.name} closes ${diff === 0 ? 'today' : `in ${diff} day(s)`} (${opp.deadline}).`,
          module: 'opportunities',
          route: '/app/opportunities',
          target_id: opp.opportunity_id,
          due_date: opp.deadline,
          created_at: now.toISOString(),
        });
      }
    }

    // Application deadlines
    for (const app of bundle.applications) {
      if (app.deadline && !['Rejected', 'Selected'].includes(app.status)) {
        const diff = diffDaysIso(app.deadline, today);
        if (diff >= 0 && diff <= 5) {
          pushAlert({
            id: `alert-app-${app.application_id}-${app.deadline}`,
            kind: 'application_deadline',
            severity: diff === 0 ? 'warning' : 'info',
            title: 'Application / Interview Deadline',
            message: `${app.role} at ${app.company} (${app.status}) has a target date on ${app.deadline}.`,
            module: 'applications',
            route: '/app/applications',
            target_id: app.application_id,
            due_date: app.deadline,
            created_at: now.toISOString(),
          });
        }
      }
    }
  }

  const pendingWeekly = bundle.learningProgress.weekly_plan_items.filter((i) => !i.done);
  if (pendingWeekly.length > 0 && prefs.weekly_digest) {
    pushAlert({
      id: `alert-weekly-${today}`,
      kind: 'weekly_plan',
      severity: 'info',
      title: 'Weekly Learning Plan Active',
      message: `${pendingWeekly.length} weekly action task(s) remain active in Learn & Upskill.`,
      module: 'learn',
      route: '/app/learn',
      created_at: now.toISOString(),
    });
  }

  const severityOrder = { danger: 0, warning: 1, info: 2, success: 3 };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  return alerts;
}

export function buildWeeklyActionPlan(
  bundle: DemoUserBundle,
  catalog: CatalogData,
  now = new Date()
): WeeklyActionPlan {
  const today = getTodayIso(now, bundle.profile.timezone);
  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const skillDetails = computeSkillBreakdown(bundle, catalog, targetCareer);
  const prioritySkills = skillDetails
    .filter((s) => s.status !== 'mastered')
    .slice(0, 3)
    .map((s) => s.skill);

  const activeMilestone = bundle.roadmap?.milestones.find((m) => !m.completed) || null;
  const recommendedCourses = catalog.courses
    .filter((c) =>
      c.related_skills.some((rs) => prioritySkills.some((ps) => norm(ps) === norm(rs)))
    )
    .slice(0, 2)
    .map((c) => ({
      course_id: c.course_id,
      course_name: c.course_name,
      provider: c.provider,
      resource_url: c.resource_url,
    }));

  const targetProj =
    (activeMilestone?.suggested_project_ids.length
      ? catalog.projects.find((p) => p.project_id === activeMilestone.suggested_project_ids[0])
      : null) ||
    catalog.projects.find(
      (p) => targetCareer && p.related_careers.includes(targetCareer.career_id)
    ) ||
    null;

  const targetProjProgress = targetProj
    ? bundle.projectProgress.find((pp) => pp.project_id === targetProj.project_id)
    : null;

  const endOfWeek = new Date(now.getTime());
  endOfWeek.setUTCDate(endOfWeek.getUTCDate() + 6);
  const completionDeadline = endOfWeek.toISOString().slice(0, 10);

  let delayedTasksCount = 0;
  for (const ms of bundle.roadmap?.milestones || []) {
    for (const t of ms.tasks || []) {
      if (t.status !== 'completed' && t.due_date && diffDaysIso(t.due_date, today) < 0) {
        delayedTasksCount += 1;
      }
    }
  }

  return {
    weekly_objective: activeMilestone
      ? `Complete ${activeMilestone.week}: ${activeMilestone.title}`
      : targetCareer
      ? `Advance core skills and portfolio readiness for ${targetCareer.role_name}`
      : 'Complete Guided Career Discovery and select a target role',
    weekly_study_hours:
      bundle.profile.weekly_study_hours ||
      bundle.roadmap?.weekly_study_hours ||
      Math.max(4, Math.round((bundle.learningProgress.daily_goal_minutes * 6) / 60)),
    priority_skills: prioritySkills,
    daily_actions: bundle.learningProgress.weekly_plan_items,
    recommended_resources: recommendedCourses,
    project_task: targetProj
      ? {
          project_id: targetProj.project_id,
          title: targetProj.title,
          status: targetProjProgress?.status || 'not_started',
        }
      : null,
    expected_achievements: activeMilestone?.achievement_title
      ? [activeMilestone.achievement_title]
      : ['Weekly Learning Consistency'],
    completion_deadline: activeMilestone?.due_date || completionDeadline,
    delayed_tasks_count: delayedTasksCount,
    last_review: bundle.learningProgress.last_weekly_review,
  };
}

export function computeCentralizedProgress(
  bundle: DemoUserBundle,
  catalog: CatalogData,
  now = new Date()
): CentralizedCareerSummary {
  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const skillBreakdown = computeSkillBreakdown(bundle, catalog, targetCareer);

  const skillsCompleted = skillBreakdown
    .filter((s) => s.status === 'mastered')
    .map((s) => s.skill);
  const skillsRemaining = skillBreakdown
    .filter((s) => s.status !== 'mastered')
    .map((s) => s.skill);

  const milestones = bundle.roadmap?.milestones || [];
  const milestonesCompleted = milestones.filter((m) => m.completed).length;
  const milestonesTotal = milestones.length;

  const projectsCompletedCount = bundle.projectProgress.filter(
    (p) =>
      p.status === 'completed' &&
      (Boolean(p.github_repo_url?.trim()) ||
        Boolean(p.live_url?.trim()) ||
        (p.completed_steps?.length || 0) > 0)
  ).length;

  // Transparent weighted readiness score from real stored signals only
  const skillScore =
    skillBreakdown.length > 0
      ? skillBreakdown.reduce((sum, s) => sum + s.current_proficiency, 0) / skillBreakdown.length
      : 0;
  const roadmapScore =
    milestonesTotal > 0 ? (milestonesCompleted / milestonesTotal) * 100 : 0;
  const projectScore = Math.min(100, projectsCompletedCount * 50);
  const identityScore =
    (bundle.resumes.length > 0 ? 50 : 0) +
    (bundle.profile.github_url ? 25 : 0) +
    ((bundle.profile.identity_checklist?.length || 0) > 0 ? 25 : 0);

  const overallReadiness = targetCareer
    ? Math.round(skillScore * 0.45 + roadmapScore * 0.3 + projectScore * 0.15 + identityScore * 0.1)
    : 0;

  const alerts = computeDeadlineAlerts(bundle, catalog, now);
  const achievements = computeAchievements(bundle, catalog);
  const weeklyPlan = buildWeeklyActionPlan(bundle, catalog, now);

  const upcomingCount = alerts.filter(
    (a) => a.kind === 'upcoming_deadline' || a.kind === 'due_today' || a.kind === 'opportunity_deadline'
  ).length;
  const overdueCount = alerts.filter((a) => a.kind === 'overdue').length;

  return {
    overall_readiness_pct: overallReadiness,
    skills_completed: skillsCompleted,
    skills_remaining: skillsRemaining,
    skill_breakdown: skillBreakdown,
    courses_completed_count: bundle.learningProgress.completed_course_ids.length,
    projects_completed_count: projectsCompletedCount,
    milestones_completed: milestonesCompleted,
    milestones_total: milestonesTotal,
    upcoming_deadlines_count: upcomingCount,
    overdue_count: overdueCount,
    opportunities_saved_count: bundle.savedOpportunityIds.length,
    applications_submitted_count: bundle.applications.filter((a) =>
      ['Applied', 'Interview', 'Selected'].includes(a.status)
    ).length,
    achievements,
    alerts,
    weekly_plan: weeklyPlan,
  };
}
