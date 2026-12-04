import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Database, ShieldCheck, UserCheck } from 'lucide-react';
import { buttonClasses, PageHeader, Panel } from '../../components/ui/Primitives';

export function HowItWorksPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <PageHeader
        eyebrow="Methodology"
        title="How CareerOS Guides Your Journey"
        description="Instead of throwing generic AI chat prompts at students, CareerOS combines structured occupational datasets with contextual AI guidance."
        actions={
          <Link to="/register" className={buttonClasses({ variant: 'secondary' })}>
            Start Assessment
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        }
      />

      <div className="grid md:grid-cols-3 gap-5 mb-8">
        <Panel>
          <UserCheck className="w-5 h-5 text-[#527C70] mb-3" />
          <h2 className="text-base font-semibold text-[#172C43]">1. Student-First Discovery</h2>
          <p className="mt-2 text-sm text-[#4A6075] leading-relaxed">
            You do not need to know your target role beforehand. Answer structured questions about
            your academic year, favourite subjects, strengths, work preferences, and current skills.
          </p>
        </Panel>
        <Panel>
          <Database className="w-5 h-5 text-[#527C70] mb-3" />
          <h2 className="text-base font-semibold text-[#172C43]">2. Dataset-Grounded Matching</h2>
          <p className="mt-2 text-sm text-[#4A6075] leading-relaxed">
            Career recommendations, courses, and projects come from curated records with explicit
            source URLs, verification badges, and timestamps—not invented URLs.
          </p>
        </Panel>
        <Panel>
          <ShieldCheck className="w-5 h-5 text-[#527C70] mb-3" />
          <h2 className="text-base font-semibold text-[#172C43]">3. Student Remains in Control</h2>
          <p className="mt-2 text-sm text-[#4A6075] leading-relaxed">
            The AI Career Agent asks for confirmation before changing your roadmap or weekly goals,
            and never submits job applications automatically.
          </p>
        </Panel>
      </div>

      <Panel>
        <h2 className="text-lg font-semibold text-[#172C43] mb-4">
          End-to-End Undergraduate Journey
        </h2>
        <div className="divide-y divide-[#E1E5E2] text-sm">
          {[
            ['Step 1 — Assessment', 'Identify top 3 matching career paths plus alternative pathways and skill gaps.'],
            ['Step 2 — Roadmap', 'Select a target career to generate short-term, long-term, and weekly milestones.'],
            ['Step 3 — Upskill & Build', 'Close missing skills with verified courses and ship portfolio projects with clean READMEs.'],
            ['Step 4 — Identity & Opportunities', 'Check resume readiness, align LinkedIn/GitHub, and track hackathons before deadlines close.'],
            ['Step 5 — Internships & Jobs', 'Compare role requirements against your profile and manage applications cleanly.'],
          ].map(([title, desc]) => (
            <div key={title} className="py-3.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6">
              <span className="font-semibold text-[#172C43] sm:w-52 shrink-0">{title}</span>
              <span className="text-[#4A6075]">{desc}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
