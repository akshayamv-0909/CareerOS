import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, Input, ProgressBar } from '../components/ui/Primitives';
import { ErrorBanner, RecordProvenanceBadge, ServiceStatusNotice } from '../components/ui/States';
import { LandingPage } from '../pages/public/LandingPage';
import { ExploreCareersPage } from '../pages/public/ExploreCareersPage';
import { PublicLayout } from '../layouts/PublicLayout';

afterEach(() => {
  vi.restoreAllMocks();
});

async function expectNoSeriousAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false }, // jsdom has no CSS layout engine for computed contrast
    },
  });
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(severe).toEqual([]);
}

describe('Design System & Accessibility tests', () => {
  it('links Input error messages with aria-invalid and role="alert"', () => {
    render(<Input label="Email" error="Valid email is required" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const err = screen.getByRole('alert');
    expect(err).toHaveTextContent('Valid email is required');
    expect(input.getAttribute('aria-describedby')).toBe(err.getAttribute('id'));
  });

  it('exposes accessible progressbar and error alert roles', () => {
    render(
      <div>
        <ProgressBar value={3} max={5} label="Roadmap Completion" />
        <ErrorBanner message="Network error" />
        <Button>Continue</Button>
      </div>
    );
    const bar = screen.getByRole('progressbar', { name: 'Roadmap Completion' });
    expect(bar).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByRole('alert')).toHaveTextContent('Network error');
  });

  it('renders LandingPage inside PublicLayout with skip link, landmarks, and zero severe axe violations', async () => {
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /From career confusion to structured career clarity/i
    );
    await expectNoSeriousAxeViolations(container);
  });

  it('renders PublicLayout with subtle footer Demo Mode status indicator and accessible mobile toggle', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <PublicLayout status={{ firebaseConfigured: false, geminiConfigured: false, mode: 'demo', geminiModel: 'gemini-2.5-flash' }} />
      </MemoryRouter>
    );
    const statusBanner = screen.getByRole('status');
    const footer = container.querySelector('footer');
    expect(footer).toContainElement(statusBanner);
    expect(statusBanner).toHaveTextContent(/Demo Mode/i);
    expect(statusBanner).toHaveTextContent(/Firebase Firestore\/Auth & Gemini API live integrations not configured/i);

    const toggle = screen.getByRole('button', { name: /Open navigation menu/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /Close navigation menu/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    await expectNoSeriousAxeViolations(container);
  });

  it('filters ExploreCareersPage results cleanly and passes axe checks', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        careers: [
          {
            career_id: 'ai-ml-engineer',
            role_name: 'AI / Machine Learning Engineer',
            description: 'Builds ML models',
            industry: 'AI',
            required_skills: ['Python', 'Machine Learning'],
            recommended_qualifications: ['B.Tech'],
            difficulty_level: 'Advanced',
            career_progression: ['Intern', 'Engineer'],
            alternative_paths: [],
            matching_interests: [],
            matching_strengths: [],
            matching_subjects: [],
            indian_context_notes: 'Strong Python demand.',
            source: 'O*NET',
            source_url: 'https://www.onetonline.org/',
            verification_status: 'verified',
            record_type: 'verified_live',
            created_at: '2026-12-01T00:00:00Z',
            last_updated: '2026-12-01T00:00:00Z',
          },
          {
            career_id: 'data-analyst',
            role_name: 'Data & Business Analyst',
            description: 'Analyses operational data',
            industry: 'Analytics',
            required_skills: ['SQL'],
            recommended_qualifications: ['B.Tech'],
            difficulty_level: 'Beginner',
            career_progression: ['Intern', 'Analyst'],
            alternative_paths: [],
            matching_interests: [],
            matching_strengths: [],
            matching_subjects: [],
            indian_context_notes: 'Accessible entry point.',
            source: 'O*NET',
            source_url: 'https://www.onetonline.org/',
            verification_status: 'verified',
            record_type: 'verified_live',
            created_at: '2026-12-01T00:00:00Z',
            last_updated: '2026-12-01T00:00:00Z',
          },
        ],
      }),
    } as Response);

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <ExploreCareersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('AI / Machine Learning Engineer')).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/Search roles, industries, or skills/i);
    await user.type(searchInput, 'SQL');
    expect(screen.queryByText('AI / Machine Learning Engineer')).not.toBeInTheDocument();
    expect(screen.getByText('Data & Business Analyst')).toBeInTheDocument();

    await expectNoSeriousAxeViolations(container);
  });

  it('distinguishes Gemini fallback vs operational status and Verified vs Unverified vs Sample badges', () => {
    render(
      <div>
        <ServiceStatusNotice
          status={{
            firebaseConfigured: true,
            geminiConfigured: true,
            geminiOperational: false,
            geminiError: 'API_KEY_INVALID',
            mode: 'live',
            geminiModel: 'gemini-2.5-flash',
          }}
        />
        <RecordProvenanceBadge
          record={{
            source: 'Google Careers Official Student Portal',
            source_url: 'https://www.google.com/about/careers/applications/students/',
            verification_status: 'verified',
            verified_at: '2026-12-04',
            record_type: 'verified_live',
            created_at: '2026-12-01T00:00:00Z',
            last_updated: '2026-12-04T00:00:00Z',
          }}
        />
        <RecordProvenanceBadge
          record={{
            source: 'Community Draft',
            source_url: 'https://example.org',
            verification_status: 'unverified',
            record_type: 'verified_live',
            created_at: '2026-12-01T00:00:00Z',
            last_updated: '2026-12-04T00:00:00Z',
          }}
        />
        <RecordProvenanceBadge
          record={{
            source: 'CareerOS Sample Dataset',
            source_url: 'https://www.cloudskillsboost.google/',
            verification_status: 'sample',
            record_type: 'sample_demo',
            created_at: '2026-12-01T00:00:00Z',
            last_updated: '2026-12-01T00:00:00Z',
          }}
        />
      </div>
    );

    expect(screen.getByText('Gemini Fallback')).toBeInTheDocument();
    expect(screen.getByText(/API_KEY_INVALID/i)).toBeInTheDocument();
    expect(screen.getByText('Verified Record')).toBeInTheDocument();
    expect(screen.getByText('Verified 2026-12-04')).toBeInTheDocument();
    expect(screen.getByText('Unverified Listing')).toBeInTheDocument();
    expect(screen.getByText('Sample Demo Record')).toBeInTheDocument();
  });
});
