import crypto from 'crypto';
import type {
  AssessmentRecord,
  CareerRecommendation,
  CareerRecord,
  CourseRecord,
  LearningPace,
  LearningProgress,
  ProjectRecord,
  RoadmapMilestone,
  RoadmapRecord,
  RoadmapTask,
  StudentProfile,
  TaskPriority,
} from '../../../shared/types.js';

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

interface PhaseBlueprint {
  title: string;
  description: string;
  skills: string[];
  objectives: string[];
  assignments: string[];
  deliverables: string[];
  completionCriteria: string;
  achievementTitle: string;
  priority: TaskPriority;
  requireEvidenceOnWeeklyTask?: boolean;
}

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
  projects: ProjectRecord[],
  options?: {
    assessment?: AssessmentRecord | null;
    existingProgress?: LearningProgress | null;
    learningPace?: LearningPace;
    weeklyStudyHours?: number;
  }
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

  const weeklyHours =
    options?.weeklyStudyHours ||
    profile.weekly_study_hours ||
    options?.assessment?.answers.weekly_study_hours ||
    Math.max(4, Math.round(((options?.existingProgress?.daily_goal_minutes || 45) * 6) / 60));

  const pace: LearningPace =
    options?.learningPace ||
    profile.learning_pace ||
    options?.assessment?.answers.learning_pace ||
    (weeklyHours >= 12 ? 'intensive' : weeklyHours <= 5 ? 'steady' : 'balanced');

  const weeksPerPhase = pace === 'intensive' ? 1 : pace === 'steady' ? 3 : 2;
  const daysPerPhase = weeksPerPhase * 7;
  const today = new Date();
  const isUpperYear = /3rd|Final|Graduate/i.test(profile.year_of_study || '');

  const blueprints: PhaseBlueprint[] = [];

  if (career.career_id === 'fullstack-developer') {
    blueprints.push(
      {
        title: 'Web Foundations & Git Workflow',
        description:
          'Master semantic HTML, responsive CSS, core JavaScript fundamentals, and clean Git/GitHub branching workflows.',
        skills: ['JavaScript', 'Git & GitHub'].filter((s) => career.required_skills.includes(s)),
        objectives: [
          'Build accessible semantic page layouts with responsive breakpoints',
          'Apply modern ES6+ JavaScript, DOM events, and async/await',
          'Use feature branches, commits, and README documentation on GitHub',
        ],
        assignments: ['Create and push a responsive developer landing section with clean commits'],
        deliverables: ['GitHub repository containing semantic HTML/CSS/JS practice app'],
        completionCriteria: 'Complete foundation course exercises and push initial GitHub commit.',
        achievementTitle: 'Web Foundations Builder',
        priority: 'high',
      },
      {
        title: 'Frontend Development with React & TypeScript',
        description:
          'Design modular, typed React components with hooks, routing, form state, and REST API consumption.',
        skills: ['React', 'TypeScript'].filter((s) => career.required_skills.includes(s)),
        objectives: [
          'Model props, state hooks, and reusable UI components with TypeScript',
          'Implement client-side routing and form validation with accessible error states',
        ],
        assignments: ['Build an interactive multi-view React workspace backed by typed state'],
        deliverables: ['Type-checked React frontend module with interactive filters'],
        completionCriteria: 'Complete React learning resource and implement typed UI components.',
        achievementTitle: 'React & TypeScript Practitioner',
        priority: 'high',
      },
      {
        title: 'Backend APIs & Authentication',
        description:
          'Develop modular Node.js & Express REST APIs with input validation, session verification, and error handling.',
        skills: ['Node.js & APIs'].filter((s) => career.required_skills.includes(s)),
        objectives: [
          'Design RESTful route handlers with Zod schema validation',
          'Implement authentication middleware and per-user authorization checks',
        ],
        assignments: ['Build and test CRUD API routes with negative authorization checks'],
        deliverables: ['Express API service handling validated user requests safely'],
        completionCriteria: 'Implement authenticated endpoints and verify 400/401 error paths.',
        achievementTitle: 'API & Auth Architect',
        priority: 'high',
      },
      {
        title: 'Database Design & Persistent Storage',
        description:
          'Design normalized SQL / document schemas, CRUD queries, indexing strategies, and ownership rules.',
        skills: ['SQL'].filter((s) => career.required_skills.includes(s)),
        objectives: [
          'Write relational joins, aggregations, and safe parameterized CRUD queries',
          'Enforce per-student document ownership and schema integrity',
        ],
        assignments: ['Connect backend routes to persistent database models'],
        deliverables: ['Schema definition and verified create/read/update/delete flow'],
        completionCriteria: 'Persist and reload user data cleanly across sessions.',
        achievementTitle: 'Database & Persistence Specialist',
        priority: 'medium',
      },
      {
        title: 'Full-Stack Capstone Projects & DSA',
        description:
          'Integrate frontend, backend, database, automated tests, and Data Structures & Algorithms problem solving.',
        skills: ['Data Structures & Algorithms', 'React', 'Node.js & APIs', 'SQL'].filter((s) =>
          career.required_skills.includes(s)
        ),
        objectives: [
          'Ship an end-to-end authenticated full-stack web application',
          'Solve core DSA array, tree, and graph interview patterns weekly',
        ],
        assignments: ['Submit a full-stack repository with live deployment link and automated tests'],
        deliverables: ['Deployed full-stack project with README and repository URL'],
        completionCriteria: 'Complete project stages and submit GitHub repository + live URL.',
        achievementTitle: 'Full-Stack Capstone Shipper',
        priority: 'high',
        requireEvidenceOnWeeklyTask: true,
      },
      {
        title: 'Career Readiness, Identity & Applications',
        description: `Polish technical resume, GitHub portfolio, mock interview explanations, and apply to ${isUpperYear ? 'full-stack internships & entry roles' : 'open-source programs & student buildathons'}.`,
        skills: orderedSkills.slice(0, 4),
        objectives: [
          'Align resume bullets and GitHub READMEs to full-stack engineering impact',
          'Prepare project architecture walkthroughs and behavioural answers',
        ],
        assignments: ['Complete resume audit and log targeted internship/opportunity applications'],
        deliverables: ['Reviewed resume record, GitHub link, and active application pipeline'],
        completionCriteria: 'Complete resume review and shortlist or apply to target roles.',
        achievementTitle: 'Full-Stack Career Ready',
        priority: 'high',
      }
    );
  } else {
    if (matchedSkills.length > 0) {
      blueprints.push({
        title: `Consolidate Existing Foundations (${matchedSkills.slice(0, 2).join(' & ')})`,
        description: `Apply your current strengths (${matchedSkills.join(', ')}) in a structured exercise before closing remaining skill gaps.`,
        skills: matchedSkills,
        objectives: [
          `Benchmark fluency across ${matchedSkills.join(', ')}`,
          'Document clean code and problem-solving notes on GitHub',
        ],
        assignments: [`Complete a focused refresher challenge using ${matchedSkills[0]}`],
        deliverables: ['Verified foundation notebook or starter repository commit'],
        completionCriteria: 'Confirm core fluency and log foundation practice evidence.',
        achievementTitle: 'Foundation Consolidated',
        priority: 'high',
      });
    }

    for (let i = 0; i < missingSkills.length; i += 2) {
      const chunk = missingSkills.slice(i, i + 2);
      blueprints.push({
        title: `Build Core Competency: ${chunk.join(' & ')}`,
        description: `Master ${chunk.join(' and ')} through verified learning resources and hands-on technical implementation.`,
        skills: chunk,
        objectives: [
          `Learn core concepts and common pitfalls in ${chunk.join(' and ')}`,
          `Apply ${chunk[0]} to a measurable technical exercise`,
        ],
        assignments: [`Complete verified coursework and practice lab for ${chunk.join(' + ')}`],
        deliverables: [`Completed course notes and practical exercise covering ${chunk[0]}`],
        completionCriteria: `Complete linked learning resource or submit hands-on evidence for ${chunk[0]}.`,
        achievementTitle: `${chunk[0]} Milestone Unlocked`,
        priority: i === 0 ? 'high' : 'medium',
      });
    }

    if (careerProjects.length > 0) {
      blueprints.push({
        title: `Practical Portfolio Implementation (${careerProjects[0].difficulty})`,
        description: `Build and document a practical ${career.role_name} project in Build & Showcase with a reproducible repository.`,
        skills: careerProjects[0].required_skills.slice(0, 4),
        objectives: careerProjects[0].objectives.slice(0, 3),
        assignments: [`Complete implementation stages for ${careerProjects[0].title}`],
        deliverables: ['GitHub repository URL with structured README.md and test results'],
        completionCriteria: 'Submit repository URL and complete project development stages.',
        achievementTitle: `${career.role_name} Builder`,
        priority: 'high',
        requireEvidenceOnWeeklyTask: true,
      });
    }

    blueprints.push({
      title: `Portfolio Showcase & ${isUpperYear ? 'Internship' : 'Opportunity'} Readiness`,
      description: `Finalize documented ${career.role_name} portfolio evidence, run Professional Identity checks, and target matching ${isUpperYear ? 'internships/roles' : 'competitions & hackathons'}.`,
      skills: orderedSkills.slice(0, 3),
      objectives: [
        `Ensure resume and GitHub showcase real ${career.role_name} deliverables`,
        'Prepare project explanations and submit targeted applications before deadlines',
      ],
      assignments: ['Upload resume for skill-gap verification and shortlist target opportunities'],
      deliverables: ['Resume readiness check + active tracked opportunities/applications'],
      completionCriteria: 'Verify resume alignment and prepare submission checklist.',
      achievementTitle: `${career.role_name} Career Ready`,
      priority: 'high',
    });
  }

  let weekCounter = 1;
  const milestones: RoadmapMilestone[] = [];

  for (let idx = 0; idx < blueprints.length; idx++) {
    const bp = blueprints[idx];
    const phaseNumber = idx + 1;
    const msId = `ms-${phaseNumber}-${crypto.randomUUID().slice(0, 5)}`;
    const prevId = idx > 0 ? milestones[idx - 1].id : null;

    const matchingCourses = courses
      .filter((c) =>
        c.related_skills.some((rs) => bp.skills.some((sk) => sk.toLowerCase() === rs.toLowerCase()))
      )
      .slice(0, 2);

    const matchingProjects = (careerProjects.length ? careerProjects : projects)
      .filter((p) =>
        p.required_skills.some((rs) => bp.skills.some((sk) => sk.toLowerCase() === rs.toLowerCase()))
      )
      .slice(0, 2);
    const chosenProjects = matchingProjects.length
      ? matchingProjects
      : careerProjects.slice(idx % Math.max(1, careerProjects.length), (idx % Math.max(1, careerProjects.length)) + 1);

    const startOffset = idx * daysPerPhase;
    const dueOffset = startOffset + daysPerPhase - 1;
    const startDate = addDaysIso(today, startOffset);
    const dueDate = addDaysIso(today, dueOffset);
    const midDate = addDaysIso(today, startOffset + Math.max(2, Math.floor(daysPerPhase / 2)));

    const primaryCourse = matchingCourses[0];
    const primaryProject = chosenProjects[0];

    const tasks: RoadmapTask[] = [
      {
        id: `tsk-${phaseNumber}-learn-${crypto.randomUUID().slice(0, 4)}`,
        title: primaryCourse
          ? `Study: ${primaryCourse.course_name}`
          : `Master core concepts in ${bp.skills[0] || career.role_name}`,
        cadence: 'weekly',
        what_to_do: primaryCourse
          ? `Complete modules from ${primaryCourse.course_name} (${primaryCourse.provider}, ${primaryCourse.duration}) focusing on ${bp.skills.join(', ')}.`
          : `Work through official documentation and guided exercises for ${bp.skills.join(', ')}.`,
        why_it_matters: `Closes priority skill gap needed before tackling ${bp.deliverables[0] || 'applied projects'}.`,
        completion_criteria: primaryCourse
          ? `Mark "${primaryCourse.course_name}" completed in Learn & Upskill or summarize key concepts covered.`
          : bp.completionCriteria,
        status: 'pending',
        priority: bp.priority,
        start_date: startDate,
        due_date: midDate,
        reminder_enabled: true,
        ...(primaryCourse ? { linked_course_id: primaryCourse.course_id } : {}),
      },
      {
        id: `tsk-${phaseNumber}-daily-${crypto.randomUUID().slice(0, 4)}`,
        title: `Daily practice block (${Math.max(25, Math.round((weeklyHours * 60) / 6))} mins/day): ${bp.skills[0] || career.role_name}`,
        cadence: 'daily',
        what_to_do: `Dedicate daily hands-on coding/practice reps on ${bp.skills.slice(0, 2).join(' and ')} following your ${pace} pace (${weeklyHours} hrs/week).`,
        why_it_matters: 'Consistent daily execution prevents week-end backlog and improves recall during technical interviews.',
        completion_criteria: 'Complete at least 4 focused practice sessions this week with code/notes.',
        status: 'pending',
        priority: 'medium',
        start_date: startDate,
        due_date: dueDate,
        reminder_enabled: true,
      },
      {
        id: `tsk-${phaseNumber}-build-${crypto.randomUUID().slice(0, 4)}`,
        title: primaryProject
          ? `Build deliverable: ${primaryProject.title}`
          : `Deliverable: ${bp.assignments[0] || bp.title}`,
        cadence: 'weekly',
        what_to_do: bp.assignments[0] || `Implement and document ${bp.title} on GitHub.`,
        why_it_matters: `Produces concrete proof of ${bp.skills.join(', ')} for recruiters and portfolio review.`,
        completion_criteria: bp.completionCriteria,
        requires_evidence: Boolean(bp.requireEvidenceOnWeeklyTask),
        status: 'pending',
        priority: 'high',
        start_date: midDate,
        due_date: dueDate,
        reminder_enabled: true,
        ...(primaryProject ? { linked_project_id: primaryProject.project_id } : {}),
      },
    ];

    const weekLabel =
      weeksPerPhase === 1
        ? `Week ${weekCounter}`
        : `Weeks ${weekCounter}–${weekCounter + weeksPerPhase - 1}`;

    milestones.push({
      id: msId,
      phase_number: phaseNumber,
      week: weekLabel,
      title: bp.title,
      description: bp.description,
      skills: bp.skills.length ? bp.skills : career.required_skills.slice(0, 2),
      recommended_course_ids: matchingCourses.map((c) => c.course_id),
      suggested_project_ids: chosenProjects.map((p) => p.project_id),
      learning_objectives: bp.objectives,
      practical_assignments: bp.assignments,
      expected_deliverables: bp.deliverables,
      estimated_duration: `${weeksPerPhase} week${weeksPerPhase > 1 ? 's' : ''} (~${weeklyHours * weeksPerPhase} hrs)`,
      start_date: startDate,
      due_date: dueDate,
      priority: bp.priority,
      status: 'not_started',
      dependencies: prevId ? [prevId] : [],
      completion_criteria: bp.completionCriteria,
      reminder_enabled: true,
      tasks,
      achievement_title: bp.achievementTitle,
      completed: false,
    });

    weekCounter += weeksPerPhase;
  }

  return {
    roadmap_id: `rm-${crypto.randomUUID().slice(0, 8)}`,
    uid: profile.uid,
    career_id: career.career_id,
    career_name: career.role_name,
    learning_pace: pace,
    weekly_study_hours: weeklyHours,
    short_term_goals: [
      missingSkills.length > 0
        ? `Close priority skill gaps (${missingSkills.slice(0, 2).join(' and ')}) over the next ${weeksPerPhase * 2} weeks`
        : `Deepen applied engineering depth across ${career.role_name} workflows`,
      `Ship 1 documented ${career.role_name} project with GitHub README & tests`,
    ],
    long_term_goals: [
      `Achieve full readiness across all ${career.required_skills.length} core ${career.role_name} skills`,
      `Prepare Professional Identity (resume, GitHub, interview prep) for ${career.career_progression[0] || 'entry-level roles'}`,
    ],
    milestones,
    generated_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
