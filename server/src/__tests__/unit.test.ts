import { describe, expect, it } from 'vitest';
import {
  SEED_CAREERS,
  SEED_COURSES,
  SEED_PROJECTS,
  SEED_SKILLS,
} from '../data/seedCatalog.js';
import { createFreshDemoBundle } from '../data/demoStudent.js';
import { signLocalToken, verifyLocalToken } from '../middleware/auth.js';
import { buildRoadmapForCareer, scoreCareersForStudent } from '../services/careerEngine.js';
import { analyseResumeContent, extractSkillsFromText } from '../services/identityService.js';
import { parseRawDataset } from '../services/ingestion.js';
import { evaluateOpportunityStatus, hashPassword, verifyPassword } from '../services/store.js';

describe('careerEngine unit tests', () => {
  it('recommends top 3 + alternative paths for an undecided student with zero skills', () => {
    const { top3, alternatives } = scoreCareersForStudent(
      {
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '1st Year',
        favourite_subjects: ['Web Technologies', 'Computer Science'],
        interests: ['Building Software', 'Product Design'],
        strengths: ['Building Prototypes', 'System Thinking'],
        technical_skills: [],
        non_technical_skills: [],
        work_preference: 'Collaborative product engineering team',
        career_clarity: 'undecided',
        aspirations: '',
      },
      SEED_CAREERS
    );

    expect(top3).toHaveLength(3);
    expect(alternatives.length).toBeGreaterThanOrEqual(1);
    for (const rec of top3) {
      expect(rec.compatibility_pct).toBeGreaterThanOrEqual(28);
      expect(rec.compatibility_pct).toBeLessThanOrEqual(96);
      const career = SEED_CAREERS.find((c) => c.career_id === rec.career_id)!;
      const combined = new Set([...rec.matching_skills, ...rec.missing_skills]);
      expect(combined.size).toBe(career.required_skills.length);
    }
  });

  it('builds a milestone roadmap prioritizing matched foundations and missing skills', () => {
    const career = SEED_CAREERS.find((c) => c.career_id === 'ai-ml-engineer')!;
    const bundle = createFreshDemoBundle('u-1', 'u@test.edu', 'Unit Student');
    bundle.profile.technical_skills = ['Python'];

    const roadmap = buildRoadmapForCareer(career, bundle.profile, SEED_COURSES, SEED_PROJECTS);
    expect(roadmap.career_id).toBe('ai-ml-engineer');
    expect(roadmap.milestones.length).toBeGreaterThanOrEqual(4);
    expect(roadmap.milestones[0].skills).toContain('Python');
    expect(roadmap.short_term_goals.length).toBeGreaterThanOrEqual(1);
    expect(roadmap.long_term_goals.length).toBeGreaterThanOrEqual(1);
  });
});

describe('identityService skill extraction & resume readiness', () => {
  it('uses word boundaries so "projects" does not falsely trigger "ts" -> TypeScript', () => {
    const text =
      'Built ML projects with Python, SQL, PyTorch, and Docker, achieving 0.91 F1 and 0.94 AUC.';
    const extracted = extractSkillsFromText(text, SEED_SKILLS);
    expect(extracted).toContain('Python');
    expect(extracted).toContain('SQL');
    expect(extracted).toContain('Deep Learning');
    expect(extracted).toContain('Docker & Containers');
    expect(extracted).not.toContain('TypeScript');
  });

  it('detects F1/AUC metrics and avoids claiming guaranteed ATS pass', async () => {
    const bundle = createFreshDemoBundle('u-2', 'u2@test.edu', 'Resume Student');
    const career = SEED_CAREERS[0];
    const analysis = await analyseResumeContent({
      uid: 'u-2',
      filename: 'resume.txt',
      text: 'B.Tech CSE student (u2@test.edu, github.com/demo). Built regression projects with Python and Docker achieving 0.92 F1.',
      targetRole: career.role_name,
      career,
      skills: SEED_SKILLS,
      profile: bundle.profile,
    });
    const metricsCheck = analysis.readiness_checklist.find((c) =>
      c.label.includes('Measurable outcomes')
    );
    expect(metricsCheck?.passed).toBe(true);
    expect(analysis.improvements.join(' ').toLowerCase()).not.toContain('guaranteed');
  });
});

describe('auth & ingestion helpers', () => {
  it('hashes and verifies passwords cleanly', () => {
    const hashed = hashPassword('super-secret-123');
    expect(verifyPassword('super-secret-123', hashed)).toBe(true);
    expect(verifyPassword('wrong-password', hashed)).toBe(false);
  });

  it('signs and verifies local tokens and rejects tampered payloads', () => {
    const token = signLocalToken({
      uid: 'u-3',
      email: 'student@ace.edu.in',
      display_name: 'Student',
      role: 'student',
    });
    const decoded = verifyLocalToken(token);
    expect(decoded?.uid).toBe('u-3');
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyLocalToken(tampered)).toBeNull();
  });

  it('parses CSV and JSON datasets and evaluates expired opportunity status', () => {
    const csv = 'name,organisation,deadline\nHackathon A,Org A,2024-01-01\nHackathon B,Org B,2029-01-01';
    const rows = parseRawDataset(csv, 'csv');
    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe('Hackathon A');

    const jsonRows = parseRawDataset(JSON.stringify([{ title: 'Proj 1' }]), 'json');
    expect(jsonRows).toHaveLength(1);

    const expired = evaluateOpportunityStatus({
      opportunity_id: 'old-opp',
      name: 'Old Event',
      type: 'hackathon',
      domain: 'AI',
      organisation: 'Org',
      description: 'Test',
      required_skills: [],
      eligibility: 'All',
      location: 'Online',
      mode: 'online',
      deadline: '2024-01-01',
      official_url: 'https://example.com',
      status: 'open',
      source: 'Test',
      source_url: 'https://example.com',
      verification_status: 'sample',
      record_type: 'sample_demo',
      created_at: '2024-01-01T00:00:00Z',
      last_updated: '2024-01-01T00:00:00Z',
    });
    expect(expired.status).toBe('closed');
  });
});
