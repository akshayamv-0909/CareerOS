import React, { useCallback, useEffect, useState } from 'react';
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
}

export function BuildPage() {
  const [projects, setProjects] = useState<EnrichedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState('All');
  const [selected, setSelected] = useState<EnrichedProject | null>(null);
  const [repoDrafts, setRepoDrafts] = useState<Record<string, string>>({});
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
      for (const p of res.projects) {
        drafts[p.project_id] = p.progress?.github_repo_url || '';
      }
      setRepoDrafts(drafts);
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
    projectId: string,
    status: ProjectProgressItem['status']
  ) => {
    await apiFetch('/api/build/progress', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        status,
        github_repo_url: repoDrafts[projectId] || '',
      }),
    });
    await load();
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

                <div className="flex flex-wrap gap-1">
                  {p.technologies.map((t) => (
                    <Badge key={t} tone="neutral">
                      <Code2 className="w-3 h-3" />
                      {t}
                    </Badge>
                  ))}
                </div>

                <div className="text-xs space-y-1">
                  <p className="font-medium text-[#172C43]">Development Steps:</p>
                  <ol className="list-decimal pl-4 text-[#263F58] space-y-0.5">
                    {p.project_steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>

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

                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <Input
                      label="Your GitHub Repo URL"
                      placeholder="https://github.com/you/project"
                      value={repoDrafts[p.project_id] || ''}
                      onChange={(e) =>
                        setRepoDrafts((prev) => ({ ...prev, [p.project_id]: e.target.value }))
                      }
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Save GitHub repository URL for ${p.title}`}
                    onClick={() => updateStatus(p.project_id, status || 'in_progress')}
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button size="sm" variant="ghost" onClick={() => handleGenerateReadme(p)}>
                    <FileText className="w-3.5 h-3.5" />
                    README Helper
                  </Button>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={status === 'saved' ? 'primary' : 'outline'}
                      onClick={() => updateStatus(p.project_id, 'saved')}
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      variant={status === 'in_progress' ? 'primary' : 'outline'}
                      onClick={() => updateStatus(p.project_id, 'in_progress')}
                    >
                      Building
                    </Button>
                    <Button
                      size="sm"
                      variant={status === 'completed' ? 'secondary' : 'outline'}
                      onClick={() => updateStatus(p.project_id, 'completed')}
                    >
                      <FolderGit2 className="w-3.5 h-3.5" />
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
