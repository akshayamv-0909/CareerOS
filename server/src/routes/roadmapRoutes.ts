import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { buildRoadmapForCareer } from '../services/careerEngine.js';
import { computeCentralizedProgress } from '../services/progressEngine.js';
import { store } from '../services/store.js';

export const roadmapRouter = Router();
roadmapRouter.use(requireAuth);

roadmapRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const summary = computeCentralizedProgress(bundle, catalog);

  res.json({
    roadmap: bundle.roadmap,
    targetCareer,
    careers: catalog.careers,
    courses: catalog.courses,
    projects: catalog.projects,
    profile: bundle.profile,
    learningProgress: bundle.learningProgress,
    projectProgress: bundle.projectProgress,
    summary,
  });
});

roadmapRouter.post('/generate', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const careerId = String(req.body?.career_id || '').trim();
  const learningPace = req.body?.learning_pace as 'steady' | 'balanced' | 'intensive' | undefined;
  const weeklyStudyHours =
    typeof req.body?.weekly_study_hours === 'number'
      ? Math.max(2, Math.min(60, req.body.weekly_study_hours))
      : undefined;

  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const targetId = careerId || bundle.profile.target_career_id;
  const career = catalog.careers.find((c) => c.career_id === targetId);
  if (!career) {
    return res.status(400).json({ error: 'Valid career_id is required to generate a roadmap.' });
  }

  if (learningPace || weeklyStudyHours) {
    await store.updateProfile(user.uid, {
      ...(learningPace ? { learning_pace: learningPace } : {}),
      ...(weeklyStudyHours ? { weekly_study_hours: weeklyStudyHours } : {}),
    });
  }

  const roadmap = buildRoadmapForCareer(
    career,
    {
      ...bundle.profile,
      ...(learningPace ? { learning_pace: learningPace } : {}),
      ...(weeklyStudyHours ? { weekly_study_hours: weeklyStudyHours } : {}),
    },
    catalog.courses,
    catalog.projects,
    {
      assessment: bundle.assessment,
      existingProgress: bundle.learningProgress,
      learningPace,
      weeklyStudyHours,
    }
  );
  const saved = await store.saveRoadmap(user.uid, roadmap);
  res.status(201).json({ roadmap: saved, targetCareer: career });
});

const patchRoadmapSchema = z.object({
  short_term_goals: z.array(z.string().min(1)).optional(),
  long_term_goals: z.array(z.string().min(1)).optional(),
  milestoneId: z.string().optional(),
  completed: z.boolean().optional(),
  taskId: z.string().optional(),
  taskStatus: z.enum(['pending', 'in_progress', 'completed']).optional(),
  evidence_note: z.string().max(1000).optional(),
  evidence_url: z.string().max(400).optional(),
  rescheduleDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format').optional(),
  confirmReschedule: z.boolean().optional(),
  addTask: z
    .object({
      milestoneId: z.string().optional(),
      title: z.string().min(2).max(160),
      what_to_do: z.string().min(2).max(400),
      why_it_matters: z.string().min(2).max(400),
      completion_criteria: z.string().min(2).max(400),
      due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      priority: z.enum(['high', 'medium', 'low']).optional(),
      linked_opportunity_id: z.string().optional(),
      linked_job_id: z.string().optional(),
    })
    .optional(),
});

roadmapRouter.patch('/', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const parsed = patchRoadmapSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid roadmap update' });
  }
  try {
    const roadmap = await store.updateRoadmap(user.uid, parsed.data);
    res.json({ roadmap });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update roadmap' });
  }
});
