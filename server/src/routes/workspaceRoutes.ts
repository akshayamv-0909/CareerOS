import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { computeCentralizedProgress, computeDeadlineAlerts } from '../services/progressEngine.js';
import { store } from '../services/store.js';

export const workspaceRouter = Router();

workspaceRouter.use(requireAuth);

const profilePatchSchema = z.object({
  display_name: z.string().min(1).max(80).optional(),
  academic_background: z.string().max(120).optional(),
  degree: z.string().max(80).optional(),
  branch: z.string().max(120).optional(),
  year_of_study: z.string().max(40).optional(),
  favourite_subjects: z.array(z.string()).optional(),
  interests: z.array(z.string()).optional(),
  strengths: z.array(z.string()).optional(),
  technical_skills: z.array(z.string()).optional(),
  non_technical_skills: z.array(z.string()).optional(),
  work_preference: z.string().max(160).optional(),
  career_preferences: z.array(z.string()).optional(),
  target_career_id: z.string().nullable().optional(),
  aspirations: z.string().max(600).optional(),
  github_url: z.string().max(250).optional(),
  linkedin_url: z.string().max(250).optional(),
  weekly_study_hours: z.number().min(2).max(60).optional(),
  learning_pace: z.enum(['steady', 'balanced', 'intensive']).optional(),
  timezone: z.string().max(80).optional(),
  reminder_preferences: z
    .object({
      upcoming_deadlines: z.boolean(),
      overdue_alerts: z.boolean(),
      weekly_digest: z.boolean(),
    })
    .optional(),
  identity_checklist: z.array(z.string()).optional(),
});

workspaceRouter.get('/overview', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const targetCareer =
    catalog.careers.find((c) => c.career_id === bundle.profile.target_career_id) || null;
  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map((s) =>
      s.toLowerCase()
    )
  );

  const requiredSkills = targetCareer ? targetCareer.required_skills : [];
  const skillsCompleted = requiredSkills.filter((s) => studentSkills.has(s.toLowerCase()));
  const skillsRemaining = requiredSkills.filter((s) => !studentSkills.has(s.toLowerCase()));

  const savedOpportunities = catalog.opportunities.filter((o) =>
    bundle.savedOpportunityIds.includes(o.opportunity_id)
  );

  const nextMilestone = bundle.roadmap?.milestones.find((m) => !m.completed) || null;
  let recommendedNextAction = {
    title: 'Complete your Guided Career Assessment',
    description: 'Share your interests, subjects, and skills to discover suitable career paths.',
    route: '/app/discover',
  };

  if (bundle.assessment && !bundle.roadmap) {
    recommendedNextAction = {
      title: 'Select a target career and generate your roadmap',
      description: 'Review your career recommendations and lock in a step-by-step milestone plan.',
      route: '/app/discover',
    };
  } else if (nextMilestone) {
    recommendedNextAction = {
      title: `Continue ${nextMilestone.week}: ${nextMilestone.title}`,
      description: nextMilestone.description,
      route: '/app/roadmap',
    };
  } else if (bundle.roadmap && skillsRemaining.length > 0) {
    recommendedNextAction = {
      title: `Learn ${skillsRemaining[0]}`,
      description: 'Close your next skill gap with verified courses and a portfolio project.',
      route: '/app/learn',
    };
  }

  const summary = computeCentralizedProgress(bundle, catalog);

  res.json({
    profile: bundle.profile,
    targetCareer,
    assessment: bundle.assessment,
    roadmap: bundle.roadmap,
    learningProgress: bundle.learningProgress,
    projectProgress: bundle.projectProgress,
    skillsCompleted: targetCareer ? summary.skills_completed : skillsCompleted,
    skillsRemaining: targetCareer ? summary.skills_remaining : skillsRemaining,
    savedOpportunities,
    applications: bundle.applications,
    resumesCount: bundle.resumes.length,
    recommendedNextAction,
    summary,
  });
});

workspaceRouter.get('/alerts', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  const alerts = computeDeadlineAlerts(bundle, catalog);
  res.json({
    alerts,
    unreadCount: alerts.filter((a) => !a.read).length,
    reminderPreferences: bundle.profile.reminder_preferences || {
      upcoming_deadlines: true,
      overdue_alerts: true,
      weekly_digest: true,
    },
  });
});

workspaceRouter.post('/alerts/read', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const alertIds = Array.isArray(req.body?.alertIds)
    ? req.body.alertIds.map((x: unknown) => String(x))
    : typeof req.body?.alertId === 'string'
    ? [req.body.alertId]
    : [];
  const bundle = await store.getUserBundle(user.uid, user.email, user.display_name);
  const existing = new Set(bundle.learningProgress.read_alert_ids || []);
  for (const id of alertIds) existing.add(id);
  const updated = await store.updateLearningProgress(user.uid, {
    read_alert_ids: Array.from(existing).slice(-100),
  });
  res.json({ read_alert_ids: updated.read_alert_ids || [] });
});

workspaceRouter.get('/profile', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const bundle = await store.getUserBundle(user.uid, user.email, user.display_name);
  res.json({ profile: bundle.profile });
});

workspaceRouter.put('/profile', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const parsed = profilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields' });
  }
  const updated = await store.updateProfile(user.uid, parsed.data);
  res.json({ profile: updated });
});

workspaceRouter.post('/demo/reset', async (req: AuthenticatedRequest, res) => {
  const variant = req.body?.variant === 'fresh' ? 'fresh' : 'populated';
  const bundle = await store.resetDemoWorkspace(variant);
  res.json({ ok: true, variant, profile: bundle.profile });
});
