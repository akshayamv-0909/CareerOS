import crypto from 'crypto';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  analyseResumeContent,
  extractPdfText,
  inspectGithubPortfolio,
  reviewLinkedInContent,
} from '../services/identityService.js';
import {
  buildWeeklyActionPlan,
  computeCentralizedProgress,
  computeSkillBreakdown,
  diffDaysIso,
  getTodayIso,
} from '../services/progressEngine.js';
import { store } from '../services/store.js';
import type { ApplicationStatus } from '../../../shared/types.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = ['.pdf', '.txt', '.md'];
    const allowedMime = ['application/pdf', 'text/plain', 'text/markdown', 'application/octet-stream'];
    if (!allowedExt.includes(ext) && !allowedMime.includes(file.mimetype)) {
      return cb(new Error('Only .pdf, .txt, or .md resume files are allowed.'));
    }
    cb(null, true);
  },
});

function norm(s: string) {
  return s.trim().toLowerCase();
}

// 1. LEARN & UPSKILL
export const learnRouter = Router();
learnRouter.use(requireAuth);

learnRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) ||
    catalog.careers[0];

  const skillBreakdown = computeSkillBreakdown(bundle, catalog, targetCareer);
  const matchingSkills = skillBreakdown.filter((s) => s.status === 'mastered').map((s) => s.skill);
  const missingSkills = skillBreakdown.filter((s) => s.status !== 'mastered').map((s) => s.skill);
  const targetSkillSet = new Set(targetCareer.required_skills.map(norm));
  const roadmapCourseIds = new Set(
    (bundle.roadmap?.milestones || []).flatMap((m) => m.recommended_course_ids || [])
  );

  // Rank & match courses strictly aligned to selected career and roadmap skills
  const includeAll = String(req.query.all || '') === 'true';
  const mappedCourses = catalog.courses
    .map((c) => {
      const coversTarget = c.related_skills.filter((rs) => targetSkillSet.has(norm(rs)));
      const coversMissing = c.related_skills.filter((rs) =>
        missingSkills.some((ms) => norm(ms) === norm(rs))
      );
      const linkedMilestones = (bundle.roadmap?.milestones || [])
        .filter(
          (m) =>
            m.recommended_course_ids.includes(c.course_id) ||
            m.skills.some((ms) => c.related_skills.some((rs) => norm(rs) === norm(ms)))
        )
        .map((m) => ({ id: m.id, title: m.title, week: m.week, completed: m.completed }));
      return {
        ...c,
        covers_missing_skills: coversMissing,
        covers_target_skills: coversTarget,
        connected_milestones: linkedMilestones,
        relevance_score:
          coversMissing.length * 3 +
          coversTarget.length +
          (roadmapCourseIds.has(c.course_id) ? 2 : 0),
      };
    })
    .filter((c) => includeAll || c.relevance_score > 0 || c.connected_milestones.length > 0);

  mappedCourses.sort((a, b) => b.relevance_score - a.relevance_score);

  res.json({
    targetCareer,
    matchingSkills,
    missingSkills,
    skillBreakdown,
    courses: mappedCourses,
    totalCatalogCourses: catalog.courses.length,
    learningProgress: bundle.learningProgress,
    weeklyPlan: buildWeeklyActionPlan(bundle, catalog),
  });
});

learnRouter.post('/enroll', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const courseId = String(req.body?.course_id || '').trim();
  if (!courseId) return res.status(400).json({ error: 'course_id is required' });
  const [bundle, catalog] = await Promise.all([store.getUserBundle(user.uid), store.getCatalog()]);
  const course = catalog.courses.find((c) => c.course_id === courseId);
  const enrolled = new Set(bundle.learningProgress.enrolled_course_ids);
  enrolled.add(courseId);
  const updated = await store.updateLearningProgress(user.uid, {
    enrolled_course_ids: Array.from(enrolled),
    newActivity: `Started learning: ${course?.course_name || courseId}`,
  });
  res.json({ learningProgress: updated });
});

learnRouter.post('/complete', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const courseId = String(req.body?.course_id || '').trim();
  if (!courseId) return res.status(400).json({ error: 'course_id is required' });
  const [bundle, catalog] = await Promise.all([store.getUserBundle(user.uid), store.getCatalog()]);
  const course = catalog.courses.find((c) => c.course_id === courseId);

  const completed = new Set(bundle.learningProgress.completed_course_ids);
  const enrolled = new Set(bundle.learningProgress.enrolled_course_ids);
  enrolled.add(courseId);
  if (completed.has(courseId)) completed.delete(courseId);
  else completed.add(courseId);

  const isNowCompleted = completed.has(courseId);

  // When a course is completed, propagate connected skills & roadmap learning tasks cleanly
  let updatedRoadmap = bundle.roadmap;
  if (isNowCompleted && bundle.roadmap) {
    for (const ms of bundle.roadmap.milestones) {
      const matchingTask = (ms.tasks || []).find(
        (t) =>
          t.status !== 'completed' &&
          (t.linked_course_id === courseId ||
            (!t.linked_course_id &&
              course &&
              ms.skills.some((sk) =>
                course.related_skills.some((rs) => norm(rs) === norm(sk))
              ) &&
              t.title.toLowerCase().startsWith('study:')))
      );
      if (matchingTask) {
        updatedRoadmap = await store.updateRoadmap(user.uid, {
          milestoneId: ms.id,
          taskId: matchingTask.id,
          taskStatus: 'completed',
          evidence_note: `Completed course "${course?.course_name || courseId}" in Learn & Upskill`,
        });
      }
    }
  }

  // Add newly mastered course skill to profile if not already present (preserves existing skills)
  if (isNowCompleted && course && bundle.profile.target_career_id) {
    const career = catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id);
    if (career) {
      const existingLower = new Set(bundle.profile.technical_skills.map(norm));
      const newCourseSkills = course.related_skills.filter(
        (rs) =>
          career.required_skills.some((reqSk) => norm(reqSk) === norm(rs)) &&
          !existingLower.has(norm(rs))
      );
      if (newCourseSkills.length > 0) {
        await store.updateProfile(user.uid, {
          technical_skills: [...bundle.profile.technical_skills, ...newCourseSkills],
        });
      }
    }
  }

  const updated = await store.updateLearningProgress(user.uid, {
    enrolled_course_ids: Array.from(enrolled),
    completed_course_ids: Array.from(completed),
    newActivity: isNowCompleted
      ? `Completed course: ${course?.course_name || courseId}`
      : `Reopened course: ${course?.course_name || courseId}`,
  });
  res.json({
    learningProgress: updated,
    roadmap: updatedRoadmap,
    weeklyPlan: buildWeeklyActionPlan(
      { ...bundle, learningProgress: updated, roadmap: updatedRoadmap },
      catalog
    ),
  });
});

learnRouter.post('/weekly-review', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const confirmShift = Boolean(req.body?.confirmShift);
  const [bundle, catalog] = await Promise.all([store.getUserBundle(user.uid), store.getCatalog()]);
  const today = getTodayIso(new Date(), bundle.profile.timezone);

  const tasks = (bundle.roadmap?.milestones || []).flatMap((m) =>
    (m.tasks || []).map((t) => ({ milestoneId: m.id, task: t }))
  );
  const completedCount =
    tasks.filter((x) => x.task.status === 'completed').length +
    bundle.learningProgress.weekly_plan_items.filter((w) => w.done).length;
  const incompleteItems =
    tasks.filter((x) => x.task.status !== 'completed').length +
    bundle.learningProgress.weekly_plan_items.filter((w) => !w.done).length;
  const delayed = tasks.filter(
    (x) => x.task.status !== 'completed' && x.task.due_date && diffDaysIso(x.task.due_date, today) < 0
  );

  let updatedRoadmap = bundle.roadmap;
  if (confirmShift && delayed.length > 0 && bundle.roadmap) {
    const nextDate = new Date();
    nextDate.setUTCDate(nextDate.getUTCDate() + 7);
    const targetIso = nextDate.toISOString().slice(0, 10);
    for (const item of delayed.slice(0, 3)) {
      updatedRoadmap = await store.updateRoadmap(user.uid, {
        milestoneId: item.milestoneId,
        taskId: item.task.id,
        rescheduleDueDate: targetIso,
        confirmReschedule: true,
      });
    }
  }

  const reviewSummary = {
    reviewed_at: new Date().toISOString(),
    completed_count: completedCount,
    incomplete_count: incompleteItems,
    delayed_count: delayed.length,
    summary:
      delayed.length === 0
        ? `On track: ${completedCount} completed activity item(s), zero overdue tasks.`
        : `${delayed.length} overdue roadmap task(s) detected alongside ${completedCount} completed item(s). Original deadlines remain preserved for transparency.`,
    schedule_impact:
      delayed.length > 0
        ? confirmShift
          ? `Rebalanced ${Math.min(3, delayed.length)} overdue task(s) forward by 7 days with original deadlines preserved.`
          : `Unfinished tasks delay downstream roadmap milestones by ~${Math.ceil(delayed.length / 2)} week(s) unless rescheduled.`
        : 'Current pace keeps your target career readiness timeline on schedule.',
  };

  const updated = await store.updateLearningProgress(user.uid, {
    last_weekly_review: reviewSummary,
    newActivity: `Completed weekly action review (${completedCount} done, ${delayed.length} overdue)`,
  });

  res.json({
    review: reviewSummary,
    learningProgress: updated,
    roadmap: updatedRoadmap,
    weeklyPlan: buildWeeklyActionPlan(
      { ...bundle, learningProgress: updated, roadmap: updatedRoadmap },
      catalog
    ),
  });
});

learnRouter.patch('/goals', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const bundle = await store.getUserBundle(user.uid);
  let weekly = [...bundle.learningProgress.weekly_plan_items];

  if (req.body?.toggleItemId) {
    weekly = weekly.map((item) =>
      item.id === req.body.toggleItemId ? { ...item, done: !item.done } : item
    );
  }
  if (req.body?.newTaskTitle) {
    weekly.push({
      id: `wp-${crypto.randomUUID().slice(0, 6)}`,
      title: String(req.body.newTaskTitle).trim(),
      skill: String(req.body.newTaskSkill || 'General').trim(),
      done: false,
    });
  }

  const dailyGoal =
    typeof req.body?.daily_goal_minutes === 'number'
      ? Math.max(10, Math.min(360, req.body.daily_goal_minutes))
      : bundle.learningProgress.daily_goal_minutes;

  const updated = await store.updateLearningProgress(user.uid, {
    daily_goal_minutes: dailyGoal,
    weekly_plan_items: weekly,
  });
  res.json({ learningProgress: updated });
});

// 2. BUILD & SHOWCASE
export const buildRouter = Router();
buildRouter.use(requireAuth);

buildRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(norm)
  );
  const targetId = bundle.profile.target_career_id;
  const difficultyOrder: Record<string, number> = { Beginner: 1, Intermediate: 2, Advanced: 3 };

  const projects = catalog.projects.map((p) => {
    const matched = p.required_skills.filter((s) => studentSkills.has(norm(s)));
    const missing = p.required_skills.filter((s) => !studentSkills.has(norm(s)));
    const progress = bundle.projectProgress.find((pp) => pp.project_id === p.project_id) || null;
    const careerMatch = Boolean(targetId && p.related_careers.includes(targetId));
    const relatedMilestone =
      (bundle.roadmap?.milestones || []).find(
        (m) =>
          m.suggested_project_ids.includes(p.project_id) ||
          m.skills.some((sk) => p.required_skills.some((rs) => norm(rs) === norm(sk)))
      ) || null;
    return {
      ...p,
      matched_skills: matched,
      missing_skills: missing,
      career_match: careerMatch,
      progress,
      related_milestone: relatedMilestone
        ? { id: relatedMilestone.id, title: relatedMilestone.title, week: relatedMilestone.week }
        : null,
      expected_outcome: p.objectives[p.objectives.length - 1] || p.description,
    };
  });
  projects.sort((a, b) => {
    const cm = Number(b.career_match) - Number(a.career_match);
    if (cm !== 0) return cm;
    return (difficultyOrder[a.difficulty] || 2) - (difficultyOrder[b.difficulty] || 2);
  });

  res.json({ projects, targetCareerId: targetId });
});

buildRouter.post('/progress', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const schema = z.object({
    project_id: z.string().min(1),
    status: z.enum(['saved', 'in_progress', 'completed']),
    github_repo_url: z.string().max(300).optional(),
    live_url: z.string().max(300).optional(),
    completed_steps: z.array(z.number().int().min(0)).optional(),
    related_milestone_id: z.string().optional(),
    notes: z.string().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update' });
  }

  const repoUrl = (parsed.data.github_repo_url || '').trim();
  const liveUrl = (parsed.data.live_url || '').trim();
  const stepsDone = parsed.data.completed_steps || [];

  if (parsed.data.status === 'completed') {
    const hasDeliverableUrl = /^https?:\/\//i.test(repoUrl) || /^https?:\/\//i.test(liveUrl);
    if (!hasDeliverableUrl && stepsDone.length < 2) {
      return res.status(400).json({
        error:
          'Cannot mark project completed yet: add a GitHub repository or live deployment URL, or complete at least 2 development stages.',
      });
    }
  }

  const [bundle, catalog] = await Promise.all([store.getUserBundle(user.uid), store.getCatalog()]);
  const project = catalog.projects.find((p) => p.project_id === parsed.data.project_id);

  const projectProgress = await store.upsertProjectProgress(user.uid, {
    project_id: parsed.data.project_id,
    status: parsed.data.status,
    ...(repoUrl ? { github_repo_url: repoUrl } : {}),
    ...(liveUrl ? { live_url: liveUrl } : {}),
    ...(stepsDone.length ? { completed_steps: stepsDone } : {}),
    ...(parsed.data.related_milestone_id
      ? { related_milestone_id: parsed.data.related_milestone_id }
      : {}),
    ...(parsed.data.notes ? { notes: parsed.data.notes } : {}),
    updated_at: new Date().toISOString(),
  });

  // Connect verified project completion back to matching roadmap task & profile skills
  let updatedRoadmap = bundle.roadmap;
  if (parsed.data.status === 'completed' && bundle.roadmap) {
    for (const ms of bundle.roadmap.milestones) {
      const matchingTask = (ms.tasks || []).find(
        (t) =>
          t.status !== 'completed' &&
          (t.linked_project_id === parsed.data.project_id ||
            (!t.linked_project_id &&
              t.title.toLowerCase().startsWith('build deliverable') &&
              project &&
              ms.skills.some((sk) =>
                project.required_skills.some((rs) => norm(rs) === norm(sk))
              )))
      );
      if (matchingTask) {
        updatedRoadmap = await store.updateRoadmap(user.uid, {
          milestoneId: ms.id,
          taskId: matchingTask.id,
          taskStatus: 'completed',
          evidence_note: `Completed project "${project?.title || parsed.data.project_id}"`,
          ...(repoUrl || liveUrl ? { evidence_url: repoUrl || liveUrl } : {}),
        });
      }
    }
  }

  res.json({ projectProgress, roadmap: updatedRoadmap });
});

buildRouter.post('/readme-draft', async (req: AuthenticatedRequest, res) => {
  const projectId = String(req.body?.project_id || '').trim();
  const catalog = await store.getCatalog();
  const project = catalog.projects.find((p) => p.project_id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const readme = `# ${project.title}

## Overview
${project.description}

## Objectives
${project.objectives.map((o) => `- ${o}`).join('\n')}

## Tech Stack
${project.technologies.map((t) => `- ${t}`).join('\n')}

## Project Structure
\`\`\`text
${project.folder_structure}
\`\`\`

## Implementation Steps
${project.project_steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

## Setup & Usage
1. Clone this repository.
2. Install dependencies and configure \`.env.example\` (never commit API keys).
3. Run tests and verify output.
`;

  res.json({ readme });
});

// 3. OPPORTUNITIES HUB
export const opportunitiesRouter = Router();
opportunitiesRouter.use(requireAuth);

opportunitiesRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const typeFilter = norm(String(req.query.type || ''));
  const modeFilter = norm(String(req.query.mode || ''));
  const statusFilter = norm(String(req.query.status || ''));
  const includeSamples = String(req.query.include_samples || '') === 'true';
  const q = norm(String(req.query.q || ''));

  const filtered = catalog.opportunities.filter((o) => {
    // Exclude clearly labelled sample fixtures from live student recommendations by default
    if (!user.isDemo && !includeSamples && o.record_type === 'sample_demo') return false;
    if (typeFilter && typeFilter !== 'all' && norm(o.type) !== typeFilter) return false;
    if (modeFilter && modeFilter !== 'all' && norm(o.mode) !== modeFilter) return false;
    if (statusFilter && statusFilter !== 'all' && norm(o.status) !== statusFilter) return false;
    if (q) {
      const hay = `${o.name} ${o.domain} ${o.organisation} ${o.required_skills.join(' ')} ${o.location}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(norm)
  );
  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const targetSkills = new Set((targetCareer?.required_skills || []).map(norm));
  const today = getTodayIso(new Date(), bundle.profile.timezone);
  const connectedOppIds = new Set(
    (bundle.roadmap?.milestones || []).flatMap((m) =>
      (m.tasks || []).map((t) => t.linked_opportunity_id).filter(Boolean)
    )
  );

  const enriched = filtered.map((o) => {
    const matchedStudent = o.required_skills.filter((s) => studentSkills.has(norm(s)));
    const matchedCareer = o.required_skills.filter((s) => targetSkills.has(norm(s)));
    const daysLeft = diffDaysIso(o.deadline, today);
    const yearMatch =
      !bundle.profile.year_of_study ||
      /all years/i.test(o.eligibility) ||
      o.eligibility.toLowerCase().includes(bundle.profile.year_of_study.toLowerCase().split(' ')[0]);
    const matchReasons: string[] = [];
    if (matchedCareer.length > 0) matchReasons.push(`Aligned with target career (${matchedCareer.join(', ')})`);
    if (matchedStudent.length > 0) matchReasons.push(`Matches your skills (${matchedStudent.join(', ')})`);
    if (yearMatch) matchReasons.push(`Eligible (${bundle.profile.year_of_study || 'Undergraduate'})`);
    const score =
      (o.status === 'open' ? 20 : -30) +
      matchedCareer.length * 10 +
      matchedStudent.length * 8 +
      (daysLeft >= 0 && daysLeft <= 30 ? 5 : 0);

    return {
      ...o,
      match_score: score,
      match_reasons: matchReasons,
      days_until_deadline: daysLeft,
      connected_to_roadmap: connectedOppIds.has(o.opportunity_id),
    };
  });
  enriched.sort((a, b) => b.match_score - a.match_score);

  const offset = Math.max(0, Number(req.query.offset || 0) || 0);
  const limitParam = Number(req.query.limit || 0);
  const paginated =
    limitParam > 0 ? enriched.slice(offset, offset + Math.min(limitParam, 100)) : enriched;

  res.json({
    opportunities: paginated,
    total: enriched.length,
    offset,
    limit: limitParam > 0 ? limitParam : enriched.length,
    savedOpportunityIds: bundle.savedOpportunityIds,
    targetCareerName: targetCareer?.role_name || null,
  });
});

opportunitiesRouter.post('/save', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const opportunityId = String(req.body?.opportunity_id || '').trim();
  if (!opportunityId) return res.status(400).json({ error: 'opportunity_id is required' });
  const catalog = await store.getCatalog();
  const opp = catalog.opportunities.find((o) => o.opportunity_id === opportunityId);
  if (!opp) return res.status(404).json({ error: 'Opportunity not found' });
  if (!user.isDemo && opp.record_type === 'sample_demo') {
    return res.status(400).json({ error: 'Sample demo fixtures cannot be bookmarked in live mode.' });
  }
  const savedOpportunityIds = await store.toggleSavedOpportunity(user.uid, opportunityId);
  res.json({ savedOpportunityIds });
});

opportunitiesRouter.post('/connect-roadmap', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const opportunityId = String(req.body?.opportunity_id || '').trim();
  if (!opportunityId) return res.status(400).json({ error: 'opportunity_id is required' });
  const [bundle, catalog] = await Promise.all([store.getUserBundle(user.uid), store.getCatalog()]);
  const opp = catalog.opportunities.find((o) => o.opportunity_id === opportunityId);
  if (!opp) return res.status(404).json({ error: 'Opportunity not found' });
  if (!user.isDemo && opp.record_type === 'sample_demo') {
    return res.status(400).json({ error: 'Sample demo fixtures cannot be connected to a live roadmap.' });
  }
  if (!bundle.roadmap) {
    return res.status(400).json({ error: 'Generate your career roadmap first before connecting opportunities.' });
  }
  const roadmap = await store.updateRoadmap(user.uid, {
    addTask: {
      title: `Prepare & submit: ${opp.name}`,
      what_to_do: `Review eligibility (${opp.eligibility}), prepare required skills (${opp.required_skills.join(', ')}), and submit via ${opp.official_url}.`,
      why_it_matters: `Builds practical portfolio/competition proof before deadline ${opp.deadline}.`,
      completion_criteria: 'Confirm submission or summarize key takeaways in task evidence.',
      due_date: opp.deadline,
      priority: 'high',
      linked_opportunity_id: opp.opportunity_id,
    },
  });
  res.status(201).json({ roadmap });
});

// 4. PROFESSIONAL IDENTITY
export const identityRouter = Router();
identityRouter.use(requireAuth);

identityRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) ||
    catalog.careers[0];
  const completedProjects = bundle.projectProgress
    .filter((p) => p.status === 'completed')
    .map((pp) => {
      const proj = catalog.projects.find((p) => p.project_id === pp.project_id);
      return {
        project_id: pp.project_id,
        title: proj?.title || pp.project_id,
        github_repo_url: pp.github_repo_url || '',
        live_url: pp.live_url || '',
        technologies: proj?.technologies || [],
      };
    });
  const completedCourses = catalog.courses
    .filter((c) => bundle.learningProgress.completed_course_ids.includes(c.course_id))
    .map((c) => ({ course_id: c.course_id, course_name: c.course_name, provider: c.provider }));

  const roleName = targetCareer?.role_name || 'Software Engineer';
  const topSkills = targetCareer?.required_skills.slice(0, 4) || ['Python', 'Git & GitHub'];

  const checklistItems = [
    {
      id: 'id-resume-upload',
      title: `Audit & align resume for ${roleName}`,
      detail: `Highlight ${topSkills.slice(0, 3).join(', ')} and measurable project outcomes.`,
      autoDone: bundle.resumes.length > 0,
    },
    {
      id: 'id-github-pin',
      title: 'Pin top career-relevant repositories & READMEs on GitHub',
      detail:
        completedProjects.length > 0
          ? `Feature completed project(s): ${completedProjects.map((p) => p.title).join(', ')}`
          : `Link your GitHub profile and pin at least 1 ${roleName} repository.`,
      autoDone: Boolean(bundle.profile.github_url && completedProjects.length > 0),
    },
    {
      id: 'id-linkedin-headline',
      title: 'Update LinkedIn headline & About intro manually with target role focus',
      detail: `Review tailored suggestions in the LinkedIn Review tab before updating your external profile.`,
      autoDone: false,
    },
    {
      id: 'id-mock-interview',
      title: `Practice project architecture & ${roleName} mock interview questions`,
      detail: 'Be ready to explain trade-offs, testing strategy, and core CS fundamentals in 2 minutes.',
      autoDone: false,
    },
  ].map((item) => ({
    ...item,
    completed: item.autoDone || Boolean(bundle.profile.identity_checklist?.includes(item.id)),
  }));

  const mockInterviewQuestions = [
    {
      id: 'mq-intro',
      category: 'Introduction',
      question: `Give a 60-second introduction targeting ${roleName} emphasizing your technical foundation.`,
      guidance: `Reference your ${bundle.profile.year_of_study || 'engineering'} background, ${bundle.profile.technical_skills.slice(0, 3).join(', ') || 'core stack'}, and what you built most recently.`,
    },
    {
      id: 'mq-proj',
      category: 'Project Deep-Dive',
      question: completedProjects[0]
        ? `Walk through the architecture and biggest technical trade-off in "${completedProjects[0].title}".`
        : `Describe a technical problem you solved using ${topSkills[0]} and how you verified correctness.`,
      guidance: 'Cover data flow, validation/error handling, testing, and what you would improve next.',
    },
    {
      id: 'mq-role',
      category: `${roleName} Core`,
      question: `How do ${topSkills.slice(0, 2).join(' and ')} work together in a production ${roleName} workflow?`,
      guidance: `Connect completed coursework (${completedCourses[0]?.course_name || 'verified tutorials'}) to practical engineering reliability.`,
    },
  ];

  const introTemplate = `${bundle.profile.display_name || 'Engineering Student'} — ${bundle.profile.year_of_study || 'Undergraduate'} ${bundle.profile.branch || 'Computer Science'} student preparing for ${roleName} roles. Skilled in ${bundle.profile.technical_skills.slice(0, 5).join(', ') || topSkills.join(', ')}; completed ${completedCourses.length} verified course(s) and ${completedProjects.length} documented portfolio project(s).`;

  const summary = computeCentralizedProgress(bundle, catalog);

  res.json({
    profile: bundle.profile,
    resumes: bundle.resumes,
    careers: catalog.careers,
    identityGuidance: {
      targetCareer,
      completedProjects,
      completedCourses,
      checklistItems,
      mockInterviewQuestions,
      introTemplate,
      readinessPct: summary.overall_readiness_pct,
    },
  });
});

identityRouter.post('/checklist', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const itemId = String(req.body?.item_id || '').trim();
  if (!itemId) return res.status(400).json({ error: 'item_id is required' });
  const bundle = await store.getUserBundle(user.uid);
  const current = new Set(bundle.profile.identity_checklist || []);
  if (current.has(itemId)) current.delete(itemId);
  else current.add(itemId);
  const updated = await store.updateProfile(user.uid, {
    identity_checklist: Array.from(current),
  });
  res.json({ identity_checklist: updated.identity_checklist || [] });
});

identityRouter.post('/resume', upload.single('file'), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  try {
    const [bundle, catalog] = await Promise.all([
      store.getUserBundle(user.uid, user.email, user.display_name),
      store.getCatalog(),
    ]);
    let text = String(req.body?.text || '').trim();
    let filename = 'pasted-resume.txt';

    if (req.file) {
      filename = path.basename(req.file.originalname || 'resume.pdf').replace(/[^\w.\- ]/g, '_');
      if (filename.toLowerCase().endsWith('.pdf')) {
        text = await extractPdfText(req.file.buffer);
      } else {
        text = req.file.buffer.toString('utf-8');
      }
    }

    if (text.length < 25) {
      return res.status(400).json({
        error: 'Could not extract sufficient text from resume. Upload a text-selectable PDF or paste your resume content.',
      });
    }

    const targetCareerId = String(req.body?.target_career_id || bundle.profile.target_career_id || '');
    const career = catalog.careers.find((c) => c.career_id === targetCareerId) || null;
    const targetRole = String(req.body?.target_role || career?.role_name || 'Software / Engineering Intern');

    const analysis = await analyseResumeContent({
      uid: user.uid,
      filename,
      text,
      targetRole,
      career,
      skills: catalog.skills,
      profile: bundle.profile,
    });

    const resumes = await store.saveResumeAnalysis(user.uid, analysis);
    res.status(201).json({ analysis, resumes });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Resume analysis failed' });
  }
});

identityRouter.post('/linkedin', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  const career =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const review = await reviewLinkedInContent({
    headline: String(req.body?.headline || ''),
    about: String(req.body?.about || ''),
    experience: String(req.body?.experience || ''),
    targetRole: String(req.body?.target_role || career?.role_name || 'Software Engineer'),
    career,
    profile: bundle.profile,
  });
  res.json({ review });
});

identityRouter.post('/github', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const githubUrl = String(req.body?.github_url || '').trim();
  if (!githubUrl) return res.status(400).json({ error: 'github_url is required' });
  try {
    await store.updateProfile(user.uid, { github_url: githubUrl });
    const portfolio = await inspectGithubPortfolio(githubUrl);
    res.json({ portfolio });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'GitHub inspection failed' });
  }
});

// 5. INTERNSHIPS, JOBS & APPLICATION TRACKER
export const jobsRouter = Router();
jobsRouter.use(requireAuth);

jobsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(norm)
  );
  const targetCareerId = bundle.profile.target_career_id;
  const completedProjectsCount = bundle.projectProgress.filter((p) => p.status === 'completed').length;
  const resumeReady = bundle.resumes.length > 0;
  const typeFilter = norm(String(req.query.type || ''));
  const includeSamples = String(req.query.include_samples || '') === 'true';
  const q = norm(String(req.query.q || ''));

  const jobs = catalog.jobs
    .filter((j) => {
      // Exclude sample fixtures from live authenticated student recommendations unless explicitly requested
      if (!user.isDemo && !includeSamples && j.record_type === 'sample_demo') return false;
      if (typeFilter && typeFilter !== 'all' && norm(j.type) !== typeFilter) return false;
      if (q) {
        const hay = `${j.role} ${j.company} ${j.location} ${j.required_skills.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((j) => {
      const matching_skills = j.required_skills.filter((s) => studentSkills.has(norm(s)));
      const missing_skills = j.required_skills.filter((s) => !studentSkills.has(norm(s)));
      const match_pct = Math.round(
        (matching_skills.length / Math.max(1, j.required_skills.length)) * 100
      );
      const targetCareerMatch = Boolean(targetCareerId && j.related_careers.includes(targetCareerId));
      const yearStr = (bundle.profile.year_of_study || '').toLowerCase();
      const eligLower = j.eligibility.toLowerCase();
      const yearMatches =
        !yearStr ||
        eligLower.includes('all') ||
        (yearStr.includes('3rd') && eligLower.includes('3rd')) ||
        (yearStr.includes('final') && (eligLower.includes('final') || eligLower.includes('graduate'))) ||
        (yearStr.includes('graduate') && eligLower.includes('graduate')) ||
        (yearStr.includes('2nd') && eligLower.includes('2nd'));
      const eligible = yearMatches && missing_skills.length <= 2;
      const missing_requirements: string[] = [];
      if (!yearMatches) missing_requirements.push(`Eligibility note: listed as "${j.eligibility}" (your profile: ${bundle.profile.year_of_study || 'Not set'})`);
      if (missing_skills.length > 0) missing_requirements.push(`Skills to improve: ${missing_skills.join(', ')}`);
      if (!resumeReady) missing_requirements.push('Resume readiness: analyse your resume in Professional Identity first');
      if (completedProjectsCount === 0) missing_requirements.push('Portfolio readiness: complete at least 1 documented project in Build & Showcase');

      const why_it_matches = [
        targetCareerMatch ? 'Matches your active career goal' : null,
        matching_skills.length > 0 ? `Shares ${matching_skills.join(', ')}` : null,
        yearMatches ? 'Matches your current academic year' : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Role overlap in your broader engineering stream';

      const preparation_needed =
        missing_skills.length > 0
          ? `Close ${missing_skills[0]} gap in Learn & Upskill and practice explaining your portfolio architecture.`
          : 'Complete resume checklist and run mock project questions before applying manually.';

      return {
        ...j,
        matching_skills,
        missing_skills,
        match_pct,
        target_career_match: targetCareerMatch,
        eligibility_status: eligible ? 'Eligible' : 'Stretch — Review Gaps',
        why_it_matches,
        missing_requirements,
        preparation_needed,
      };
    });
  jobs.sort((a, b) => {
    const t = Number(b.target_career_match) - Number(a.target_career_match);
    if (t !== 0) return t;
    return b.match_pct - a.match_pct;
  });

  const offset = Math.max(0, Number(req.query.offset || 0) || 0);
  const limitParam = Number(req.query.limit || 0);
  const paginatedJobs =
    limitParam > 0 ? jobs.slice(offset, offset + Math.min(limitParam, 100)) : jobs;

  res.json({
    jobs: paginatedJobs,
    total: jobs.length,
    offset,
    limit: limitParam > 0 ? limitParam : jobs.length,
    applications: bundle.applications,
    readinessContext: {
      resumeReady,
      completedProjectsCount,
      yearOfStudy: bundle.profile.year_of_study,
    },
  });
});

jobsRouter.post('/applications', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const schema = z.object({
    job_id: z.string().min(1),
    role: z.string().min(1),
    company: z.string().min(1),
    status: z.enum(['Interested', 'Saved', 'Applied', 'Interview', 'Rejected', 'Selected']),
    notes: z.string().default(''),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application payload' });
  }
  if (!user.isDemo) {
    const catalog = await store.getCatalog();
    const matchedJob = catalog.jobs.find((j) => j.job_id === parsed.data.job_id);
    const matchedOpp = catalog.opportunities.find((o) => o.opportunity_id === parsed.data.job_id);
    if (
      matchedJob?.record_type === 'sample_demo' ||
      matchedOpp?.record_type === 'sample_demo' ||
      parsed.data.job_id.startsWith('sample-')
    ) {
      return res.status(400).json({
        error: 'Sample demo records cannot be saved as real student applications.',
      });
    }
  }
  const applications = await store.upsertApplication(user.uid, {
    application_id: `app-${crypto.randomUUID().slice(0, 8)}`,
    uid: user.uid,
    ...parsed.data,
    updated_at: new Date().toISOString(),
  });
  res.status(201).json({ applications });
});

const patchApplicationSchema = z.object({
  status: z.enum(['Interested', 'Saved', 'Applied', 'Interview', 'Rejected', 'Selected']).optional(),
  notes: z.string().max(2000).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

jobsRouter.patch('/applications/:applicationId', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const parsed = patchApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application update' });
  }
  const bundle = await store.getUserBundle(user.uid);
  const existing = bundle.applications.find(
    (a) => a.application_id === req.params.applicationId
  );
  if (!existing) return res.status(404).json({ error: 'Application not found' });

  const status = (parsed.data.status || existing.status) as ApplicationStatus;
  const notes = parsed.data.notes !== undefined ? parsed.data.notes : existing.notes;
  const deadline = parsed.data.deadline !== undefined ? parsed.data.deadline : existing.deadline;
  const applications = await store.upsertApplication(user.uid, {
    ...existing,
    status,
    notes,
    ...(deadline ? { deadline } : {}),
  });
  res.json({ applications });
});

jobsRouter.post('/applications/:applicationId/connect-prep', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const bundle = await store.getUserBundle(user.uid);
  const existing = bundle.applications.find((a) => a.application_id === req.params.applicationId);
  if (!existing) return res.status(404).json({ error: 'Application not found' });
  if (!bundle.roadmap) {
    return res.status(400).json({ error: 'Generate your career roadmap first before connecting interview prep.' });
  }

  const defaultDue = new Date();
  defaultDue.setUTCDate(defaultDue.getUTCDate() + 5);
  const dueDate = existing.deadline || defaultDue.toISOString().slice(0, 10);

  const roadmap = await store.updateRoadmap(user.uid, {
    addTask: {
      title: `Interview & prep: ${existing.role} at ${existing.company}`,
      what_to_do: `Prepare role-specific project walkthroughs, review missing skill gaps, and check ${existing.status} stage notes.`,
      why_it_matters: 'Aligns your roadmap milestones directly with your active job/internship pipeline.',
      completion_criteria: 'Review mock interview questions in Professional Identity and finalize notes.',
      due_date: dueDate,
      priority: 'high',
      linked_job_id: existing.job_id,
    },
  });
  const applications = await store.upsertApplication(user.uid, {
    ...existing,
    prep_milestone_added: true,
  });
  res.status(201).json({ roadmap, applications });
});

jobsRouter.delete('/applications/:applicationId', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const applications = await store.deleteApplication(user.uid, String(req.params.applicationId));
  res.json({ applications });
});
