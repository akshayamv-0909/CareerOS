import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ExternalLink, Map } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import { Badge, Button, PageHeader, Panel } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type { CareerRecord, CourseRecord, ProjectRecord } from '@shared/types';

interface CareerDetailResponse {
  career: CareerRecord;
  matching_skills: string[];
  missing_skills: string[];
  relatedCourses: CourseRecord[];
  relatedProjects: ProjectRecord[];
  alternativeCareers: CareerRecord[];
  isTarget: boolean;
}

export function CareerDetailPage() {
  const { careerId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<CareerDetailResponse | null>(null);
  useAgentModule(
    'discover',
    data?.career
      ? { kind: 'career', id: data.career.career_id, title: data.career.role_name }
      : null
  );
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!careerId) return;
    setLoading(true);
    setError(null);
    apiFetch<CareerDetailResponse>(`/api/discover/careers/${careerId}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load career details'))
      .finally(() => setLoading(false));
  }, [careerId]);

  const handleBuildRoadmap = async () => {
    if (!data) return;
    setGenerating(true);
    try {
      await apiFetch('/api/roadmap/generate', {
        method: 'POST',
        body: JSON.stringify({ career_id: data.career.career_id }),
      });
      navigate('/app/roadmap');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate roadmap');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error || !data) return <ErrorBanner message={error || 'Career not found'} />;

  const { career, matching_skills, missing_skills, relatedCourses, relatedProjects, alternativeCareers, isTarget } =
    data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/app/discover"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6075] hover:text-[#172C43] mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Career Recommendations
        </Link>

        <PageHeader
          eyebrow={career.industry}
          title={career.role_name}
          description={career.description}
          actions={
            <Button variant="secondary" disabled={generating} onClick={handleBuildRoadmap}>
              <Map className="w-4 h-4" />
              {generating
                ? 'Generating...'
                : isTarget
                ? 'Regenerate Roadmap'
                : 'Select & Build Roadmap'}
            </Button>
          }
        />
      </div>

      <RecordProvenanceBadge record={career} />

      <div className="grid md:grid-cols-2 gap-5">
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">Your Skill Compatibility</h2>
          <div>
            <p className="text-xs font-medium text-[#2D5247] mb-1.5">
              Already Acquired ({matching_skills.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {matching_skills.length > 0 ? (
                matching_skills.map((s) => (
                  <Badge key={s} tone="sage">
                    <CheckCircle2 className="w-3 h-3" />
                    {s}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-[#4A6075]">No matching required skills yet.</span>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-[#4A6075] mb-1.5">
              Missing Required Skills ({missing_skills.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {missing_skills.map((s) => (
                <Badge key={s} tone="neutral">
                  {s}
                </Badge>
              ))}
            </div>
          </div>
        </Panel>

        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">
            Qualifications & Career Progression
          </h2>
          <ul className="list-disc pl-4 text-xs text-[#263F58] space-y-1">
            {career.recommended_qualifications.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <div className="pt-2 border-t border-[#E1E5E2]">
            <p className="text-xs font-medium text-[#172C43] mb-1">Typical Progression</p>
            <p className="text-xs text-[#4A6075]">{career.career_progression.join(' → ')}</p>
          </div>
          <div className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-xs text-[#263F58]">
            <strong>Indian Context:</strong> {career.indian_context_notes}
          </div>
        </Panel>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">
            Verified Courses for This Role ({relatedCourses.length})
          </h2>
          <div className="space-y-2.5">
            {relatedCourses.slice(0, 4).map((c) => (
              <div key={c.course_id} className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#172C43]">{c.course_name}</p>
                    <p className="text-[11px] text-[#4A6075]">
                      {c.provider} · {c.difficulty} · {c.duration}
                    </p>
                  </div>
                  <a
                    href={c.resource_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#527C70] hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-[#172C43]">
            Suggested Projects & Alternative Paths
          </h2>
          <div className="space-y-2">
            {relatedProjects.map((p) => (
              <div key={p.project_id} className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md">
                <p className="text-xs font-semibold text-[#172C43]">{p.title}</p>
                <p className="text-[11px] text-[#4A6075] mt-0.5">{p.description}</p>
              </div>
            ))}
          </div>
          {alternativeCareers.length > 0 && (
            <div className="pt-2 border-t border-[#E1E5E2]">
              <p className="text-xs font-medium text-[#172C43] mb-2">Alternative Career Paths</p>
              <div className="flex flex-wrap gap-2">
                {alternativeCareers.map((alt) => (
                  <Link key={alt.career_id} to={`/app/discover/${alt.career_id}`}>
                    <Badge tone="neutral">{alt.role_name} →</Badge>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
