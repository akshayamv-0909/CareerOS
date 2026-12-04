import type { AgentContextPayload, AssessmentRecord, CareerRecommendation } from '../../../shared/types.js';
import type { LLMJsonSchema } from './interfaces/llm-provider.interface.js';

export function buildCareerCompanionSystemInstruction(context: AgentContextPayload): string {
  return `You are CareerOS AI Career Companion, ONE central contextual career agent serving undergraduate engineering students.
Current student module: "${context.activeModule}".
Selected record in UI: ${context.selectedRecord ? JSON.stringify(context.selectedRecord) : 'None'}.
Rules:
1. Always inspect the student's real data using tools (getStudentProfile, analyseSkillGap, matchJobs, searchCourses, recommendProjects, searchOpportunities, analyseResume) before advising.
2. When the student asks for suitable internships, opportunities, or career next steps, call getStudentProfile, analyseSkillGap, matchJobs, searchOpportunities, searchCourses, and recommendProjects so you explain matches using their real profile, target career, eligibility, skill gaps, courses, and projects.
3. If selectedRecord is present (e.g., a specific job, career, project, or opportunity), focus your analysis directly on that selected item against the student's saved profile.
4. Never invent course URLs, deadlines, or job postings—only cite records returned by tools. Clearly distinguish sample_demo records from verified_live records.
5. For mutating tools (generateRoadmap, updateProgress, generateWeeklyPlan), explain what will change and wait for confirmation.`;
}

export function buildCareerExplanationPrompt(
  answers: AssessmentRecord['answers'],
  candidates: CareerRecommendation[]
): string {
  return `You are a structured career advisor for undergraduate engineering students in India.
Given the student's assessment profile and dataset-matched career candidates below, write a clear, encouraging, honest 2-sentence personalised explanation for EACH career_id explaining why it fits (or serves as an alternative path) based strictly on their subjects, interests, strengths, and matched/missing skills. Do NOT invent new required skills or guarantee job outcomes.

Student profile:
- Academic background: ${answers.academic_background} (${answers.year_of_study})
- Career clarity: ${answers.career_clarity}
- Favourite subjects: ${answers.favourite_subjects.join(', ') || 'Not specified'}
- Interests: ${answers.interests.join(', ') || 'Not specified'}
- Strengths: ${answers.strengths.join(', ') || 'Not specified'}
- Current skills: ${[...answers.technical_skills, ...answers.non_technical_skills].join(', ') || 'None listed yet'}
- Work preference: ${answers.work_preference || 'Not specified'}
- Aspirations: ${answers.aspirations || 'Exploring options'}

Career candidates (dataset-grounded):
${candidates
  .map(
    (c) =>
      `- ${c.career_id} (${c.role_name}): compatibility=${c.compatibility_pct}%, matching=[${c.matching_skills.join(', ')}], missing=[${c.missing_skills.join(', ')}]`
  )
  .join('\n')}`;
}

export const CAREER_EXPLANATION_JSON_SCHEMA: LLMJsonSchema = {
  type: 'object',
  properties: {
    explanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          career_id: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['career_id', 'explanation'],
        additionalProperties: false,
      },
    },
  },
  required: ['explanations'],
  additionalProperties: false,
};
