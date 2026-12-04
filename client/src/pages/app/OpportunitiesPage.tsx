import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Bot, CalendarDays, ExternalLink, Map } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgent, useAgentModule } from '../../context/AgentContext';
import { Badge, Button, Input, PageHeader, Panel, Select } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type { OpportunityRecord } from '@shared/types';

interface MatchedOpportunity extends OpportunityRecord {
  match_reasons?: string[];
  days_until_deadline?: number;
  connected_to_roadmap?: boolean;
}

export function OpportunitiesPage() {
  const { openDrawer } = useAgent();
  const [opportunities, setOpportunities] = useState<MatchedOpportunity[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<MatchedOpportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');

  useAgentModule(
    'opportunities',
    selected
      ? { kind: 'opportunity', id: selected.opportunity_id, title: selected.name }
      : null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (modeFilter !== 'all') params.set('mode', modeFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (q.trim()) params.set('q', q.trim());

      const res = await apiFetch<{
        opportunities: OpportunityRecord[];
        savedOpportunityIds: string[];
      }>(`/api/opportunities?${params.toString()}`);
      setOpportunities(res.opportunities);
      setSavedIds(res.savedOpportunityIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load opportunities');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, modeFilter, statusFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleSave = async (oppId: string) => {
    const res = await apiFetch<{ savedOpportunityIds: string[] }>('/api/opportunities/save', {
      method: 'POST',
      body: JSON.stringify({ opportunity_id: oppId }),
    });
    setSavedIds(res.savedOpportunityIds);
    setFeedback(
      res.savedOpportunityIds.includes(oppId)
        ? 'Opportunity bookmarked — deadline reminder active in your Alerts panel.'
        : 'Removed opportunity bookmark.'
    );
  };

  const handleConnectRoadmap = async (opp: MatchedOpportunity) => {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/opportunities/connect-roadmap', {
        method: 'POST',
        body: JSON.stringify({ opportunity_id: opp.opportunity_id }),
      });
      setOpportunities((prev) =>
        prev.map((o) =>
          o.opportunity_id === opp.opportunity_id ? { ...o, connected_to_roadmap: true } : o
        )
      );
      setFeedback(`Added "${opp.name}" prep task & deadline (${opp.deadline}) to your Career Roadmap.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect opportunity to roadmap');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="3. Career Launch · Opportunities Hub"
        title="Hackathons, Fellowships & Competitions"
        description="Discover curated opportunities with clear eligibility, automatic expired-deadline detection, and verified source attribution."
        actions={
          <Badge tone="sage">Bookmarked ({savedIds.length})</Badge>
        }
      />

      {/* Filters */}
      <Panel padding="sm">
        <div className="grid sm:grid-cols-4 gap-3">
          <Input
            label="Search keyword or skill"
            placeholder="AI, Hyderabad, Python..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select
            label="Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            <option value="hackathon">Hackathon</option>
            <option value="buildathon">Buildathon</option>
            <option value="ideathon">Ideathon</option>
            <option value="coding_competition">Coding Competition</option>
            <option value="workshop">Workshop</option>
            <option value="bootcamp">Bootcamp</option>
            <option value="fellowship">Fellowship</option>
            <option value="scholarship">Scholarship</option>
            <option value="internship">Internship</option>
          </Select>
          <Select
            label="Mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
          >
            <option value="all">Any Mode</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="hybrid">Hybrid</option>
          </Select>
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">Open & Closed</option>
            <option value="open">Open Only</option>
            <option value="closed">Closed / Expired</option>
          </Select>
        </div>
      </Panel>

      {loading && <LoadingSkeleton rows={4} />}
      {error && <ErrorBanner message={error} onRetry={load} />}
      {feedback && (
        <div role="status" className="p-3 rounded-md bg-[#E8F0EB] border border-[#C9DBD1] text-xs text-[#23473D]">
          {feedback}
        </div>
      )}

      {!loading && !error && (
        <div className="space-y-4">
          {opportunities.map((opp) => {
            const isSaved = savedIds.includes(opp.opportunity_id);
            return (
              <Panel
                key={opp.opportunity_id}
                onClick={() => setSelected(opp)}
                className={`space-y-3 ${selected?.opportunity_id === opp.opportunity_id ? 'border-[#527C70]' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <Badge tone={opp.status === 'open' ? 'sage' : 'danger'}>
                        {opp.status === 'open' ? 'Open' : 'Closed (Expired)'}
                      </Badge>
                      <Badge tone="neutral">{opp.type.replace('_', ' ')}</Badge>
                      <Badge tone="neutral">{opp.mode}</Badge>
                      <span className="text-xs text-[#4A6075]">{opp.location}</span>
                    </div>
                    <h2 className="text-base font-semibold text-[#172C43]">{opp.name}</h2>
                    <p className="text-xs text-[#527C70] font-medium">
                      {opp.organisation} · {opp.domain}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#172C43]">
                    <CalendarDays className="w-4 h-4 text-[#527C70]" aria-hidden="true" />
                    <span>
                      Deadline: {opp.deadline}
                      {opp.status === 'open' && typeof opp.days_until_deadline === 'number' && opp.days_until_deadline >= 0
                        ? ` (${opp.days_until_deadline}d left)`
                        : ''}
                    </span>
                  </div>
                </div>

                {opp.match_reasons && opp.match_reasons.length > 0 && (
                  <p className="text-[11px] text-[#23473D] bg-[#E8F0EB] px-2.5 py-1 rounded">
                    Match basis: {opp.match_reasons.join(' · ')}
                  </p>
                )}

                <p className="text-xs text-[#263F58] leading-relaxed">{opp.description}</p>

                <div className="flex flex-wrap gap-2 text-xs text-[#4A6075]">
                  <span>
                    <strong className="text-[#172C43]">Eligibility:</strong> {opp.eligibility}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {opp.required_skills.map((s) => (
                    <Badge key={s} tone="neutral">
                      {s}
                    </Badge>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#E1E5E2] flex flex-wrap items-center justify-between gap-3">
                  <RecordProvenanceBadge record={opp} />

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(opp);
                        openDrawer({
                          kind: 'opportunity',
                          id: opp.opportunity_id,
                          title: opp.name,
                          summary: `${opp.organisation} · Deadline ${opp.deadline} (${opp.status})`,
                          data: {
                            organisation: opp.organisation,
                            deadline: opp.deadline,
                            status: opp.status,
                            eligibility: opp.eligibility,
                            required_skills: opp.required_skills,
                            official_url: opp.record_type === 'sample_demo' ? undefined : opp.official_url,
                            record_type: opp.record_type,
                          },
                        });
                      }}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      Analyse with Agent
                    </Button>
                    {opp.record_type !== 'sample_demo' ? (
                      <>
                        <Button
                          size="sm"
                          variant={isSaved ? 'secondary' : 'outline'}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSave(opp.opportunity_id);
                          }}
                        >
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          {isSaved ? 'Bookmarked' : 'Bookmark'}
                        </Button>
                        {opp.connected_to_roadmap ? (
                          <Link
                            to="/app/roadmap"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-medium text-[#23473D] underline px-2"
                          >
                            In Roadmap →
                          </Link>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConnectRoadmap(opp);
                            }}
                          >
                            <Map className="w-3.5 h-3.5" aria-hidden="true" />
                            Add to Roadmap
                          </Button>
                        )}
                        <a
                          href={opp.official_url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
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

          {opportunities.length === 0 && (
            <Panel className="text-center py-8 text-xs text-[#4A6075]">
              No opportunities match the selected filters.
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
