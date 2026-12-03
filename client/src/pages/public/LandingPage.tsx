import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Compass,
  FolderGit2,
  Map,
  UserCheck,
} from 'lucide-react';
import { Badge, buttonClasses, Panel } from '../../components/ui/Primitives';

const EIGHT_BLOCKS = [
  {
    num: '01',
    title: 'Discover Careers',
    desc: 'Structured assessment for students who are still exploring—matching interests, strengths, subjects, and skills.',
    icon: Compass,
  },
  {
    num: '02',
    title: 'Personal Roadmap',
    desc: 'Actionable short-term and long-term milestones connected to concrete skills and projects.',
    icon: Map,
  },
  {
    num: '03',
    title: 'Learn and Upskill',
    desc: 'Skill-gap analysis paired with verified courses from Google, NPTEL, Kaggle, MIT, and freeCodeCamp.',
    icon: BookOpen,
  },
  {
    num: '04',
    title: 'Build and Showcase',
    desc: 'Guided project blueprints, folder structures, and README checklists aligned to your target role.',
    icon: FolderGit2,
  },
  {
    num: '05',
    title: 'Opportunities Hub',
    desc: 'Hackathons, fellowships, coding competitions, and deadlines with clear source attribution and expiry tracking.',
    icon: CalendarDays,
  },
  {
    num: '06',
    title: 'Professional Identity',
    desc: 'Server-side PDF resume analysis, LinkedIn section review, and GitHub portfolio feedback.',
    icon: UserCheck,
  },
  {
    num: '07',
    title: 'Internships and Jobs',
    desc: 'Role matching showing exact matched and missing skills, plus manual application tracking.',
    icon: Briefcase,
  },
  {
    num: '08',
    title: 'AI Career Agent',
    desc: 'A contextual Gemini-powered companion that reads your active module and profile to guide next steps.',
    icon: Bot,
  },
];

export function LandingPage() {
  return (
    <div>
      {/* Hero */}
      <section className="bg-white border-b border-[#E1E5E2]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <Badge tone="sage">For Undergraduate Engineering Students</Badge>
            <h1 className="text-3xl sm:text-4xl font-semibold text-[#172C43] leading-tight">
              From career confusion to structured career clarity.
            </h1>
            <p className="text-base text-[#4A6075] leading-relaxed max-w-2xl">
              CareerOS is a unified career operating system. Start with a guided discovery
              assessment—even if you have no target role yet—and turn your interests and current
              skills into a concrete roadmap, learning plan, project portfolio, and job readiness
              workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/register" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
                Start Guided Assessment
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/login" className={buttonClasses({ variant: 'outline', size: 'lg' })}>
                Open Demo Student Workspace
              </Link>
              <Link
                to="/explore"
                className={buttonClasses({
                  variant: 'outline',
                  size: 'lg',
                  className: 'bg-[#F5F6F4] hover:bg-[#E8F0EB]',
                })}
              >
                Explore Career Directory
              </Link>
            </div>
            <p className="text-xs text-[#4A6075] pt-1">
              Guidance notice: Recommendations combine structured occupational datasets with AI
              explanations as advisory guidance, not scientifically validated psychometric guarantees.
            </p>
          </div>

          <div className="lg:col-span-5">
            <Panel className="bg-[#F5F6F4]" padding="md">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#527C70] mb-3">
                Structured Discovery Flow
              </p>
              <ol className="space-y-3">
                {[
                  {
                    step: '1. Complete Guided Assessment',
                    detail: 'Share subjects, interests, strengths, and skills—no prior career decision required.',
                  },
                  {
                    step: '2. Compare Top & Alternative Paths',
                    detail: 'See transparent skill compatibility and gaps grounded in occupational datasets.',
                  },
                  {
                    step: '3. Execute Your Weekly Roadmap',
                    detail: 'Track milestones across verified courses, GitHub projects, and deadlines.',
                  },
                  {
                    step: '4. Ask Your Contextual AI Agent',
                    detail: 'Get next-step guidance tailored to your active page and saved profile.',
                  },
                ].map((item) => (
                  <li
                    key={item.step}
                    className="flex items-start gap-3 p-3 bg-white border border-[#E1E5E2] rounded-md"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#527C70] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-[#172C43]">{item.step}</p>
                      <p className="text-xs text-[#4A6075] mt-0.5 leading-relaxed">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </div>
      </section>

      {/* 8 Modules */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#527C70] mb-1">
            Connected Ecosystem
          </p>
          <h2 className="text-2xl font-semibold text-[#172C43]">
            Eight building blocks connected through one student profile
          </h2>
          <p className="mt-2 text-sm text-[#4A6075] leading-relaxed">
            Every module reads from and updates the same profile, so your roadmap, courses,
            projects, resume feedback, and job matches stay aligned as you grow.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {EIGHT_BLOCKS.map((block) => {
            const Icon = block.icon;
            return (
              <Panel key={block.num} padding="md" className="flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-8 h-8 rounded-md bg-[#E8F0EB] text-[#2D5247] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-xs text-[#7A8C9E]">{block.num}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#172C43]">{block.title}</h3>
                  <p className="mt-1.5 text-xs text-[#4A6075] leading-relaxed">{block.desc}</p>
                </div>
              </Panel>
            );
          })}
        </div>
      </section>
    </div>
  );
}
