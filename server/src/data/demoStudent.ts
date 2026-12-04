import type {
  ApplicationRecord,
  AssessmentRecord,
  LearningProgress,
  ProjectProgressItem,
  ResumeAnalysisRecord,
  RoadmapRecord,
  StudentProfile,
} from '../../../shared/types.js';

export const DEMO_STUDENT_UID = 'demo-student-ananya';
export const DEMO_FRESH_UID = 'demo-student-fresh';

export interface DemoUserBundle {
  profile: StudentProfile;
  assessment: AssessmentRecord | null;
  roadmap: RoadmapRecord | null;
  learningProgress: LearningProgress;
  projectProgress: ProjectProgressItem[];
  savedOpportunityIds: string[];
  applications: ApplicationRecord[];
  resumes: ResumeAnalysisRecord[];
}

export function createPopulatedDemoBundle(): DemoUserBundle {
  const now = new Date().toISOString();
  return {
    profile: {
      uid: DEMO_STUDENT_UID,
      email: 'ananya.demo@careeros.local',
      display_name: 'Ananya Sharma (Demo)',
      academic_background: 'B.Tech Undergraduate',
      degree: 'B.Tech',
      branch: 'Computer Science & Engineering',
      year_of_study: '3rd Year',
      favourite_subjects: ['Probability & Statistics', 'Computer Science', 'Database Management'],
      interests: ['Artificial Intelligence', 'Data & Patterns', 'Research & Experimentation'],
      strengths: ['Analytical Thinking', 'Mathematics', 'Debugging & Experimentation'],
      technical_skills: ['Python', 'SQL', 'Git & GitHub', 'NumPy & Pandas'],
      non_technical_skills: ['Structured Communication'],
      work_preference: 'Collaborative product engineering team',
      career_preferences: ['AI / Machine Learning Engineer', 'Data Scientist'],
      target_career_id: 'ai-ml-engineer',
      aspirations: 'Build practical applied ML systems and secure an AI/ML engineering internship before final year.',
      github_url: 'https://github.com/octocat',
      linkedin_url: 'https://www.linkedin.com/in/example-student',
      is_demo: true,
      updated_at: now,
    },
    assessment: {
      assessment_id: 'demo-assessment-1',
      uid: DEMO_STUDENT_UID,
      answers: {
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '3rd Year',
        favourite_subjects: ['Probability & Statistics', 'Computer Science', 'Database Management'],
        interests: ['Artificial Intelligence', 'Data & Patterns', 'Research & Experimentation'],
        strengths: ['Analytical Thinking', 'Mathematics', 'Debugging & Experimentation'],
        technical_skills: ['Python', 'SQL', 'Git & GitHub', 'NumPy & Pandas'],
        non_technical_skills: ['Structured Communication'],
        work_preference: 'Collaborative product engineering team',
        career_clarity: 'exploring',
        aspirations: 'Build practical applied ML systems and secure an AI/ML engineering internship before final year.',
      },
      top_recommendations: [
        {
          career_id: 'ai-ml-engineer',
          role_name: 'AI / Machine Learning Engineer',
          industry: 'Artificial Intelligence & Software',
          compatibility_pct: 78,
          matching_skills: ['Python', 'NumPy & Pandas', 'Git & GitHub'],
          missing_skills: ['Mathematics & Statistics', 'Machine Learning', 'Deep Learning', 'Docker & Containers'],
          explanation:
            'Sample Demo Explanation: Your Python, NumPy/Pandas, and Git foundation aligns well with AI/ML engineering. Focusing next on core ML algorithms, statistics, and containerization will close the remaining gap.',
          recommended_qualifications: [
            'B.Tech / B.E. in CSE, AI/DS, ECE, or Mathematics',
            'Portfolio of 2–3 end-to-end ML/LLM projects on GitHub',
          ],
          career_progression: ['ML / AI Intern', 'Junior ML Engineer', 'Machine Learning Engineer', 'Senior AI Systems Architect'],
          alternative_paths: ['data-scientist', 'backend-engineer', 'data-analyst'],
          generated_by: 'rule_engine',
        },
        {
          career_id: 'data-scientist',
          role_name: 'Data Scientist',
          industry: 'Analytics & Data Science',
          compatibility_pct: 74,
          matching_skills: ['Python', 'SQL', 'NumPy & Pandas', 'Structured Communication'],
          missing_skills: ['Mathematics & Statistics', 'Machine Learning', 'Data Visualization'],
          explanation:
            'Sample Demo Explanation: Strong alignment with your SQL and Probability & Statistics interest, offering an analytics-focused alternative to pure ML systems.',
          recommended_qualifications: ['Strong SQL querying and exploratory data analysis notebooks'],
          career_progression: ['Data Science Intern', 'Associate Data Scientist', 'Data Scientist'],
          alternative_paths: ['data-analyst', 'ai-ml-engineer'],
          generated_by: 'rule_engine',
        },
        {
          career_id: 'backend-engineer',
          role_name: 'Backend Software Engineer',
          industry: 'Software Engineering',
          compatibility_pct: 61,
          matching_skills: ['Python', 'SQL', 'Git & GitHub'],
          missing_skills: ['Node.js & APIs', 'Data Structures & Algorithms', 'Docker & Containers', 'Cloud Fundamentals (GCP/AWS)'],
          explanation:
            'Sample Demo Explanation: Combines your Python, SQL, and Database Management strengths if you enjoy reliable APIs and scalable server architecture.',
          recommended_qualifications: ['Understanding of system design, concurrency, and database indexing'],
          career_progression: ['Backend Engineering Intern', 'SDE-1 (Backend)', 'SDE-2'],
          alternative_paths: ['fullstack-developer', 'cloud-devops-engineer'],
          generated_by: 'rule_engine',
        },
      ],
      alternative_recommendations: [
        {
          career_id: 'data-analyst',
          role_name: 'Data & Business Analyst',
          industry: 'Analytics & Consulting',
          compatibility_pct: 68,
          matching_skills: ['SQL', 'NumPy & Pandas', 'Structured Communication'],
          missing_skills: ['Data Visualization', 'Mathematics & Statistics'],
          explanation: 'Faster entry route leveraging your SQL and Pandas skills for product and business analytics internships.',
          recommended_qualifications: ['Hands-on SQL case studies and BI dashboard portfolio'],
          career_progression: ['Analytics Intern', 'Junior Data Analyst', 'Senior Business Analyst'],
          alternative_paths: ['product-analyst', 'data-scientist'],
          generated_by: 'rule_engine',
        },
      ],
      saved_career_ids: ['ai-ml-engineer', 'data-scientist'],
      created_at: now,
    },
    roadmap: {
      roadmap_id: 'demo-roadmap-aiml',
      uid: DEMO_STUDENT_UID,
      career_id: 'ai-ml-engineer',
      career_name: 'AI / Machine Learning Engineer',
      short_term_goals: [
        'Complete foundational statistics and supervised ML algorithms in 6 weeks',
        'Ship 2 documented ML projects with clean READMEs on GitHub',
      ],
      long_term_goals: [
        'Deploy a containerized Gemini/RAG or PyTorch service to Cloud Run',
        'Apply to 3rd-year AI/ML summer internships with verified project proof',
      ],
      milestones: [
        {
          id: 'ms-1',
          week: 'Weeks 1–2',
          title: 'Python & Tabular Data Foundations',
          description: 'Master NumPy vectorization, Pandas data cleaning, and clean Git branching workflows.',
          skills: ['Python', 'NumPy & Pandas', 'Git & GitHub'],
          recommended_course_ids: ['kaggle-python'],
          suggested_project_ids: ['student-performance-analysis'],
          completed: true,
          completed_at: '2026-11-18T10:00:00Z',
        },
        {
          id: 'ms-2',
          week: 'Weeks 3–4',
          title: 'Probability, Statistics & Regression',
          description: 'Review distributions, hypothesis testing, gradient descent, and train/validation splits.',
          skills: ['Mathematics & Statistics'],
          recommended_course_ids: ['google-ml-crash-course'],
          suggested_project_ids: ['house-price-prediction'],
          completed: true,
          completed_at: '2026-11-28T15:30:00Z',
        },
        {
          id: 'ms-3',
          week: 'Weeks 5–6',
          title: 'Core Supervised & Unsupervised ML',
          description: 'Implement trees, ensembles, cross-validation, and feature pipelines in scikit-learn.',
          skills: ['Machine Learning'],
          recommended_course_ids: ['google-ml-crash-course'],
          suggested_project_ids: ['movie-recommendation-system'],
          completed: false,
        },
        {
          id: 'ms-4',
          week: 'Weeks 7–8',
          title: 'Deep Learning & Applied LLM Workflows',
          description: 'Build neural network foundations and document-grounded Gemini API applications.',
          skills: ['Deep Learning'],
          recommended_course_ids: ['huggingface-llm'],
          suggested_project_ids: ['ai-powered-chatbot'],
          completed: false,
        },
        {
          id: 'ms-5',
          week: 'Weeks 9–10',
          title: 'Containerization & Cloud Deployment',
          description: 'Package an ML/AI API in Docker and deploy publicly on Google Cloud Run.',
          skills: ['Docker & Containers'],
          recommended_course_ids: ['google-cloud-skills'],
          suggested_project_ids: ['ai-powered-chatbot'],
          completed: false,
        },
      ],
      updated_at: now,
    },
    learningProgress: {
      uid: DEMO_STUDENT_UID,
      enrolled_course_ids: ['kaggle-python', 'google-ml-crash-course', 'huggingface-llm'],
      completed_course_ids: ['kaggle-python'],
      daily_goal_minutes: 45,
      weekly_plan_items: [
        { id: 'wp-1', title: 'Finish Google ML Crash Course: Classification module', skill: 'Machine Learning', done: true },
        { id: 'wp-2', title: 'Implement cosine similarity recommender notebook', skill: 'Machine Learning', done: false },
        { id: 'wp-3', title: 'Review resume project bullets before PromptWars deadline', skill: 'Structured Communication', done: false },
      ],
      activity_log: [
        { id: 'act-1', action: 'Completed milestone: Probability, Statistics & Regression', timestamp: '2026-11-28T15:30:00Z' },
        { id: 'act-2', action: 'Completed course: Python & Intro to Machine Learning (Kaggle Learn)', timestamp: '2026-11-22T12:00:00Z' },
        { id: 'act-3', action: 'Saved opportunity: PromptWars x InTheLoop — Build your CareerOS', timestamp: '2026-12-01T09:15:00Z' },
      ],
    },
    projectProgress: [
      {
        project_id: 'house-price-prediction',
        status: 'completed',
        github_repo_url: 'https://github.com/example/house-price-pipeline',
        notes: 'Completed 5-fold cross-validation comparison with RMSE writeup.',
        updated_at: '2026-11-29T14:00:00Z',
      },
      {
        project_id: 'movie-recommendation-system',
        status: 'in_progress',
        notes: 'Working on TF-IDF genre similarity module.',
        updated_at: '2026-12-01T18:00:00Z',
      },
      {
        project_id: 'ai-powered-chatbot',
        status: 'saved',
        updated_at: now,
      },
    ],
    savedOpportunityIds: ['gsoc-2027-prep', 'kaggle-featured-competitions'],
    applications: [
      {
        application_id: 'app-demo-1',
        uid: DEMO_STUDENT_UID,
        job_id: 'google-swe-internships-india',
        role: 'Software Engineering & STEP Internships (Official Student Portal)',
        company: 'Google Careers — Students',
        status: 'Applied',
        notes: 'Demo workspace tracker entry: reviewing DSA & ML project portfolio notes.',
        updated_at: '2026-11-30T11:00:00Z',
      },
      {
        application_id: 'app-demo-2',
        uid: DEMO_STUDENT_UID,
        job_id: 'aicte-national-internship-portal',
        role: 'AICTE National Engineering & Analytics Internships',
        company: 'AICTE National Internship Portal (Government of India)',
        status: 'Saved',
        notes: 'Demo workspace tracker entry: preparing SQL + NumPy/Pandas portfolio summary.',
        updated_at: '2026-12-01T16:20:00Z',
      },
    ],
    resumes: [
      {
        resume_id: 'demo-resume-1',
        uid: DEMO_STUDENT_UID,
        filename: 'Ananya_Sharma_CSE_3rdYear_Sample.pdf',
        target_role: 'AI / Machine Learning Engineer',
        extracted_skills: ['Python', 'SQL', 'NumPy & Pandas', 'Git & GitHub'],
        missing_information: [
          'Quantified model evaluation metrics (e.g., RMSE, F1) in project #2',
          'Deployment / live demo link for at least one ML project',
        ],
        project_feedback: [
          'House Price Prediction project clearly states dataset preprocessing and cross-validation.',
          'Add architecture notes and runtime instructions to your GitHub README.',
        ],
        improvements: [
          'Include Machine Learning frameworks (scikit-learn / PyTorch) once you complete Week 5–8 milestones.',
          'Keep bullet points focused on problem, approach, and measurable outcome.',
        ],
        improved_summary:
          '3rd-year B.Tech Computer Science undergraduate with hands-on experience in Python, SQL, and tabular data pipelines (NumPy/Pandas), building end-to-end machine learning projects and preparing for AI/ML engineering internships.',
        readiness_checklist: [
          { label: 'Contact & GitHub links included', passed: true, detail: 'GitHub and LinkedIn URLs present.' },
          { label: 'Education & graduation year clear', passed: true, detail: 'B.Tech CSE (3rd Year) listed.' },
          { label: 'Target-role technical skills evidenced', passed: false, detail: 'Missing Machine Learning & Docker project evidence.' },
          { label: 'Live project deployment links', passed: false, detail: 'Add at least one live URL or reproducible notebook.' },
        ],
        generated_by: 'rule_engine',
        created_at: '2026-11-30T09:00:00Z',
      },
    ],
  };
}

export function createFreshDemoBundle(uid = DEMO_FRESH_UID, email = 'new.student@careeros.local', displayName = 'New Student (Onboarding)'): DemoUserBundle {
  const now = new Date().toISOString();
  return {
    profile: {
      uid,
      email,
      display_name: displayName,
      academic_background: 'B.Tech Undergraduate',
      degree: 'B.Tech',
      branch: '',
      year_of_study: '1st Year',
      favourite_subjects: [],
      interests: [],
      strengths: [],
      technical_skills: [],
      non_technical_skills: [],
      work_preference: '',
      career_preferences: [],
      target_career_id: null,
      aspirations: '',
      github_url: '',
      linkedin_url: '',
      is_demo: uid === DEMO_FRESH_UID || uid === DEMO_STUDENT_UID,
      updated_at: now,
    },
    assessment: null,
    roadmap: null,
    learningProgress: {
      uid,
      enrolled_course_ids: [],
      completed_course_ids: [],
      daily_goal_minutes: 30,
      weekly_plan_items: [],
      activity_log: [],
    },
    projectProgress: [],
    savedOpportunityIds: [],
    applications: [],
    resumes: [],
  };
}
