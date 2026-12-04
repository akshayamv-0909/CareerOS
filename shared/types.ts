export type VerificationStatus = 'verified' | 'unverified' | 'sample';
export type RecordType = 'verified_live' | 'sample_demo';

export interface ProvenanceMetadata {
  source: string;
  source_url: string;
  verification_status: VerificationStatus;
  record_type: RecordType;
  verified_at?: string;
  created_at: string;
  last_updated: string;
}

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface CareerRecord extends ProvenanceMetadata {
  career_id: string;
  role_name: string;
  description: string;
  industry: string;
  required_skills: string[];
  recommended_qualifications: string[];
  difficulty_level: DifficultyLevel;
  career_progression: string[];
  alternative_paths: string[];
  matching_interests: string[];
  matching_strengths: string[];
  matching_subjects: string[];
  indian_context_notes: string;
}

export interface SkillRecord {
  skill_id: string;
  name: string;
  category: 'technical' | 'non_technical' | 'tool';
  aliases: string[];
  related_careers: string[];
}

export interface CourseRecord extends ProvenanceMetadata {
  course_id: string;
  course_name: string;
  provider: string;
  related_skills: string[];
  difficulty: DifficultyLevel;
  duration: string;
  resource_url: string;
}

export interface ProjectRecord extends ProvenanceMetadata {
  project_id: string;
  title: string;
  description: string;
  required_skills: string[];
  technologies: string[];
  difficulty: DifficultyLevel;
  objectives: string[];
  project_steps: string[];
  folder_structure: string;
  related_careers: string[];
}

export type OpportunityType =
  | 'hackathon'
  | 'buildathon'
  | 'ideathon'
  | 'coding_competition'
  | 'workshop'
  | 'bootcamp'
  | 'conference'
  | 'internship'
  | 'apprenticeship'
  | 'scholarship'
  | 'fellowship';

export interface OpportunityRecord extends ProvenanceMetadata {
  opportunity_id: string;
  name: string;
  type: OpportunityType;
  domain: string;
  organisation: string;
  description: string;
  required_skills: string[];
  eligibility: string;
  location: string;
  mode: 'online' | 'offline' | 'hybrid';
  deadline: string; // ISO date string YYYY-MM-DD
  official_url: string;
  status: 'open' | 'closed';
}

export interface JobRecord extends ProvenanceMetadata {
  job_id: string;
  role: string;
  company: string;
  type: 'internship' | 'full_time';
  required_skills: string[];
  eligibility: string;
  experience: string;
  location: string;
  mode: 'online' | 'offline' | 'hybrid';
  application_url: string;
  company_overview: string;
  related_careers: string[];
}

export type LearningPace = 'steady' | 'balanced' | 'intensive';
export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface ReminderPreferences {
  upcoming_deadlines: boolean;
  overdue_alerts: boolean;
  weekly_digest: boolean;
}

export interface StudentProfile {
  uid: string;
  email: string;
  display_name: string;
  academic_background: string;
  degree: string;
  branch: string;
  year_of_study: string;
  favourite_subjects: string[];
  interests: string[];
  strengths: string[];
  technical_skills: string[];
  non_technical_skills: string[];
  work_preference: string;
  career_preferences: string[];
  target_career_id: string | null;
  aspirations: string;
  github_url: string;
  linkedin_url: string;
  weekly_study_hours?: number;
  learning_pace?: LearningPace;
  timezone?: string;
  reminder_preferences?: ReminderPreferences;
  identity_checklist?: string[];
  is_demo?: boolean;
  updated_at: string;
}

export type LLMProviderId = 'openai' | 'gemini' | 'compatible';

export interface CareerRecommendation {
  career_id: string;
  role_name: string;
  industry: string;
  compatibility_pct: number;
  matching_skills: string[];
  missing_skills: string[];
  explanation: string;
  recommended_qualifications: string[];
  career_progression: string[];
  alternative_paths: string[];
  generated_by: LLMProviderId | 'rule_engine';
}

export interface AssessmentRecord {
  assessment_id: string;
  uid: string;
  answers: {
    academic_background: string;
    year_of_study: string;
    favourite_subjects: string[];
    interests: string[];
    strengths: string[];
    technical_skills: string[];
    non_technical_skills: string[];
    work_preference: string;
    career_clarity: 'undecided' | 'exploring' | 'focused';
    aspirations: string;
    weekly_study_hours?: number;
    learning_pace?: LearningPace;
  };
  top_recommendations: CareerRecommendation[];
  alternative_recommendations: CareerRecommendation[];
  saved_career_ids: string[];
  created_at: string;
}

export interface RoadmapTask {
  id: string;
  title: string;
  cadence: 'weekly' | 'daily';
  what_to_do: string;
  why_it_matters: string;
  completion_criteria: string;
  requires_evidence?: boolean;
  evidence_note?: string;
  evidence_url?: string;
  status: TaskStatus;
  priority: TaskPriority;
  start_date: string;
  due_date: string;
  original_due_date?: string;
  reminder_enabled?: boolean;
  linked_course_id?: string;
  linked_project_id?: string;
  linked_opportunity_id?: string;
  linked_job_id?: string;
  completed_at?: string;
}

export interface RoadmapMilestone {
  id: string;
  week: string;
  title: string;
  description: string;
  skills: string[];
  recommended_course_ids: string[];
  suggested_project_ids: string[];
  completed: boolean;
  completed_at?: string;
  phase_number?: number;
  status?: 'not_started' | 'in_progress' | 'completed';
  learning_objectives?: string[];
  practical_assignments?: string[];
  expected_deliverables?: string[];
  estimated_duration?: string;
  start_date?: string;
  due_date?: string;
  original_due_date?: string;
  priority?: TaskPriority;
  dependencies?: string[];
  completion_criteria?: string;
  reminder_enabled?: boolean;
  tasks?: RoadmapTask[];
  achievement_title?: string;
}

export interface RoadmapRecord {
  roadmap_id: string;
  uid: string;
  career_id: string;
  career_name: string;
  short_term_goals: string[];
  long_term_goals: string[];
  milestones: RoadmapMilestone[];
  learning_pace?: LearningPace;
  weekly_study_hours?: number;
  generated_at?: string;
  updated_at: string;
}

export interface WeeklyReviewSummary {
  reviewed_at: string;
  completed_count: number;
  incomplete_count: number;
  delayed_count: number;
  summary: string;
  schedule_impact: string;
}

export interface LearningProgress {
  uid: string;
  enrolled_course_ids: string[];
  completed_course_ids: string[];
  daily_goal_minutes: number;
  weekly_plan_items: {
    id: string;
    title: string;
    skill: string;
    done: boolean;
    due_date?: string;
    milestone_id?: string;
  }[];
  activity_log: { id: string; action: string; timestamp: string }[];
  read_alert_ids?: string[];
  last_weekly_review?: WeeklyReviewSummary;
}

export interface ProjectProgressItem {
  project_id: string;
  status: 'saved' | 'in_progress' | 'completed';
  github_repo_url?: string;
  live_url?: string;
  completed_steps?: number[];
  related_milestone_id?: string;
  notes?: string;
  updated_at: string;
}

export type ApplicationStatus =
  | 'Interested'
  | 'Saved'
  | 'Applied'
  | 'Interview'
  | 'Rejected'
  | 'Selected';

export interface ApplicationRecord {
  application_id: string;
  uid: string;
  job_id: string;
  role: string;
  company: string;
  status: ApplicationStatus;
  notes: string;
  deadline?: string;
  prep_milestone_added?: boolean;
  updated_at: string;
}

export interface ResumeAnalysisRecord {
  resume_id: string;
  uid: string;
  filename: string;
  target_role: string;
  extracted_skills: string[];
  missing_information: string[];
  project_feedback: string[];
  improvements: string[];
  improved_summary: string;
  readiness_checklist: { label: string; passed: boolean; detail: string }[];
  generated_by: LLMProviderId | 'rule_engine';
  created_at: string;
}

export type AgentModuleName =
  | 'overview'
  | 'discover'
  | 'roadmap'
  | 'learn'
  | 'build'
  | 'opportunities'
  | 'identity'
  | 'jobs'
  | 'applications'
  | 'companion'
  | 'profile';

export interface AgentSelectedRecord {
  kind: 'career' | 'course' | 'project' | 'opportunity' | 'job' | 'milestone' | 'resume';
  id: string;
  title: string;
  summary?: string;
  data?: Record<string, unknown>;
}

export interface AgentContextPayload {
  activeModule: AgentModuleName;
  selectedRecord?: AgentSelectedRecord | null;
}

export interface AgentPendingAction {
  action_id: string;
  tool_name: 'generateRoadmap' | 'updateProgress' | 'generateWeeklyPlan';
  summary: string;
  args: Record<string, unknown>;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used?: string[];
  pending_action?: AgentPendingAction | null;
  context?: AgentContextPayload | null;
  mode: LLMProviderId | 'demo_tool_router';
  provider?: LLMProviderId | 'fallback';
  model?: string;
  timestamp: string;
}

export type DatasetCategory = 'careers' | 'courses' | 'opportunities' | 'projects' | 'jobs';

export interface ImportValidationError {
  row: number;
  reason: string;
}

export interface ImportValidationReport {
  import_id: string;
  category: DatasetCategory;
  filename: string;
  total_rows: number;
  imported: number;
  rejected: number;
  duplicates: number;
  expired_marked_closed: number;
  errors: ImportValidationError[];
  imported_at: string;
}

export interface SkillGapDetail {
  skill: string;
  current_proficiency: number;
  required_proficiency: number;
  gap_pct: number;
  status: 'mastered' | 'in_progress' | 'missing';
}

export interface CareerAlert {
  id: string;
  kind: 'due_today' | 'overdue' | 'upcoming_deadline' | 'achievement' | 'weekly_plan' | 'delay' | 'opportunity_deadline' | 'application_deadline';
  severity: 'info' | 'warning' | 'danger' | 'success';
  title: string;
  message: string;
  module: AgentModuleName;
  route: string;
  target_id?: string;
  due_date?: string;
  read: boolean;
  created_at: string;
}

export interface CareerAchievement {
  id: string;
  title: string;
  description: string;
  module: AgentModuleName;
  earned: boolean;
  earned_at?: string;
  criteria: string;
}

export interface WeeklyActionPlan {
  weekly_objective: string;
  weekly_study_hours: number;
  priority_skills: string[];
  daily_actions: { id: string; title: string; skill: string; done: boolean; due_date?: string }[];
  recommended_resources: { course_id: string; course_name: string; provider: string; resource_url: string }[];
  project_task: { project_id: string; title: string; status: string } | null;
  expected_achievements: string[];
  completion_deadline: string;
  delayed_tasks_count: number;
  last_review?: WeeklyReviewSummary;
}

export interface CentralizedCareerSummary {
  overall_readiness_pct: number;
  skills_completed: string[];
  skills_remaining: string[];
  skill_breakdown: SkillGapDetail[];
  courses_completed_count: number;
  projects_completed_count: number;
  milestones_completed: number;
  milestones_total: number;
  upcoming_deadlines_count: number;
  overdue_count: number;
  opportunities_saved_count: number;
  applications_submitted_count: number;
  achievements: CareerAchievement[];
  alerts: CareerAlert[];
  weekly_plan: WeeklyActionPlan;
}

export interface ServiceStatus {
  firebaseConfigured: boolean;
  geminiConfigured: boolean;
  geminiOperational?: boolean;
  geminiError?: string | null;
  llmProvider?: LLMProviderId;
  llmModel?: string;
  llmConfigured?: boolean;
  llmOperational?: boolean;
  llmError?: string | null;
  mode: 'live' | 'demo';
  geminiModel: string;
  firebaseProjectId?: string | null;
  firestoreConnected?: boolean;
}
