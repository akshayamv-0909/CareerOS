import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { AgentProvider } from '../context/AgentContext';
import { HowItWorksPage } from '../pages/public/HowItWorksPage';
import { RegisterPage } from '../pages/public/RegisterPage';
import { OverviewPage } from '../pages/app/OverviewPage';
import { LearnPage } from '../pages/app/LearnPage';
import { BuildPage } from '../pages/app/BuildPage';
import { OpportunitiesPage } from '../pages/app/OpportunitiesPage';
import { IdentityPage } from '../pages/app/IdentityPage';
import { JobsPage } from '../pages/app/JobsPage';
import { ApplicationsPage } from '../pages/app/ApplicationsPage';
import { CompanionPage } from '../pages/app/CompanionPage';
import { ProfilePage } from '../pages/app/ProfilePage';
import { AdminDatasetsPage } from '../pages/admin/AdminDatasetsPage';
import { CareerDetailPage } from '../pages/app/CareerDetailPage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function expectAccessible(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false }, // jsdom lacks layout/CSS contrast computation
    },
  });
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(severe).toEqual([]);
}

function mockJson(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const SAMPLE_CAREER = {
  career_id: 'ai-ml-engineer',
  role_name: 'AI / Machine Learning Engineer',
  description: 'Builds ML systems.',
  industry: 'Artificial Intelligence',
  required_skills: ['Python', 'SQL', 'Machine Learning'],
  recommended_qualifications: ['B.Tech CS'],
  difficulty_level: 'Advanced',
  career_progression: ['ML Intern', 'ML Engineer'],
  alternative_paths: [],
  matching_interests: ['Artificial Intelligence'],
  matching_strengths: ['Analytical Thinking'],
  matching_subjects: ['Mathematics'],
  indian_context_notes: 'Strong Bengaluru demand.',
  source: 'O*NET',
  source_url: 'https://www.onetonline.org/',
  verification_status: 'verified',
  record_type: 'verified_live',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
};

const SAMPLE_PROFILE = {
  uid: 'demo-student-ananya',
  display_name: 'Ananya Sharma',
  email: 'ananya@college.edu.in',
  academic_background: 'B.Tech Undergraduate',
  year_of_study: '3rd Year',
  degree: 'B.Tech',
  branch: 'CSE',
  favourite_subjects: ['Mathematics'],
  interests: ['Artificial Intelligence'],
  strengths: ['Analytical Thinking'],
  technical_skills: ['Python', 'SQL'],
  non_technical_skills: ['Technical Writing'],
  work_preference: 'Research',
  aspirations: 'Build ML systems',
  target_career_id: 'ai-ml-engineer',
  github_url: 'https://github.com/ananya-demo',
  linkedin_url: '',
  is_demo: true,
  updated_at: '2026-12-01T00:00:00Z',
};

const SAMPLE_COURSE = {
  course_id: 'course-ml-1',
  course_name: 'Supervised Machine Learning',
  provider: 'DeepLearning.AI',
  url: 'https://www.coursera.org/',
  difficulty: 'Beginner',
  duration: '4 weeks',
  related_skills: ['Machine Learning', 'Python'],
  is_free_or_audit: true,
  source: 'Coursera',
  source_url: 'https://www.coursera.org/',
  verification_status: 'verified',
  record_type: 'verified_live',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
  covers_missing_skills: ['Machine Learning'],
  relevance_score: 1,
};

const SAMPLE_PROJECT = {
  project_id: 'proj-ml-1',
  title: 'Student Career Classifier',
  description: 'Tabular ML pipeline.',
  skills_practiced: ['Python', 'Machine Learning'],
  technologies: ['Python', 'scikit-learn'],
  difficulty: 'Intermediate',
  related_careers: ['ai-ml-engineer'],
  project_steps: ['Load dataset', 'Train classifier'],
  expected_outcome: 'API + Notebook',
  folder_structure: 'src/\nREADME.md',
  source: 'CareerOS Curated',
  source_url: 'https://github.com/',
  verification_status: 'verified',
  record_type: 'verified_live',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
  matched_skills: ['Python'],
  missing_skills: ['Machine Learning'],
  career_match: true,
  progress: null,
};

const SAMPLE_OPP = {
  opportunity_id: 'opp-1',
  name: 'Smart India Hackathon',
  type: 'hackathon',
  domain: 'AI',
  organisation: 'MoE Innovation Cell',
  description: 'National hackathon.',
  required_skills: ['Python'],
  eligibility: 'Undergraduate students',
  location: 'India',
  mode: 'hybrid',
  deadline: '2028-09-01',
  official_url: 'https://sih.gov.in/',
  status: 'open',
  source: 'SIH',
  source_url: 'https://sih.gov.in/',
  verification_status: 'verified',
  record_type: 'verified_live',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
};

const SAMPLE_JOB = {
  job_id: 'job-1',
  role: 'ML Intern',
  company: 'Sample Labs',
  type: 'internship',
  location: 'Bengaluru',
  required_skills: ['Python', 'Machine Learning'],
  eligibility: 'Final / 3rd year B.Tech',
  apply_url: 'https://example.com/apply',
  stipend_or_salary: 'INR 30,000/mo',
  source: 'Sample Dataset',
  source_url: 'https://example.com',
  verification_status: 'sample',
  record_type: 'sample_demo',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
  matching_skills: ['Python'],
  missing_skills: ['Machine Learning'],
  match_pct: 50,
};

function installApiMocks() {
  const lp = {
    uid: 'demo-student-ananya',
    enrolled_course_ids: ['course-ml-1'],
    completed_course_ids: [],
    daily_goal_minutes: 45,
    weekly_plan_items: [{ id: 'w1', title: 'Finish week 1 ML module', skill: 'Machine Learning', done: false }],
    activity_log: [{ id: 'a1', action: 'Saved goal', timestamp: '2026-12-01T00:00:00Z' }],
  };
  const appRec = {
    application_id: 'app-1',
    uid: 'demo-student-ananya',
    job_id: 'job-1',
    role: 'ML Intern',
    company: 'Sample Labs',
    status: 'Applied',
    notes: 'Submitted portfolio',
    updated_at: '2026-12-01T00:00:00Z',
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    if (url.includes('/api/status')) {
      return mockJson({
        firebaseConfigured: false,
        geminiConfigured: false,
        mode: 'demo',
        geminiModel: 'gemini-2.5-flash',
      });
    }
    if (url.includes('/api/workspace/overview')) {
      return mockJson({
        profile: SAMPLE_PROFILE,
        targetCareer: SAMPLE_CAREER,
        assessment: null,
        roadmap: null,
        learningProgress: lp,
        projectProgress: [],
        skillsCompleted: ['Python', 'SQL'],
        skillsRemaining: ['Machine Learning'],
        savedOpportunities: [SAMPLE_OPP],
        applications: [appRec],
        resumesCount: 1,
        recommendedNextAction: { title: 'Continue ML', description: 'Study ML', route: '/app/learn' },
      });
    }
    if (url.includes('/api/workspace/profile')) return mockJson({ profile: SAMPLE_PROFILE });
    if (url.includes('/api/learn')) {
      return mockJson({
        targetCareer: SAMPLE_CAREER,
        matchingSkills: ['Python', 'SQL'],
        missingSkills: ['Machine Learning'],
        courses: [SAMPLE_COURSE],
        learningProgress: lp,
      });
    }
    if (url.includes('/api/build')) return mockJson({ projects: [SAMPLE_PROJECT] });
    if (url.includes('/api/opportunities')) {
      return mockJson({ opportunities: [SAMPLE_OPP], savedOpportunityIds: ['opp-1'] });
    }
    if (url.includes('/api/identity')) {
      return mockJson({ profile: SAMPLE_PROFILE, resumes: [], careers: [SAMPLE_CAREER] });
    }
    if (url.includes('/api/jobs')) return mockJson({ jobs: [SAMPLE_JOB], applications: [appRec] });
    if (url.includes('/api/discover/careers/')) {
      return mockJson({
        career: SAMPLE_CAREER,
        matching_skills: ['Python', 'SQL'],
        missing_skills: ['Machine Learning'],
        relatedCourses: [SAMPLE_COURSE],
        relatedProjects: [SAMPLE_PROJECT],
        alternativeCareers: [],
        isTarget: true,
      });
    }
    if (url.includes('/api/admin/datasets')) {
      return mockJson({
        catalog: {
          careers: [SAMPLE_CAREER],
          courses: [SAMPLE_COURSE],
          opportunities: [SAMPLE_OPP],
          projects: [SAMPLE_PROJECT],
          jobs: [SAMPLE_JOB],
        },
        importLogs: [],
      });
    }
    if (url.includes('/api/agent/history')) return mockJson({ messages: [] });
    return mockJson({});
  });
}

function renderWithProviders(ui: React.ReactElement, initialEntry = '/app/overview') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AgentProvider>{ui}</AgentProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Comprehensive WCAG Accessibility Audit (axe-core across remaining pages)', () => {
  it('HowItWorksPage and RegisterPage have zero critical/serious axe violations', async () => {
    installApiMocks();
    const r1 = renderWithProviders(<HowItWorksPage />, '/how-it-works');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await expectAccessible(r1.container);

    const r2 = renderWithProviders(<RegisterPage />, '/register');
    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument();
    await expectAccessible(r2.container);
  });

  it('OverviewPage, LearnPage, and BuildPage pass axe accessibility checks', async () => {
    installApiMocks();
    const o = renderWithProviders(<OverviewPage />);
    await waitFor(() => expect(screen.getByText(/Welcome, Ananya Sharma/i)).toBeInTheDocument());
    await expectAccessible(o.container);

    const l = renderWithProviders(<LearnPage />, '/app/learn');
    await waitFor(() => expect(screen.getByText('Supervised Machine Learning')).toBeInTheDocument());
    await expectAccessible(l.container);

    const b = renderWithProviders(<BuildPage />, '/app/build');
    await waitFor(() => expect(screen.getByText('Student Career Classifier')).toBeInTheDocument());
    await expectAccessible(b.container);
  });

  it('OpportunitiesPage, IdentityPage, JobsPage, and ApplicationsPage pass axe accessibility checks', async () => {
    installApiMocks();
    const opp = renderWithProviders(<OpportunitiesPage />, '/app/opportunities');
    await waitFor(() => expect(screen.getByText('Smart India Hackathon')).toBeInTheDocument());
    await expectAccessible(opp.container);

    const idp = renderWithProviders(<IdentityPage />, '/app/identity');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    await expectAccessible(idp.container);

    const jobs = renderWithProviders(<JobsPage />, '/app/jobs');
    await waitFor(() => expect(screen.getByText('ML Intern')).toBeInTheDocument());
    await expectAccessible(jobs.container);

    const apps = renderWithProviders(<ApplicationsPage />, '/app/applications');
    await waitFor(() => expect(screen.getByText('ML Intern')).toBeInTheDocument());
    await expectAccessible(apps.container);
  });

  it('CompanionPage, ProfilePage, CareerDetailPage, and AdminDatasetsPage pass axe checks', async () => {
    installApiMocks();
    const comp = renderWithProviders(<CompanionPage />, '/app/companion');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await expectAccessible(comp.container);

    const prof = renderWithProviders(<ProfilePage />, '/app/profile');
    await waitFor(() => expect(screen.getByLabelText(/Full Name/i)).toBeInTheDocument());
    await expectAccessible(prof.container);

    const detail = render(
      <MemoryRouter initialEntries={['/app/discover/ai-ml-engineer']}>
        <AuthProvider>
          <AgentProvider>
            <Routes>
              <Route path="/app/discover/:careerId" element={<CareerDetailPage />} />
            </Routes>
          </AgentProvider>
        </AuthProvider>
      </MemoryRouter>
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: /AI \/ Machine Learning Engineer/i })).toBeInTheDocument()
    );
    await expectAccessible(detail.container);

    const admin = renderWithProviders(<AdminDatasetsPage />, '/admin');
    await waitFor(() => expect(screen.getByText('Smart India Hackathon')).toBeInTheDocument());
    await expectAccessible(admin.container);
  });
});
