import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Map, Trash2 } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import { Badge, Button, buttonClasses, PageHeader, Panel } from '../../components/ui/Primitives';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type { ApplicationRecord, ApplicationStatus } from '@shared/types';

const STATUSES: ApplicationStatus[] = [
  'Interested',
  'Saved',
  'Applied',
  'Interview',
  'Rejected',
  'Selected',
];

export function ApplicationsPage() {
  useAgentModule('applications', null);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ applications: ApplicationRecord[] }>('/api/jobs');
      setApplications(res.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application tracker');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpdate = async (
    applicationId: string,
    patch: { status?: ApplicationStatus; notes?: string; deadline?: string }
  ) => {
    const res = await apiFetch<{ applications: ApplicationRecord[] }>(
      `/api/jobs/applications/${applicationId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    setApplications(res.applications);
  };

  const handleConnectPrep = async (app: ApplicationRecord) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ applications: ApplicationRecord[] }>(
        `/api/jobs/applications/${app.application_id}/connect-prep`,
        { method: 'POST' }
      );
      setApplications(res.applications);
      setFeedback(`Added interview preparation milestone task for "${app.role}" at ${app.company}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect prep task to roadmap');
    }
  };

  const handleDelete = async (applicationId: string) => {
    const res = await apiFetch<{ applications: ApplicationRecord[] }>(
      `/api/jobs/applications/${applicationId}`,
      { method: 'DELETE' }
    );
    setApplications(res.applications);
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="3. Career Launch · Application Tracking"
        title="Internship & Job Application Tracker"
        description="Track every stage manually from Interested through Selected. You remain in complete control of all submissions."
        actions={
          <Link to="/app/jobs" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Browse Internships & Jobs
          </Link>
        }
      />

      {/* Status summary strip */}
      {feedback && (
        <div role="status" className="p-3 rounded-md bg-[#E8F0EB] border border-[#C9DBD1] text-xs text-[#23473D]">
          {feedback}
        </div>
      )}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {STATUSES.map((st) => {
          const count = applications.filter((a) => a.status === st).length;
          return (
            <Panel key={st} padding="sm" className="text-center">
              <p className="text-lg font-semibold text-[#172C43]">{count}</p>
              <p className="text-[11px] text-[#4A6075]">{st}</p>
            </Panel>
          );
        })}
      </div>

      {applications.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="w-5 h-5" />}
          title="No tracked applications yet"
          description="Browse Internships and Jobs to compare role skills against your profile and add roles you want to track."
        />
      ) : (
        <div className="space-y-3">
          {applications.map((app) => (
            <Panel key={app.application_id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#172C43]">{app.role}</h2>
                  <p className="text-xs text-[#527C70]">{app.company}</p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge tone={app.status === 'Selected' ? 'sage' : app.status === 'Rejected' ? 'danger' : 'navy'}>
                    {app.status}
                  </Badge>
                  <select
                    aria-label={`Status for ${app.role}`}
                    value={app.status}
                    onChange={(e) =>
                      handleUpdate(app.application_id, {
                        status: e.target.value as ApplicationStatus,
                      })
                    }
                    className="px-2.5 py-1 text-xs bg-white border border-[#E1E5E2] rounded text-[#172C43]"
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDelete(app.application_id)}
                    className="p-1.5 text-[#4A6075] hover:text-[#991B1B]"
                    title="Remove tracked application"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <input
                  type="text"
                  aria-label={`Notes for ${app.role}`}
                  defaultValue={app.notes}
                  onBlur={(e) => {
                    if (e.target.value !== app.notes) {
                      handleUpdate(app.application_id, { notes: e.target.value });
                    }
                  }}
                  placeholder="Add preparation or interview notes..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-xs text-[#172C43]"
                />
                <input
                  type="date"
                  aria-label={`Deadline for ${app.role}`}
                  defaultValue={app.deadline || ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleUpdate(app.application_id, { deadline: e.target.value });
                    }
                  }}
                  className="px-2 py-1.5 bg-white border border-[#E1E5E2] rounded text-xs text-[#172C43]"
                />
                {app.prep_milestone_added ? (
                  <Link to="/app/roadmap" className="text-[11px] font-medium text-[#23473D] underline">
                    Prep in Roadmap →
                  </Link>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => handleConnectPrep(app)}>
                    <Map className="w-3.5 h-3.5" aria-hidden="true" />
                    Connect Interview Prep
                  </Button>
                )}
                <span className="text-[11px] text-[#7A8C9E]">
                  Updated {new Date(app.updated_at).toLocaleDateString()}
                </span>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
