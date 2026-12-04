export type VerificationStatus = 'verified' | 'unverified' | 'sample';
export type RecordType = 'verified_live' | 'sample_demo';

export interface ProvenanceMetadata {
  source: string;
  source_url: string;
  verification_status: VerificationStatus;
  record_type: RecordType;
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
  is_demo?: boolean;
  updated_at: string;
}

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
  generated_by: 'gemini' | 'rule_engine';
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
  };
  top_recommendations: CareerRecommendation[];
  alternative_recommendations: CareerRecommendation[];
  saved_career_ids: string[];
  created_at: string;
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
}

export interface RoadmapRecord {
  roadmap_id: string;
  uid: string;
  career_id: string;
  career_name: string;
  short_term_goals: string[];
  long_term_goals: string[];
  milestones: RoadmapMilestone[];
  updated_at: string;
}

export interface LearningProgress {
  uid: string;
  enrolled_course_ids: string[];
  completed_course_ids: string[];
  daily_goal_minutes: number;
  weekly_plan_items: { id: string; title: string; skill: string; done: boolean }[];
  activity_log: { id: string; action: string; timestamp: string }[];
}

export interface ProjectProgressItem {
  project_id: string;
  status: 'saved' | 'in_progress' | 'completed';
  github_repo_url?: string;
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
  generated_by: 'gemini' | 'rule_engine';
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
  mode: 'gemini' | 'demo_tool_router';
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

export interface ServiceStatus {
  firebaseConfigured: boolean;
  geminiConfigured: boolean;
  mode: 'live' | 'demo';
  geminiModel: string;
  firebaseProjectId?: string | null;
  firestoreConnected?: boolean;
}
