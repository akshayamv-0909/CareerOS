import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Briefcase, CheckCircle2, ClipboardCheck, ExternalLink, Info } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgent, useAgentModule } from '../../context/AgentContext';
import {
  Badge,
  Button,
  buttonClasses,
  Input,
  PageHeader,
  Panel,
  ProgressBar,
  Select,
} from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type { ApplicationRecord, JobRecord } from '@shared/types';

interface MatchedJob extends JobRecord {
  matching_skills: string[];
  missing_skills: string[];
  match_pct: number;
  target_career_match?: boolean;
  eligibility_status?: string;
  why_it_matches?: string;
  missing_requirements?: string[];
  preparation_needed?: string;
}

export function JobsPage() {
  const { openDrawer } = useAgent();
  const [jobs, setJobs] = useState<MatchedJob[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [selectedJob, setSelectedJob] = useState<MatchedJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [q, setQ] = useState('');

  useAgentModule(
    'jobs',
    selectedJob
      ? {
          kind: 'job',
          id: selectedJob.job_id,
          title: selectedJob.role,
          summary: `${selectedJob.company} — ${selectedJob.match_pct}% match`,
        }
      : null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (q.trim()) params.set('q', q.trim());
      const res = await apiFetch<{ jobs: MatchedJob[]; applications: ApplicationRecord[] }>(
        `/api/jobs?${params.toString()}`
      );
      setJobs(res.jobs);
      setApplications(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load internships and jobs');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTrackJob = async (job: MatchedJob, status: ApplicationRecord['status']) => {
    const res = await apiFetch<{ applications: ApplicationRecord[] }>('/api/jobs/applications', {
      method: 'POST',
      body: JSON.stringify({
        job_id: job.job_id,
        role: job.role,
        company: job.company,
        status,
        notes: `Skill match ${job.match_pct}% (${job.missing_skills.length} missing skills)`,
      }),
    });
    setApplications(res.applications);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="3. Career Launch · Internships & Jobs"
        title="Role Matching & Eligibility"
        description="Compare internship and entry-level listings directly against your current skills. You stay in control—CareerOS never submits applications automatically."
        actions={
          <Link to="/app/applications" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            Application Tracker ({applications.length})
          </Link>
        }
      />

      <div className="flex items-start gap-2.5 p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs text-[#263F58]">
        <Info className="w-4 h-4 text-[#527C70] mt-0.5 shrink-0" />
        <span>
          <strong>Sample & Verified Disclosure:</strong> Job cards explicitly display their source
          and record type (<code className="font-mono">Sample Demo Record</code> vs.{' '}
          <code className="font-mono">Verified Record</code>). Use the external application link to
          apply manually when ready.
        </span>
      </div>

      <Panel padding="sm">
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <Input
              label="Search role, company, or skill"
              placeholder="ML, Full-Stack, SQL, Hyderabad..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select
            label="Role Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">Internships & Full-Time</option>
            <option value="internship">Internships Only</option>
            <option value="full_time">Full-Time Only</option>
          </Select>
        </div>
      </Panel>

      {loading && <LoadingSkeleton rows={4} />}
      {error && <ErrorBanner message={error} onRetry={load} />}

      {!loading && !error && (
        <div className="space-y-4">
          {jobs.map((job) => {
            const tracked = applications.find((a) => a.job_id === job.job_id);
            return (
              <Panel
                key={job.job_id}
                onClick={() => setSelectedJob(job)}
                className={`space-y-3.5 ${selectedJob?.job_id === job.job_id ? 'border-[#527C70]' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <Badge tone="navy">
                        <Briefcase className="w-3 h-3" />
                        {job.type === 'internship' ? 'Internship' : 'Full-Time'}
                      </Badge>
                      <Badge tone="neutral">{job.mode}</Badge>
                      <span className="text-xs text-[#4A6075]">{job.location}</span>
                      {job.target_career_match && <Badge tone="sage">Target Career Fit</Badge>}
                      {job.eligibility_status && (
                        <Badge tone={job.eligibility_status === 'Eligible' ? 'sage' : 'amber'}>
                          {job.eligibility_status}
                        </Badge>
                      )}
                      {tracked && <Badge tone="sage">Tracked: {tracked.status}</Badge>}
                    </div>
                    <h2 className="text-base font-semibold text-[#172C43]">{job.role}</h2>
                    <p className="text-xs font-medium text-[#527C70]">{job.company}</p>
                  </div>

                  <div className="w-44">
                    <ProgressBar value={job.match_pct} label="Your Skill Match" />
                  </div>
                </div>

                {job.why_it_matches && (
                  <p className="text-[11px] text-[#23473D] bg-[#E8F0EB] px-2.5 py-1 rounded">
                    Why it matches: {job.why_it_matches}
                  </p>
                )}

                <p className="text-xs text-[#263F58] leading-relaxed">{job.company_overview}</p>

                <div className="text-xs text-[#4A6075]">
                  <strong className="text-[#172C43]">Eligibility:</strong> {job.eligibility} ·{' '}
                  <strong className="text-[#172C43]">Experience:</strong> {job.experience}
                </div>

                {job.missing_requirements && job.missing_requirements.length > 0 && (
                  <div className="text-[11px] text-[#6E4000] bg-[#FEF7E6] border border-[#E8C987] rounded p-2 space-y-0.5">
                    <p className="font-semibold">Preparation & Requirements Check:</p>
                    <p>{job.missing_requirements.join(' · ')}</p>
                    {job.preparation_needed && <p className="text-[#263F58]">Next step: {job.preparation_needed}</p>}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="font-medium text-[#2D5247] mb-1">
                      Matching Skills ({job.matching_skills.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {job.matching_skills.length > 0 ? (
                        job.matching_skills.map((s) => (
                          <Badge key={s} tone="sage">
                            <CheckCircle2 className="w-3 h-3" />
                            {s}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-[#7A8C9E]">None matched yet</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="font-medium text-[#4A6075] mb-1">
                      Missing Skills ({job.missing_skills.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {job.missing_skills.map((s) => (
                        <Badge key={s} tone="neutral">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E1E5E2] flex flex-wrap items-center justify-between gap-3">
                  <RecordProvenanceBadge record={job} />

                  <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedJob(job);
                        openDrawer({
                          kind: 'job',
                          id: job.job_id,
                          title: job.role,
                          summary: `${job.company} (${job.match_pct}% skill match; missing: ${job.missing_skills.join(', ') || 'none'})`,
                          data: {
                            company: job.company,
                            type: job.type,
                            eligibility: job.eligibility,
                            required_skills: job.required_skills,
                            missing_skills: job.missing_skills,
                            application_url: job.record_type === 'sample_demo' ? undefined : job.application_url,
                            record_type: job.record_type,
                          },
                        });
                      }}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Analyse with Agent
                    </Button>

                    {job.record_type !== 'sample_demo' ? (
                      <>
                        <Button
                          size="sm"
                          variant={tracked ? 'secondary' : 'outline'}
                          onClick={() => handleTrackJob(job, tracked?.status || 'Interested')}
                        >
                          {tracked ? `Saved (${tracked.status})` : 'Track Application'}
                        </Button>

                        <a href={job.application_url} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="primary">
                            Apply Externally
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                        </a>
                      </>
                    ) : (
                      <Badge tone="amber">Sample Fixture — External Apply Disabled</Badge>
                    )}
                  </div>
                </div>
              </Panel>
            );
          })}

          {jobs.length === 0 && (
            <EmptyState
              icon={<Briefcase className="w-5 h-5" />}
              title="No verified internships or jobs found"
              description="Try clearing your search or role type filter to view verified early-career opportunities."
              actionLabel="Reset Filters"
              onAction={() => {
                setQ('');
                setTypeFilter('all');
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
