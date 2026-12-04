import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { scoreCareersForStudent, buildRoadmapForCareer } from '../services/careerEngine.js';
import { personalizeCareerExplanations } from '../services/gemini.js';
import { store } from '../services/store.js';
import type { AssessmentRecord } from '../../../shared/types.js';

export const discoverRouter = Router();
discoverRouter.use(requireAuth);

const assessmentSchema = z.object({
  academic_background: z.string().min(1),
  year_of_study: z.string().min(1),
  favourite_subjects: z.array(z.string()).default([]),
  interests: z.array(z.string()).default([]),
  strengths: z.array(z.string()).default([]),
  technical_skills: z.array(z.string()).default([]),
  non_technical_skills: z.array(z.string()).default([]),
  work_preference: z.string().default(''),
  career_clarity: z.enum(['undecided', 'exploring', 'focused']).default('undecided'),
  aspirations: z.string().max(600).default(''),
  weekly_study_hours: z.number().min(2).max(60).optional(),
  learning_pace: z.enum(['steady', 'balanced', 'intensive']).optional(),
});

discoverRouter.get('/assessment', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  res.json({
    profile: bundle.profile,
    assessment: bundle.assessment,
    careers: catalog.careers,
  });
});

discoverRouter.post('/assessment', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const parsed = assessmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assessment answers' });
  }

  const catalog = await store.getCatalog();
  const { top3, alternatives } = scoreCareersForStudent(parsed.data, catalog.careers);

  // Personalize explanations with Gemini when configured (transparently falls back to rule_engine)
  const combined = [...top3, ...alternatives];
  const { recommendations, usedGemini } = await personalizeCareerExplanations(parsed.data, combined);

  const assessment: AssessmentRecord = {
    assessment_id: `assess-${crypto.randomUUID().slice(0, 8)}`,
    uid: user.uid,
    answers: parsed.data,
    top_recommendations: recommendations.slice(0, 3),
    alternative_recommendations: recommendations.slice(3),
    saved_career_ids: [],
    created_at: new Date().toISOString(),
  };

  await store.saveAssessment(user.uid, assessment, {
    academic_background: parsed.data.academic_background,
    year_of_study: parsed.data.year_of_study,
    favourite_subjects: parsed.data.favourite_subjects,
    interests: parsed.data.interests,
    strengths: parsed.data.strengths,
    technical_skills: parsed.data.technical_skills,
    non_technical_skills: parsed.data.non_technical_skills,
    work_preference: parsed.data.work_preference,
    aspirations: parsed.data.aspirations,
    ...(parsed.data.weekly_study_hours !== undefined
      ? { weekly_study_hours: parsed.data.weekly_study_hours }
      : {}),
    ...(parsed.data.learning_pace !== undefined ? { learning_pace: parsed.data.learning_pace } : {}),
  });

  res.status(201).json({
    assessment,
    usedGemini,
    disclaimer:
      'Career recommendations are structured advisory guidance grounded in occupational and skill datasets, not scientifically validated aptitude guarantees.',
  });
});

discoverRouter.post('/save-career', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const careerId = String(req.body?.career_id || '').trim();
  if (!careerId) {
    return res.status(400).json({ error: 'career_id is required' });
  }
  const saved_career_ids = await store.toggleSavedCareer(user.uid, careerId);
  res.json({ saved_career_ids });
});

discoverRouter.post('/select-goal', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const careerId = String(req.body?.career_id || '').trim();
  const learningPace = req.body?.learning_pace as 'steady' | 'balanced' | 'intensive' | undefined;
  const weeklyStudyHours =
    typeof req.body?.weekly_study_hours === 'number' ? req.body.weekly_study_hours : undefined;

  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);
  const career = catalog.careers.find((c) => c.career_id === careerId);
  if (!career) {
    return res.status(400).json({ error: 'Valid career_id is required to select a career goal.' });
  }

  await store.updateProfile(user.uid, {
    target_career_id: career.career_id,
    ...(learningPace ? { learning_pace: learningPace } : {}),
    ...(weeklyStudyHours ? { weekly_study_hours: weeklyStudyHours } : {}),
  });

  const updatedBundle = await store.getUserBundle(user.uid);
  const roadmap = buildRoadmapForCareer(
    career,
    updatedBundle.profile,
    catalog.courses,
    catalog.projects,
    {
      assessment: updatedBundle.assessment,
      existingProgress: updatedBundle.learningProgress,
      learningPace,
      weeklyStudyHours,
    }
  );
  const saved = await store.saveRoadmap(user.uid, roadmap);
  res.status(201).json({
    targetCareer: career,
    roadmap: saved,
    profile: updatedBundle.profile,
  });
});

discoverRouter.get('/careers/:careerId', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const [bundle, catalog] = await Promise.all([
    store.getUserBundle(user.uid, user.email, user.display_name),
    store.getCatalog(),
  ]);

  const career = catalog.careers.find((c) => c.career_id === req.params.careerId);
  if (!career) return res.status(404).json({ error: 'Career not found' });

  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map((s) =>
      s.trim().toLowerCase()
    )
  );
  const matching_skills = career.required_skills.filter((s) => studentSkills.has(s.toLowerCase()));
  const missing_skills = career.required_skills.filter((s) => !studentSkills.has(s.toLowerCase()));

  const relatedCourses = catalog.courses.filter((c) =>
    c.related_skills.some((rs) =>
      career.required_skills.some((reqSkill) => reqSkill.toLowerCase() === rs.toLowerCase())
    )
  );
  const relatedProjects = catalog.projects.filter((p) =>
    p.related_careers.includes(career.career_id)
  );
  const alternativeCareers = catalog.careers.filter((c) =>
    career.alternative_paths.includes(c.career_id)
  );

  res.json({
    career,
    matching_skills,
    missing_skills,
    relatedCourses,
    relatedProjects,
    alternativeCareers,
    isTarget: bundle.profile.target_career_id === career.career_id,
  });
});
