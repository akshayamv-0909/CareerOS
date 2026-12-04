import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { AgentProvider, useAgent } from '../context/AgentContext';
import { LoginPage } from '../pages/public/LoginPage';
import { DiscoverPage } from '../pages/app/DiscoverPage';
import { RoadmapPage } from '../pages/app/RoadmapPage';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { ContextualAgentDrawer } from '../components/agent/ContextualAgentDrawer';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function expectNoSeriousAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false }, // jsdom does not compute layout/CSS contrast
    },
  });
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(severe).toEqual([]);
}

function mockJsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 400,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const BASE_CAREER = {
  career_id: 'ai-ml-engineer',
  role_name: 'AI / Machine Learning Engineer',
  description: 'Builds ML models and inference pipelines.',
  industry: 'Artificial Intelligence',
  required_skills: ['Python', 'Machine Learning', 'SQL'],
  recommended_qualifications: ['B.Tech in CS/AI'],
  difficulty_level: 'Advanced',
  career_progression: ['ML Intern', 'ML Engineer'],
  alternative_paths: ['data-analyst'],
  matching_interests: ['Artificial Intelligence'],
  matching_strengths: ['Analytical Thinking'],
  matching_subjects: ['Mathematics'],
  indian_context_notes: 'Strong hiring in Bengaluru and Hyderabad.',
  source: 'O*NET',
  source_url: 'https://www.onetonline.org/',
  verification_status: 'verified',
  record_type: 'verified_live',
  created_at: '2026-12-01T00:00:00Z',
  last_updated: '2026-12-01T00:00:00Z',
};

describe('Authenticated & Workspace Flows', () => {
  it('renders LoginPage with Demo Mode entry and passes axe accessibility checks', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/status')) {
        return mockJsonResponse({
          firebaseConfigured: false,
          geminiConfigured: false,
          mode: 'demo',
          geminiModel: 'gemini-2.5-flash',
        });
      }
      if (url.includes('/api/auth/demo')) {
        return mockJsonResponse({
          user: {
            uid: 'demo-student-ananya',
            email: 'ananya.demo@careeros.edu.in',
            display_name: 'Ananya Sharma',
            role: 'student',
            isDemo: true,
            authProvider: 'demo',
          },
        });
      }
      return mockJsonResponse({});
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/app/overview" element={<h1>Overview Ready</h1>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: /Sign In to CareerOS/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();

    await expectNoSeriousAxeViolations(container);

    await user.click(screen.getByRole('button', { name: /Demo Student \(Ananya, 3rd Yr\)/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Overview Ready/i })).toBeInTheDocument();
    });
  });

  it('navigates DiscoverPage multi-step assessment and passes axe checks', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/status')) {
        return mockJsonResponse({
          firebaseConfigured: false,
          geminiConfigured: false,
          mode: 'demo',
          geminiModel: 'gemini-2.5-flash',
        });
      }
      if (url.includes('/api/discover/assessment')) {
        return mockJsonResponse({
          profile: {
            uid: 'demo-fresh',
            display_name: 'Fresh Student',
            email: 'fresh@careeros.edu.in',
            academic_background: 'B.Tech Undergraduate',
            year_of_study: '2nd Year',
            favourite_subjects: ['Mathematics'],
            interests: ['Artificial Intelligence'],
            strengths: ['Analytical Thinking'],
            technical_skills: ['Python'],
            non_technical_skills: [],
            work_preference: '',
            aspirations: '',
            target_career_id: null,
            is_demo: true,
          },
          assessment: null,
          careers: [BASE_CAREER],
        });
      }
      return mockJsonResponse({});
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <AgentProvider>
            <DiscoverPage />
          </AgentProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Guided Career Discovery Assessment/i })
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('heading', { level: 2, name: /1\. Academic Background/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Next Step/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: /^2\./i })).toBeInTheDocument();
    });

    await expectNoSeriousAxeViolations(container);
  });

  it('toggles RoadmapPage milestone checkbox with aria-checked and passes axe checks', async () => {
    let completedState = false;
    const buildRoadmap = () => ({
      roadmap_id: 'rm-1',
      uid: 'demo-student-ananya',
      career_id: 'ai-ml-engineer',
      short_term_goals: ['Master Python and NumPy'],
      long_term_goals: ['Ship an end-to-end ML system'],
      milestones: [
        {
          id: 'ms-1',
          week: 'Week 1',
          title: 'Complete Python Foundations',
          description: 'Review functions, OOP, and vectorized NumPy operations.',
          skills: ['Python', 'NumPy'],
          recommended_course_ids: [],
          suggested_project_ids: [],
          completed: completedState,
        },
      ],
      updated_at: '2026-12-01T00:00:00Z',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/status')) {
        return mockJsonResponse({
          firebaseConfigured: false,
          geminiConfigured: false,
          mode: 'demo',
          geminiModel: 'gemini-2.5-flash',
        });
      }
      if (url.includes('/api/roadmap')) {
        if (init?.method === 'PATCH') {
          completedState = true;
          return mockJsonResponse({ roadmap: buildRoadmap() });
        }
        return mockJsonResponse({
          roadmap: buildRoadmap(),
          targetCareer: BASE_CAREER,
          careers: [BASE_CAREER],
          courses: [],
          projects: [],
        });
      }
      return mockJsonResponse({});
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <AgentProvider>
            <RoadmapPage />
          </AgentProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const toggle = await screen.findByRole('checkbox', { name: /Complete Python Foundations/i });
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    await user.click(toggle);
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: /Complete Python Foundations/i })).toHaveAttribute(
        'aria-checked',
        'true'
      );
    });

    await expectNoSeriousAxeViolations(container);
  });

  it('supports keyboard Escape closing for WorkspaceLayout mobile drawer and ContextualAgentDrawer', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockJsonResponse({
        firebaseConfigured: false,
        geminiConfigured: false,
        mode: 'demo',
        geminiModel: 'gemini-2.5-flash',
      })
    );

    function Harness() {
      const { openDrawer } = useAgent();
      return (
        <>
          <WorkspaceLayout
            status={{
              firebaseConfigured: false,
              geminiConfigured: false,
              mode: 'demo',
              geminiModel: 'gemini-2.5-flash',
            }}
            userLabel="Ananya Sharma"
            isDemo={true}
            onOpenDrawer={() => openDrawer(null)}
          />
          <ContextualAgentDrawer />
        </>
      );
    }

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <AuthProvider>
          <AgentProvider>
            <Routes>
              <Route path="/app/*" element={<Harness />} />
            </Routes>
          </AgentProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    // Open mobile navigation drawer and dismiss with Escape
    const openMenuBtn = screen.getByRole('button', { name: /Open menu/i });
    await user.click(openMenuBtn);
    expect(screen.getByRole('dialog', { name: /Mobile workspace navigation/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Mobile workspace navigation/i })).not.toBeInTheDocument();
    });

    // Open AI Career Companion drawer and dismiss with Escape
    await user.click(screen.getByRole('button', { name: /Ask Career Agent/i }));
    expect(screen.getByRole('dialog', { name: /AI Career Companion/i })).toBeInTheDocument();
    await expectNoSeriousAxeViolations(container);

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /AI Career Companion/i })).not.toBeInTheDocument();
    });
  });

  it('displays deadline alerts popover in WorkspaceLayout, marks alerts read, and passes axe checks', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/workspace/alerts/read')) {
        return mockJsonResponse({ read_alert_ids: ['a-1'] });
      }
      if (url.includes('/api/workspace/alerts')) {
        return mockJsonResponse({
          alerts: [
            {
              id: 'a-1',
              kind: 'due_today',
              severity: 'warning',
              title: 'Task Due Today',
              message: 'Your React fundamentals milestone is due today.',
              module: 'roadmap',
              route: '/app/roadmap',
              read: false,
              created_at: '2026-12-04T00:00:00Z',
            },
          ],
          unreadCount: 1,
        });
      }
      return mockJsonResponse({
        firebaseConfigured: false,
        geminiConfigured: false,
        mode: 'demo',
        geminiModel: 'gemini-2.5-flash',
      });
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <AuthProvider>
          <AgentProvider>
            <Routes>
              <Route
                path="/app/*"
                element={
                  <WorkspaceLayout
                    status={{
                      firebaseConfigured: false,
                      geminiConfigured: false,
                      mode: 'demo',
                      geminiModel: 'gemini-2.5-flash',
                    }}
                    userLabel="Ananya Sharma"
                    isDemo={true}
                  />
                }
              />
            </Routes>
          </AgentProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const alertsBtn = await screen.findByRole('button', { name: /Deadlines and Alerts/i });
    await waitFor(() => {
      expect(alertsBtn).toHaveTextContent('1');
    });
    await user.click(alertsBtn);
    expect(screen.getByRole('region', { name: /Deadlines and Alerts/i })).toBeInTheDocument();
    expect(screen.getByText(/Your React fundamentals milestone is due today/i)).toBeInTheDocument();

    await expectNoSeriousAxeViolations(container);

    await user.click(screen.getByRole('button', { name: /Mark all read/i }));
    await waitFor(() => {
      expect(screen.getByText(/0 unread/i)).toBeInTheDocument();
    });
  });
});
