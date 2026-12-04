import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Code2, FileText, FolderGit2, Save } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import { Badge, Button, Input, PageHeader, Panel, Select } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type { ProjectProgressItem, ProjectRecord } from '@shared/types';

interface EnrichedProject extends ProjectRecord {
  matched_skills: string[];
  missing_skills: string[];
  career_match: boolean;
  progress: ProjectProgressItem | null;
  related_milestone?: { id: string; title: string; week: string } | null;
  expected_outcome?: string;
}

export function BuildPage() {
  const [projects, setProjects] = useState<EnrichedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState('All');
  const [selected, setSelected] = useState<EnrichedProject | null>(null);
  const [repoDrafts, setRepoDrafts] = useState<Record<string, string>>({});
  const [liveDrafts, setLiveDrafts] = useState<Record<string, string>>({});
  const [stepDrafts, setStepDrafts] = useState<Record<string, number[]>>({});
  const [readmeDraft, setReadmeDraft] = useState<{ title: string; content: string } | null>(null);

  useAgentModule(
    'build',
    selected
      ? { kind: 'project', id: selected.project_id, title: selected.title }
      : null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ projects: EnrichedProject[] }>('/api/build');
      setProjects(res.projects);
      const drafts: Record<string, string> = {};
      const live: Record<string, string> = {};
      const steps: Record<string, number[]> = {};
      for (const p of res.projects) {
        drafts[p.project_id] = p.progress?.github_repo_url || '';
        live[p.project_id] = p.progress?.live_url || '';
        steps[p.project_id] = p.progress?.completed_steps || [];
      }
      setRepoDrafts(drafts);
      setLiveDrafts(live);
      setStepDrafts(steps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (
    project: EnrichedProject,
    status: ProjectProgressItem['status'],
    overrideSteps?: number[]
  ) => {
    setActionError(null);
    setFeedback(null);
    const projectId = project.project_id;
    try {
      await apiFetch('/api/build/progress', {
        method: 'POST',
        body: JSON.stringify({
          project_id: projectId,
          status,
          github_repo_url: repoDrafts[projectId] || '',
          live_url: liveDrafts[projectId] || '',
          completed_steps: overrideSteps ?? (stepDrafts[projectId] || []),
          ...(project.related_milestone ? { related_milestone_id: project.related_milestone.id } : {}),
        }),
      });
      setFeedback(
        status === 'completed'
          ? `Project "${project.title}" verified and synced to your roadmap deliverables.`
          : `Saved progress (${status.replace('_', ' ')}) for "${project.title}".`
      );
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save project progress');
    }
  };

  const toggleProjectStep = async (project: EnrichedProject, stepIndex: number) => {
    const current = stepDrafts[project.project_id] || [];
    const next = current.includes(stepIndex)
      ? current.filter((x) => x !== stepIndex)
      : [...current, stepIndex];
    setStepDrafts((prev) => ({ ...prev, [project.project_id]: next }));
    await updateStatus(project, project.progress?.status || 'in_progress', next);
  };

  const handleGenerateReadme = async (p: EnrichedProject) => {
    const res = await apiFetch<{ readme: string }>('/api/build/readme-draft', {
      method: 'POST',
      body: JSON.stringify({ project_id: p.project_id }),
    });
    setSelected(p);
    setReadmeDraft({ title: p.title, content: res.readme });
  };

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const visible = projects.filter((p) => difficulty === 'All' || p.difficulty === difficulty);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="2. Career Development · Build & Showcase"
        title="Project Studio & GitHub Portfolio"
        description="Turn theoretical knowledge into practical proof of skill. Track project milestones, folder blueprints, and README documentation."
        actions={
          <Select
            aria-label="Filter by difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          >
            <option value="All">All Difficulties</option>
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </Select>
        }
      />

      {actionError && <ErrorBanner message={actionError} />}
      {feedback && (
        <div role="status" className="p-3 rounded-md bg-[#E8F0EB] border border-[#C9DBD1] text-xs text-[#23473D]">
          {feedback}
        </div>
      )}

      {readmeDraft && (
        <Panel className="bg-[#F5F6F4] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#527C70]" />
              <h2 className="text-sm font-semibold text-[#172C43]">
                README.md Template — {readmeDraft.title}
              </h2>
            </div>
            <Button size="sm" variant="outline" onClick={() => setReadmeDraft(null)}>
              Close
            </Button>
          </div>
          <pre className="p-3 bg-white border border-[#E1E5E2] rounded text-xs font-mono overflow-x-auto whitespace-pre-wrap text-[#172C43]">
            {readmeDraft.content}
          </pre>
        </Panel>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        {visible.map((p) => {
          const status = p.progress?.status;
          return (
            <Panel
              key={p.project_id}
              onClick={() => setSelected(p)}
              className={`flex flex-col justify-between gap-4 cursor-pointer ${
                selected?.project_id === p.project_id ? 'border-[#527C70]' : ''
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap gap-1.5 mb-1">
                      <Badge tone="neutral">{p.difficulty}</Badge>
                      {p.career_match && <Badge tone="sage">Target Career Match</Badge>}
                      {status && (
                        <Badge tone={status === 'completed' ? 'sage' : 'navy'}>
                          {status.replace('_', ' ')}
                        </Badge>
                      )}
                    </div>
                    <h2 className="text-base font-semibold text-[#172C43]">{p.title}</h2>
                  </div>
                </div>

                <p className="text-xs text-[#4A6075] leading-relaxed">{p.description}</p>
                {p.related_milestone && (
                  <p className="text-[11px] text-[#3E5266]">
                    Connected milestone:{' '}
                    <Link
                      to="/app/roadmap"
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-[#172C43] underline"
                    >
                      {p.related_milestone.week}: {p.related_milestone.title}
                    </Link>
                  </p>
                )}

                <div className="flex flex-wrap gap-1">
                  {p.technologies.map((t) => (
                    <Badge key={t} tone="neutral">
                      <Code2 className="w-3 h-3" aria-hidden="true" />
                      {t}
                    </Badge>
                  ))}
                </div>

                <div className="text-xs space-y-1.5" onClick={(e) => e.stopPropagation()}>
                  <p className="font-medium text-[#172C43]">Development Stages (check as you build):</p>
                  <ul className="space-y-1 text-[#263F58]">
                    {p.project_steps.map((s, i) => {
                      const checked = (stepDrafts[p.project_id] || []).includes(i);
                      return (
                        <li key={i} className="flex items-start gap-2">
                          <input
                            id={`step-${p.project_id}-${i}`}
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProjectStep(p, i)}
                            className="mt-0.5 rounded border-[#CBD2CE]"
                          />
                          <label htmlFor={`step-${p.project_id}-${i}`} className={checked ? 'line-through text-[#4A6075]' : ''}>
                            {s}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {p.expected_outcome && (
                  <p className="text-[11px] text-[#3E5266]">
                    <strong className="text-[#172C43]">Expected Outcome:</strong> {p.expected_outcome}
                  </p>
                )}

                <div>
                  <p className="text-[11px] font-medium text-[#4A6075] mb-1">
                    Suggested Structure
                  </p>
                  <pre className="p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-[11px] font-mono text-[#172C43] overflow-x-auto">
                    {p.folder_structure}
                  </pre>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E1E5E2] space-y-3" onClick={(e) => e.stopPropagation()}>
                <RecordProvenanceBadge record={p} />

                <div className="grid sm:grid-cols-2 gap-2">
                  <Input
                    label="Your GitHub Repo URL"
                    placeholder="https://github.com/you/project"
                    value={repoDrafts[p.project_id] || ''}
                    onChange={(e) =>
                      setRepoDrafts((prev) => ({ ...prev, [p.project_id]: e.target.value }))
                    }
                  />
                  <Input
                    label="Live Deployment URL (optional)"
                    placeholder="https://your-app.onrender.com"
                    value={liveDrafts[p.project_id] || ''}
                    onChange={(e) =>
                      setLiveDrafts((prev) => ({ ...prev, [p.project_id]: e.target.value }))
                    }
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => handleGenerateReadme(p)}>
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      README Helper
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Save URLs for ${p.title}`}
                      onClick={() => updateStatus(p, status || 'in_progress')}
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      Save Links
                    </Button>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={status === 'saved' ? 'primary' : 'outline'}
                      onClick={() => updateStatus(p, 'saved')}
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant={status === 'in_progress' ? 'primary' : 'outline'}
                      onClick={() => updateStatus(p, 'in_progress')}
                    >
                      Building
                    </Button>
                    <Button
                      size="sm"
                      variant={status === 'completed' ? 'secondary' : 'outline'}
                      onClick={() => updateStatus(p, 'completed')}
                    >
                      <FolderGit2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Completed
                    </Button>
                  </div>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
