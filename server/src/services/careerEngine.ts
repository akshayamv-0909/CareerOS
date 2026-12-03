import crypto from 'crypto';
import type {
  AssessmentRecord,
  CareerRecommendation,
  CareerRecord,
  CourseRecord,
  ProjectRecord,
  RoadmapMilestone,
  RoadmapRecord,
  StudentProfile,
} from '../../../shared/types.js';

function normalizeSet(arr: string[]): Set<string> {
  return new Set(arr.map((s) => s.trim().toLowerCase()).filter(Boolean));
}

function overlapCount(source: string[], targetSet: Set<string>): string[] {
  return source.filter((item) => targetSet.has(item.trim().toLowerCase()));
}

export function scoreCareersForStudent(
  answers: AssessmentRecord['answers'],
  careers: CareerRecord[]
): {
  top3: CareerRecommendation[];
  alternatives: CareerRecommendation[];
} {
  const skillSet = normalizeSet([...answers.technical_skills, ...answers.non_technical_skills]);
  const interestSet = normalizeSet(answers.interests);
  const strengthSet = normalizeSet(answers.strengths);
  const subjectSet = normalizeSet(answers.favourite_subjects);

  const scored = careers.map((career) => {
    const matchingSkills = overlapCount(career.required_skills, skillSet);
    const missingSkills = career.required_skills.filter(
      (s) => !skillSet.has(s.trim().toLowerCase())
    );

    const skillRatio =
      career.required_skills.length > 0
        ? matchingSkills.length / career.required_skills.length
        : 0;

    const matchedInterests = overlapCount(career.matching_interests, interestSet);
    const interestRatio =
      career.matching_interests.length > 0
        ? matchedInterests.length / career.matching_interests.length
        : 0;

    const matchedStrengths = overlapCount(career.matching_strengths, strengthSet);
    const strengthRatio =
      career.matching_strengths.length > 0
        ? matchedStrengths.length / career.matching_strengths.length
        : 0;

    const matchedSubjects = overlapCount(career.matching_subjects, subjectSet);
    const subjectRatio =
      career.matching_subjects.length > 0
        ? matchedSubjects.length / career.matching_subjects.length
        : 0;

    // Weighted match: even students with 0 existing skills get meaningful matches via interests/strengths/subjects
    const rawScore =
      skillRatio * 0.4 +
      interestRatio * 0.28 +
      strengthRatio * 0.17 +
      subjectRatio * 0.15;

    const compatibilityPct = Math.max(28, Math.min(96, Math.round(rawScore * 100)));

    const reasons: string[] = [];
    if (matchedInterests.length > 0) reasons.push(`interests in ${matchedInterests.slice(0, 2).join(' & ')}`);
    if (matchedSubjects.length > 0) reasons.push(`subjects like ${matchedSubjects.slice(0, 2).join(' & ')}`);
    if (matchedStrengths.length > 0) reasons.push(`strengths in ${matchedStrengths.slice(0, 2).join(' & ')}`);
    if (matchingSkills.length > 0) reasons.push(`existing skills (${matchingSkills.slice(0, 3).join(', ')})`);

    const explanation =
      reasons.length > 0
        ? `Matches your ${reasons.join(', ')}. To build readiness for ${career.role_name}, focus next on ${missingSkills.slice(0, 3).join(', ') || 'applied portfolio projects'}.`
        : `${career.role_name} is a structured pathway in ${career.industry}. Starting with ${missingSkills.slice(0, 3).join(', ')} will help you test fit through hands-on work.`;

    const rec: CareerRecommendation = {
      career_id: career.career_id,
      role_name: career.role_name,
      industry: career.industry,
      compatibility_pct: compatibilityPct,
      matching_skills: matchingSkills,
      missing_skills: missingSkills,
      explanation,
      recommended_qualifications: career.recommended_qualifications,
      career_progression: career.career_progression,
      alternative_paths: career.alternative_paths,
      generated_by: 'rule_engine',
    };

    return { rec, career };
  });

  scored.sort((a, b) => b.rec.compatibility_pct - a.rec.compatibility_pct);

  const top3 = scored.slice(0, 3).map((s) => s.rec);
  const topIds = new Set(top3.map((t) => t.career_id));

  // Alternative paths: prioritize explicit alternative_paths of the top career that aren't already in top3
  const topAltIds = new Set(scored[0]?.career.alternative_paths || []);
  const altCandidates = scored
    .filter((s) => !topIds.has(s.rec.career_id))
    .sort((a, b) => {
      const aPreferred = topAltIds.has(a.rec.career_id) ? 1 : 0;
      const bPreferred = topAltIds.has(b.rec.career_id) ? 1 : 0;
      if (aPreferred !== bPreferred) return bPreferred - aPreferred;
      return b.rec.compatibility_pct - a.rec.compatibility_pct;
    });

  const alternatives = altCandidates.slice(0, 2).map((s) => s.rec);
  return { top3, alternatives };
}

export function buildRoadmapForCareer(
  career: CareerRecord,
  profile: StudentProfile,
  courses: CourseRecord[],
  projects: ProjectRecord[]
): RoadmapRecord {
  const existingSkills = normalizeSet([
    ...profile.technical_skills,
    ...profile.non_technical_skills,
  ]);

  const matchedSkills = career.required_skills.filter((s) =>
    existingSkills.has(s.trim().toLowerCase())
  );
  const missingSkills = career.required_skills.filter(
    (s) => !existingSkills.has(s.trim().toLowerCase())
  );

  const orderedSkills = [...matchedSkills, ...missingSkills];
  const careerProjects = projects.filter((p) => p.related_careers.includes(career.career_id));

  const milestones: RoadmapMilestone[] = [];
  let weekCounter = 1;

  if (matchedSkills.length > 0) {
    const matchedCourseIds = courses
      .filter((c) =>
        c.related_skills.some((rs) =>
          matchedSkills.some((ms) => ms.toLowerCase() === rs.toLowerCase())
        )
      )
      .slice(0, 2)
      .map((c) => c.course_id);

    milestones.push({
      id: `ms-${crypto.randomUUID().slice(0, 6)}`,
      week: `Weeks ${weekCounter}–${weekCounter + 1}`,
      title: `Consolidate Existing Foundations (${matchedSkills.slice(0, 2).join(' & ')})`,
      description: `Apply your current skills (${matchedSkills.join(', ')}) to a structured mini-exercise before tackling new topics.`,
      skills: matchedSkills,
      recommended_course_ids: matchedCourseIds,
      suggested_project_ids: careerProjects.slice(0, 1).map((p) => p.project_id),
      completed: false,
    });
    weekCounter += 2;
  }

  // Group missing skills into focused 2-week milestones
  for (let i = 0; i < missingSkills.length; i += 2) {
    const chunk = missingSkills.slice(i, i + 2);
    const matchingCourses = courses
      .filter((c) =>
        c.related_skills.some((rs) => chunk.some((sk) => sk.toLowerCase() === rs.toLowerCase()))
      )
      .slice(0, 2)
      .map((c) => c.course_id);

    const matchingProjects = careerProjects
      .filter((p) =>
        p.required_skills.some((rs) => chunk.some((sk) => sk.toLowerCase() === rs.toLowerCase()))
      )
      .slice(0, 1)
      .map((p) => p.project_id);

    milestones.push({
      id: `ms-${crypto.randomUUID().slice(0, 6)}`,
      week: `Weeks ${weekCounter}–${weekCounter + 1}`,
      title: `Build Core Competency: ${chunk.join(' & ')}`,
      description: `Study verified resources for ${chunk.join(' and ')} and verify understanding with practical implementation.`,
      skills: chunk,
      recommended_course_ids: matchingCourses,
      suggested_project_ids: matchingProjects,
      completed: false,
    });
    weekCounter += 2;
  }

  // Final portfolio & application readiness milestone
  milestones.push({
    id: `ms-${crypto.randomUUID().slice(0, 6)}`,
    week: `Weeks ${weekCounter}–${weekCounter + 1}`,
    title: `Portfolio Showcase & Role Readiness`,
    description: `Publish at least one documented ${career.role_name} project on GitHub, review resume alignment, and shortlist relevant opportunities.`,
    skills: orderedSkills.slice(0, 3),
    recommended_course_ids: [],
    suggested_project_ids: careerProjects.slice(-1).map((p) => p.project_id),
    completed: false,
  });

  return {
    roadmap_id: `rm-${crypto.randomUUID().slice(0, 8)}`,
    uid: profile.uid,
    career_id: career.career_id,
    career_name: career.role_name,
    short_term_goals: [
      missingSkills.length > 0
        ? `Learn ${missingSkills.slice(0, 2).join(' and ')} over the next 4 weeks`
        : `Deepen applied depth across ${career.role_name} workflows`,
      `Complete 1 portfolio-ready project aligned with ${career.role_name}`,
    ],
    long_term_goals: [
      `Build full readiness across all ${career.required_skills.length} core skills for ${career.role_name}`,
      `Prepare GitHub, resume, and applications for ${career.career_progression[0] || 'entry-level roles'}`,
    ],
    milestones,
    updated_at: new Date().toISOString(),
  };
}
