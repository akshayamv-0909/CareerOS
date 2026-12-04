import crypto from 'crypto';
import { createRequire } from 'module';
import { Type } from '@google/genai';
import { env } from '../config/env.js';
import { getGeminiClient } from './gemini.js';
import type {
  CareerRecord,
  ResumeAnalysisRecord,
  SkillRecord,
  StudentProfile,
} from '../../../shared/types.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text: string }>;

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const data = await pdfParse(buffer);
  return (data.text || '').trim();
}

function escapeRegex(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractSkillsFromText(text: string, skills: SkillRecord[]): string[] {
  const matched: string[] = [];
  for (const sk of skills) {
    const terms = [sk.name, ...sk.aliases].map((t) => t.trim()).filter(Boolean);
    const hit = terms.some((term) => {
      const pattern = new RegExp(`(?<![a-z0-9])${escapeRegex(term)}(?![a-z0-9])`, 'i');
      return pattern.test(text);
    });
    if (hit) {
      matched.push(sk.name);
    }
  }
  return Array.from(new Set(matched));
}

export async function analyseResumeContent(params: {
  uid: string;
  filename: string;
  text: string;
  targetRole: string;
  career: CareerRecord | null;
  skills: SkillRecord[];
  profile: StudentProfile;
}): Promise<ResumeAnalysisRecord> {
  const { uid, filename, text, targetRole, career, skills, profile } = params;
  const extractedSkills = extractSkillsFromText(text, skills);
  const lower = text.toLowerCase();

  const hasEmail = /[\w.-]+@[\w.-]+\.\w+/.test(text);
  const hasGithub = lower.includes('github.com') || Boolean(profile.github_url);
  const hasLinkedin = lower.includes('linkedin.com') || Boolean(profile.linkedin_url);
  const hasEducation = /b\.?tech|b\.?e\.|bachelor|university|college|cgpa|gpa/.test(lower);
  const hasMetrics = /\d+%|\d+x|\b(rmse|mae|r2|f1|auc|roc|precision|recall|accuracy|latency|users|ms)\b/i.test(lower);
  const hasProjectsSection = /project|built|developed|implemented|deployed/.test(lower);

  const requiredForRole = career?.required_skills || [];
  const missingRoleSkills = requiredForRole.filter(
    (rs) => !extractedSkills.some((es) => es.toLowerCase() === rs.toLowerCase())
  );

  const missingInfo: string[] = [];
  if (!hasGithub) missingInfo.push('GitHub profile or repository links are missing.');
  if (!hasLinkedin) missingInfo.push('LinkedIn profile link is missing.');
  if (!hasMetrics) missingInfo.push('Quantified outcomes or evaluation metrics (e.g., latency, accuracy, test coverage) are missing.');
  if (missingRoleSkills.length > 0) {
    missingInfo.push(`Target role skills not evidenced in resume text: ${missingRoleSkills.slice(0, 4).join(', ')}.`);
  }

  const checklist = [
    {
      label: 'Contact & developer profile links',
      passed: hasEmail && hasGithub,
      detail: hasEmail && hasGithub
        ? 'Email and GitHub reference detected.'
        : 'Include a valid email address and public GitHub profile URL.',
    },
    {
      label: 'Academic background clearly stated',
      passed: hasEducation,
      detail: hasEducation
        ? 'Degree / college details present.'
        : 'Add degree, branch, and expected graduation year.',
    },
    {
      label: 'Applied projects documented',
      passed: hasProjectsSection,
      detail: hasProjectsSection
        ? 'Project implementation keywords found.'
        : 'Add 2–3 concise project bullets describing stack and outcome.',
    },
    {
      label: 'Measurable outcomes included',
      passed: hasMetrics,
      detail: hasMetrics
        ? 'Metrics or measurable outcomes found.'
        : 'Add concrete metrics (e.g., RMSE, API response time, dataset size) rather than vague claims.',
    },
  ];

  let projectFeedback = [
    hasProjectsSection
      ? 'Project descriptions are present; ensure each lists problem, tech stack, and verifiable output.'
      : 'No dedicated project section detected. Add 2 hands-on projects aligned with your target role.',
    hasGithub
      ? 'GitHub reference found—verify each pinned repository has a clear README and setup steps.'
      : 'Link public GitHub repositories so reviewers can inspect your actual code.',
  ];
  let improvements = [
    ...missingInfo,
    'Note: This checklist evaluates structural clarity only and does not guarantee passing automated ATS filters.',
  ];
  let improvedSummary = `${profile.year_of_study || 'Undergraduate'} ${profile.branch || 'Engineering'} student skilled in ${
    extractedSkills.slice(0, 4).join(', ') || 'foundational programming'
  }, targeting ${targetRole} roles through practical projects and structured coursework.`;
  let generatedBy: 'gemini' | 'rule_engine' = 'rule_engine';

  const ai = getGeminiClient();
  if (ai) {
    try {
      const resp = await ai.models.generateContent({
        model: env.geminiModel,
        contents: `Review this student resume text for a "${targetRole}" role in India.
Provide concise, honest feedback. Never claim guaranteed ATS pass.
Extracted skills from catalog: ${extractedSkills.join(', ') || 'None'}
Missing skills for ${targetRole}: ${missingRoleSkills.join(', ') || 'None'}
Resume text (truncated to 3500 chars):
${text.slice(0, 3500)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              project_feedback: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
              improved_summary: { type: Type.STRING },
            },
            required: ['project_feedback', 'improvements', 'improved_summary'],
          },
        },
      });
      const parsed = JSON.parse(resp.text || '{}');
      if (Array.isArray(parsed.project_feedback) && parsed.project_feedback.length) {
        projectFeedback = parsed.project_feedback;
      }
      if (Array.isArray(parsed.improvements) && parsed.improvements.length) {
        improvements = parsed.improvements;
      }
      if (typeof parsed.improved_summary === 'string' && parsed.improved_summary.trim()) {
        improvedSummary = parsed.improved_summary.trim();
      }
      generatedBy = 'gemini';
    } catch (err) {
      console.warn('Gemini resume review fallback:', err instanceof Error ? err.message : err);
    }
  }

  return {
    resume_id: `res-${crypto.randomUUID().slice(0, 8)}`,
    uid,
    filename,
    target_role: targetRole,
    extracted_skills: extractedSkills,
    missing_information: missingInfo,
    project_feedback: projectFeedback,
    improvements,
    improved_summary: improvedSummary,
    readiness_checklist: checklist,
    generated_by: generatedBy,
    created_at: new Date().toISOString(),
  };
}

export async function reviewLinkedInContent(params: {
  headline: string;
  about: string;
  experience: string;
  targetRole: string;
  career: CareerRecord | null;
  profile: StudentProfile;
}) {
  const { headline, about, experience, targetRole, career, profile } = params;
  const topSkills = (career?.required_skills || profile.technical_skills).slice(0, 5);

  const ai = getGeminiClient();
  if (ai) {
    try {
      const resp = await ai.models.generateContent({
        model: env.geminiModel,
        contents: `Review this engineering student's LinkedIn profile targeting "${targetRole}". Give practical, authentic improvements (no buzzword inflation).
Current Headline: ${headline}
Current About: ${about}
Current Experience/Projects: ${experience}
Target Role Required Skills: ${topSkills.join(', ')}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggested_headline: { type: Type.STRING },
              suggested_about: { type: Type.STRING },
              experience_tips: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommended_skills: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['suggested_headline', 'suggested_about', 'experience_tips', 'recommended_skills'],
          },
        },
      });
      const parsed = JSON.parse(resp.text || '{}');
      return { ...parsed, generated_by: 'gemini' as const };
    } catch (err) {
      console.warn('Gemini LinkedIn fallback:', err instanceof Error ? err.message : err);
    }
  }

  const branch = profile.branch || 'Engineering';
  const year = profile.year_of_study || 'Undergraduate';
  return {
    suggested_headline: `${year} ${branch} Student | Aspiring ${targetRole} | ${profile.technical_skills.slice(0, 3).join(' · ') || 'Python · SQL · Git'}`,
    suggested_about: `I am a ${year} ${branch} student focusing on ${targetRole}. Currently strengthening ${
      topSkills.slice(0, 3).join(', ')
    } through structured coursework and open-source projects on GitHub.`,
    experience_tips: [
      experience.trim()
        ? 'Start each project/internship bullet with an action verb, technical stack, and concrete outcome.'
        : 'Add 2 academic or personal projects under Experience/Projects with live demo or GitHub links.',
      'Avoid vague buzzwords ("passionate rockstar"); cite specific tools and what you built.',
    ],
    recommended_skills: topSkills,
    generated_by: 'rule_engine' as const,
  };
}

export async function inspectGithubPortfolio(githubUrl: string) {
  const raw = githubUrl.trim();
  const match = raw.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)(?:\/.*)?$/i);
  const candidate = match ? match[1] : raw.replace(/^@/, '');
  const isValidUsername = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(candidate);
  if (!isValidUsername) {
    throw new Error('Provide a valid GitHub profile URL (e.g. https://github.com/username)');
  }
  const username = candidate;

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=6`,
      {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CareerOS-App' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) {
      throw new Error(`GitHub API status ${res.status}`);
    }
    const repos = (await res.json()) as any[];
    return {
      username,
      fetched_live: true,
      repos: repos.map((r) => ({
        name: r.name,
        html_url: r.html_url,
        description: r.description || '',
        language: r.language || 'Mixed',
        stargazers_count: r.stargazers_count || 0,
        updated_at: r.updated_at,
        doc_suggestion: r.description
          ? 'Description present—ensure README includes setup steps, architecture, and sample output.'
          : 'Add a clear repository description and README.md explaining what this project solves.',
      })),
    };
  } catch (err) {
    return {
      username,
      fetched_live: false,
      note: 'Unable to reach live GitHub API right now (rate limit or offline). Showing documentation checklist.',
      repos: [],
      checklist: [
        'Pin 3–4 relevant repositories on your GitHub profile.',
        'Include an overview, tech stack, setup instructions, and screenshots in every README.md.',
        'Keep API keys and credentials out of committed files using .env.example.',
      ],
    };
  }
}
