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

  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(norm)
  );
  const matchingSkills = targetCareer.required_skills.filter((s) => studentSkills.has(norm(s)));
  const missingSkills = targetCareer.required_skills.filter((s) => !studentSkills.has(norm(s)));

  // Rank courses: courses covering missing skills first
  const courses = [...catalog.courses].map((c) => {
    const coversMissing = c.related_skills.filter((rs) =>
      missingSkills.some((ms) => norm(ms) === norm(rs))
    );
    return {
      ...c,
      covers_missing_skills: coversMissing,
      relevance_score: coversMissing.length,
    };
  });
  courses.sort((a, b) => b.relevance_score - a.relevance_score);

  res.json({
    targetCareer,
    matchingSkills,
    missingSkills,
    courses,
    learningProgress: bundle.learningProgress,
  });
});

learnRouter.post('/enroll', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const courseId = String(req.body?.course_id || '').trim();
  if (!courseId) return res.status(400).json({ error: 'course_id is required' });
  const bundle = await store.getUserBundle(user.uid);
  const enrolled = new Set(bundle.learningProgress.enrolled_course_ids);
  enrolled.add(courseId);
  const updated = await store.updateLearningProgress(user.uid, {
    enrolled_course_ids: Array.from(enrolled),
    newActivity: `Enrolled in course: ${courseId}`,
  });
  res.json({ learningProgress: updated });
});

learnRouter.post('/complete', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const courseId = String(req.body?.course_id || '').trim();
  if (!courseId) return res.status(400).json({ error: 'course_id is required' });
  const bundle = await store.getUserBundle(user.uid);
  const completed = new Set(bundle.learningProgress.completed_course_ids);
  const enrolled = new Set(bundle.learningProgress.enrolled_course_ids);
  enrolled.add(courseId);
  if (completed.has(courseId)) completed.delete(courseId);
  else completed.add(courseId);

  const updated = await store.updateLearningProgress(user.uid, {
    enrolled_course_ids: Array.from(enrolled),
    completed_course_ids: Array.from(completed),
    newActivity: completed.has(courseId) ? `Completed course: ${courseId}` : undefined,
  });
  res.json({ learningProgress: updated });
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

  const projects = catalog.projects.map((p) => {
    const matched = p.required_skills.filter((s) => studentSkills.has(norm(s)));
    const missing = p.required_skills.filter((s) => !studentSkills.has(norm(s)));
    const progress = bundle.projectProgress.find((pp) => pp.project_id === p.project_id) || null;
    const careerMatch = Boolean(targetId && p.related_careers.includes(targetId));
    return {
      ...p,
      matched_skills: matched,
      missing_skills: missing,
      career_match: careerMatch,
      progress,
    };
  });
  projects.sort((a, b) => Number(b.career_match) - Number(a.career_match));

  res.json({ projects, targetCareerId: targetId });
});

buildRouter.post('/progress', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const schema = z.object({
    project_id: z.string().min(1),
    status: z.enum(['saved', 'in_progress', 'completed']),
    github_repo_url: z.string().optional(),
    notes: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update' });
  }
  const projectProgress = await store.upsertProjectProgress(user.uid, {
    ...parsed.data,
    updated_at: new Date().toISOString(),
  });
  res.json({ projectProgress });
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
  const q = norm(String(req.query.q || ''));

  const filtered = catalog.opportunities.filter((o) => {
    if (typeFilter && typeFilter !== 'all' && norm(o.type) !== typeFilter) return false;
    if (modeFilter && modeFilter !== 'all' && norm(o.mode) !== modeFilter) return false;
    if (statusFilter && statusFilter !== 'all' && norm(o.status) !== statusFilter) return false;
    if (q) {
      const hay = `${o.name} ${o.domain} ${o.organisation} ${o.required_skills.join(' ')} ${o.location}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const offset = Math.max(0, Number(req.query.offset || 0) || 0);
  const limitParam = Number(req.query.limit || 0);
  const paginated =
    limitParam > 0 ? filtered.slice(offset, offset + Math.min(limitParam, 100)) : filtered;

  res.json({
    opportunities: paginated,
    total: filtered.length,
    offset,
    limit: limitParam > 0 ? limitParam : filtered.length,
    savedOpportunityIds: bundle.savedOpportunityIds,
  });
});

opportunitiesRouter.post('/save', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const opportunityId = String(req.body?.opportunity_id || '').trim();
  if (!opportunityId) return res.status(400).json({ error: 'opportunity_id is required' });
  const savedOpportunityIds = await store.toggleSavedOpportunity(user.uid, opportunityId);
  res.json({ savedOpportunityIds });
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
  res.json({
    profile: bundle.profile,
    resumes: bundle.resumes,
    careers: catalog.careers,
  });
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
  const typeFilter = norm(String(req.query.type || ''));
  const q = norm(String(req.query.q || ''));

  const jobs = catalog.jobs
    .filter((j) => {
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
      return {
        ...j,
        matching_skills,
        missing_skills,
        match_pct,
      };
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application payload' });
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
  const applications = await store.upsertApplication(user.uid, {
    ...existing,
    status,
    notes,
  });
  res.json({ applications });
});

jobsRouter.delete('/applications/:applicationId', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const applications = await store.deleteApplication(user.uid, String(req.params.applicationId));
  res.json({ applications });
});
