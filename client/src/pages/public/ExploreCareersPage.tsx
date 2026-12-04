import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { Badge, buttonClasses, Input, PageHeader, Panel, Select } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton, RecordProvenanceBadge } from '../../components/ui/States';
import type { CareerRecord } from '@shared/types';

export function ExploreCareersPage() {
  const [careers, setCareers] = useState<CareerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('All');

  const fetchCareers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/public/careers');
      if (!res.ok) throw new Error(`Failed to load careers (${res.status})`);
      const data = await res.json();
      setCareers(data.careers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load career directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCareers();
  }, []);

  const filtered = useMemo(() => {
    return careers.filter((c) => {
      const matchesDifficulty = difficulty === 'All' || c.difficulty_level === difficulty;
      const q = query.trim().toLowerCase();
      const matchesQuery =
        !q ||
        c.role_name.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q) ||
        c.required_skills.some((s) => s.toLowerCase().includes(q));
      return matchesDifficulty && matchesQuery;
    });
  }, [careers, query, difficulty]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <PageHeader
        eyebrow="Public Career Preview"
        title="Explore Engineering & Tech Career Paths"
        description="Preview structured career profiles, required skills, progression ladders, and Indian hiring context before starting your personal assessment."
        actions={
          <Link to="/register" className={buttonClasses({ variant: 'secondary' })}>
            Take Guided Assessment
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        }
      />

      <Panel className="mb-6" padding="sm">
        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <Input
              label="Search roles, industries, or skills"
              placeholder="e.g. Python, SQL, Full-Stack, Cloud..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            label="Entry Difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          >
            <option value="All">All Levels</option>
            <option value="Beginner">Beginner Friendly</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </Select>
        </div>
      </Panel>

      {loading && <LoadingSkeleton rows={4} />}
      {error && <ErrorBanner message={error} onRetry={fetchCareers} />}

      {!loading && !error && (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((career) => (
            <Panel key={career.career_id} className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#527C70]">{career.industry}</p>
                    <h2 className="text-lg font-semibold text-[#172C43]">{career.role_name}</h2>
                  </div>
                  <Badge tone="neutral">{career.difficulty_level}</Badge>
                </div>

                <p className="text-sm text-[#4A6075] leading-relaxed">{career.description}</p>

                <div>
                  <p className="text-xs font-medium text-[#172C43] mb-1.5">Core Skills Required</p>
                  <div className="flex flex-wrap gap-1.5">
                    {career.required_skills.map((skill) => (
                      <Badge key={skill} tone="neutral">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-xs text-[#263F58]">
                  <strong>Indian Context:</strong> {career.indian_context_notes}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E1E5E2] space-y-2">
                <RecordProvenanceBadge record={career} />
              </div>
            </Panel>
          ))}

          {filtered.length === 0 && (
            <div className="md:col-span-2">
              <Panel className="text-center py-8">
                <Search className="w-6 h-6 text-[#4A6075] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#172C43]">No matching careers found</p>
                <p className="text-xs text-[#4A6075] mt-1">
                  Try clearing your search filter or taking the guided assessment.
                </p>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
