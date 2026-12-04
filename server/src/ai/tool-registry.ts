import type { LLMToolDefinition } from './interfaces/llm-provider.interface.js';

export const CAREEROS_TOOL_REGISTRY: LLMToolDefinition[] = [
  {
    name: 'getStudentProfile',
    description:
      'Fetch the student profile, skills, interests, academic background, target career, roadmap progress, alerts, and weekly plan.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'getCareerRequirements',
    description:
      'Retrieve structured career details, required skills, progression, and Indian context from the dataset.',
    parameters: {
      type: 'object',
      properties: {
        career_id: { type: 'string', description: 'Career ID or role name keyword' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'analyseSkillGap',
    description:
      'Compare the student existing skills against a career or target role and list matching vs missing skills.',
    parameters: {
      type: 'object',
      properties: {
        career_id: { type: 'string', description: 'Career ID or role name to analyse against' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'generateRoadmap',
    description:
      'Propose generating or regenerating the student career roadmap for a specified career_id. Requires student confirmation before saving.',
    parameters: {
      type: 'object',
      properties: {
        career_id: { type: 'string', description: 'Target career_id to generate a roadmap for' },
      },
      required: ['career_id'],
      additionalProperties: false,
    },
    requiresConfirmation: true,
  },
  {
    name: 'searchCourses',
    description:
      'Search verified learning resources and courses from the database by skill or difficulty.',
    parameters: {
      type: 'object',
      properties: {
        skill: { type: 'string', description: 'Skill name to filter courses by' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'recommendProjects',
    description:
      'Recommend guided portfolio projects from the dataset matched to student skills or career.',
    parameters: {
      type: 'object',
      properties: {
        career_id: { type: 'string', description: 'Optional career_id to prioritize projects for' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'searchOpportunities',
    description:
      'Search hackathons, fellowships, competitions, scholarships, and workshops from the database.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword or skill filter' },
        only_open: { type: 'boolean', description: 'Only return currently open opportunities' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'analyseResume',
    description:
      'Retrieve the student latest uploaded resume analysis, extracted skills, and readiness gaps.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'matchJobs',
    description:
      'Compare internships and jobs from the database (or a specific job_id) against the student skills.',
    parameters: {
      type: 'object',
      properties: {
        job_id: { type: 'string', description: 'Optional specific job_id to inspect' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'updateProgress',
    description:
      'Propose marking a roadmap milestone completed or incomplete. Requires student confirmation.',
    parameters: {
      type: 'object',
      properties: {
        milestone_id: { type: 'string', description: 'Milestone ID to update' },
        completed: { type: 'boolean', description: 'Target completion boolean' },
      },
      required: ['milestone_id', 'completed'],
      additionalProperties: false,
    },
    requiresConfirmation: true,
  },
  {
    name: 'generateWeeklyPlan',
    description:
      'Propose creating a personalized 3-task weekly action plan based on missing skills and roadmap. Requires student confirmation.',
    parameters: {
      type: 'object',
      properties: {
        focus_skill: { type: 'string', description: 'Optional skill to prioritize this week' },
      },
      additionalProperties: false,
    },
    requiresConfirmation: true,
  },
];

export const MUTATING_TOOL_NAMES = new Set(
  CAREEROS_TOOL_REGISTRY.filter((t) => t.requiresConfirmation).map((t) => t.name)
);
