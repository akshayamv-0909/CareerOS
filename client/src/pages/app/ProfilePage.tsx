import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2, Plus, Save, X } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useAgentModule } from '../../context/AgentContext';
import { Button, Input, PageHeader, Panel, Select, Textarea } from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type { StudentProfile } from '@shared/types';

const SUGGESTED_SKILLS = [
  'Python',
  'SQL',
  'JavaScript',
  'TypeScript',
  'React',
  'Node.js & APIs',
  'NumPy & Pandas',
  'Machine Learning',
  'Deep Learning',
  'Mathematics & Statistics',
  'Data Structures & Algorithms',
  'Git & GitHub',
  'Docker & Containers',
  'Cloud Fundamentals (GCP/AWS)',
  'Linux & Shell Scripting',
];

function TagSelector({
  label,
  values,
  suggestions,
  onChange,
}: {
  label: string;
  values: string[];
  suggestions?: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const inputId = useId();

  const addTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    if (!values.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      onChange([...values, clean]);
    }
    setDraft('');
  };

  const removeTag = (tag: string) => {
    onChange(values.filter((v) => v !== tag));
  };

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-xs font-medium text-[#172C43]">
        {label}
      </label>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#E8F0EB] text-[#23473D] border border-[#B6CFC0] rounded"
          >
            {v}
            <button type="button" onClick={() => removeTag(v)} aria-label={`Remove ${v}`}>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag(draft);
            }
          }}
          placeholder={`Add ${label.toLowerCase()} and press Enter`}
          className="flex-1 px-3 py-1.5 text-sm bg-white border border-[#CBD2CE] rounded-md text-[#172C43] focus:outline-none focus:border-[#3E6358]"
        />
        <Button type="button" size="sm" variant="outline" onClick={() => addTag(draft)}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add
        </Button>
      </div>
      {suggestions && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {suggestions
            .filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()))
            .slice(0, 8)
            .map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => addTag(s)}
                className="px-2 py-0.5 text-[11px] bg-[#F5F6F4] hover:bg-[#E8F0EB] text-[#3E5266] border border-[#CBD2CE] rounded"
              >
                + {s}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

export function ProfilePage() {
  useAgentModule('profile', null);
  const { updateUserDisplayName } = useAuth();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ profile: StudentProfile }>('/api/workspace/profile');
      setProfile(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const res = await apiFetch<{ profile: StudentProfile }>('/api/workspace/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      setProfile(res.profile);
      updateUserDisplayName(res.profile.display_name);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (!profile) return <ErrorBanner message={error || 'Profile unavailable'} onRetry={load} />;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        eyebrow="Student Profile"
        title="My Profile & Academic Context"
        description="Every module and the AI Career Agent read directly from this profile to keep guidance personal."
        actions={
          <Button type="submit" variant="secondary" disabled={saving}>
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </Button>
        }
      />

      {error && <ErrorBanner message={error} />}
      {savedNotice && (
        <div className="flex items-center gap-2 p-3 bg-[#E8F0EB] border border-[#C9DBD1] rounded-md text-xs text-[#2D5247]">
          <CheckCircle2 className="w-4 h-4" />
          Profile saved and persisted.
        </div>
      )}

      <Panel className="space-y-4">
        <h2 className="text-base font-semibold text-[#172C43]">Academic Background</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            value={profile.display_name}
            onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
          />
          <Select
            label="Year of Study"
            value={profile.year_of_study}
            onChange={(e) => setProfile({ ...profile, year_of_study: e.target.value })}
          >
            <option value="Class 11–12 / Pre-Engineering">Class 11–12 / Pre-Engineering</option>
            <option value="1st Year">1st Year Undergraduate</option>
            <option value="2nd Year">2nd Year Undergraduate</option>
            <option value="3rd Year">3rd Year Undergraduate</option>
            <option value="Final Year">Final Year Undergraduate</option>
            <option value="Fresh Graduate">Fresh Graduate</option>
          </Select>
          <Input
            label="Degree"
            placeholder="e.g. B.Tech / B.E."
            value={profile.degree}
            onChange={(e) => setProfile({ ...profile, degree: e.target.value })}
          />
          <Input
            label="Branch / Major"
            placeholder="e.g. Computer Science & Engineering"
            value={profile.branch}
            onChange={(e) => setProfile({ ...profile, branch: e.target.value })}
          />
        </div>
      </Panel>

      <Panel className="space-y-5">
        <h2 className="text-base font-semibold text-[#172C43]">Skills, Interests & Strengths</h2>
        <TagSelector
          label="Technical Skills"
          values={profile.technical_skills}
          suggestions={SUGGESTED_SKILLS}
          onChange={(technical_skills) => setProfile({ ...profile, technical_skills })}
        />
        <TagSelector
          label="Non-Technical Skills"
          values={profile.non_technical_skills}
          suggestions={['Structured Communication', 'Team Collaboration', 'Technical Writing']}
          onChange={(non_technical_skills) => setProfile({ ...profile, non_technical_skills })}
        />
        <TagSelector
          label="Favourite Subjects"
          values={profile.favourite_subjects}
          suggestions={['Mathematics', 'Probability & Statistics', 'Computer Science', 'Database Management', 'Operating Systems']}
          onChange={(favourite_subjects) => setProfile({ ...profile, favourite_subjects })}
        />
        <TagSelector
          label="Interests"
          values={profile.interests}
          suggestions={['Artificial Intelligence', 'Building Software', 'Data & Patterns', 'Cloud & Infrastructure', 'Product Design']}
          onChange={(interests) => setProfile({ ...profile, interests })}
        />
        <TagSelector
          label="Strengths"
          values={profile.strengths}
          suggestions={['Analytical Thinking', 'System Thinking', 'Building Prototypes', 'Attention to Detail']}
          onChange={(strengths) => setProfile({ ...profile, strengths })}
        />
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-base font-semibold text-[#172C43]">Aspirations & Links</h2>
        <Textarea
          label="Career Aspirations"
          rows={3}
          placeholder="What kind of problems do you want to work on or achieve over the next 1–2 years?"
          value={profile.aspirations}
          onChange={(e) => setProfile({ ...profile, aspirations: e.target.value })}
        />
        <div className="grid sm:grid-cols-2 gap-4">
          <Input
            label="GitHub Profile URL"
            placeholder="https://github.com/username"
            value={profile.github_url}
            onChange={(e) => setProfile({ ...profile, github_url: e.target.value })}
          />
          <Input
            label="LinkedIn Profile URL"
            placeholder="https://www.linkedin.com/in/username"
            value={profile.linkedin_url}
            onChange={(e) => setProfile({ ...profile, linkedin_url: e.target.value })}
          />
        </div>
      </Panel>
    </form>
  );
}
