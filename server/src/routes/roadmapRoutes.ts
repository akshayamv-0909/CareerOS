import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { buildRoadmapForCareer } from '../services/careerEngine.js';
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

  res.json({
    roadmap: bundle.roadmap,
    targetCareer,
    careers: catalog.careers,
    courses: catalog.courses,
    projects: catalog.projects,
  });
});

roadmapRouter.post('/generate', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const careerId = String(req.body?.career_id || '').trim();
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const targetId = careerId || bundle.profile.target_career_id;
  const career = catalog.careers.find((c) => c.career_id === targetId);
  if (!career) {
    return res.status(400).json({ error: 'Valid career_id is required to generate a roadmap.' });
  }

  const roadmap = buildRoadmapForCareer(
    career,
    bundle.profile,
    catalog.courses,
    catalog.projects
  );
  const saved = await store.saveRoadmap(user.uid, roadmap);
  res.status(201).json({ roadmap: saved, targetCareer: career });
});

const patchRoadmapSchema = z.object({
  short_term_goals: z.array(z.string().min(1)).optional(),
  long_term_goals: z.array(z.string().min(1)).optional(),
  milestoneId: z.string().optional(),
  completed: z.boolean().optional(),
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
