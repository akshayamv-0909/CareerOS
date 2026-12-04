import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Compass,
  Info,
  Map,
  RotateCcw,
  Scale,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import {
  Badge,
  Button,
  buttonClasses,
  PageHeader,
  Panel,
  ProgressBar,
  Select,
  StepIndicator,
  Textarea,
} from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type {
  AssessmentRecord,
  CareerRecommendation,
  CareerRecord,
  LearningPace,
  StudentProfile,
} from '@shared/types';

const SUBJECT_OPTIONS = [
  'Mathematics',
  'Probability & Statistics',
  'Computer Science',
  'Database Management',
  'Web Technologies',
  'Operating Systems',
  'Computer Networks',
  'Economics / Management',
];

const INTEREST_OPTIONS = [
  'Artificial Intelligence',
  'Building Software',
  'Data & Patterns',
  'Research & Experimentation',
  'Product Design',
  'User Experience',
  'System Architecture',
  'Cloud & Infrastructure',
  'Security & Privacy',
  'Business Decisions',
  'Automation',
];

const STRENGTH_OPTIONS = [
  'Analytical Thinking',
  'Mathematics',
  'Debugging & Experimentation',
  'Building Prototypes',
  'System Thinking',
  'Structured Thinking',
  'Storytelling with Data',
  'Attention to Detail',
  'Empathy & User Focus',
  'Troubleshooting',
];

const TECH_SKILL_OPTIONS = [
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
  'Data Visualization',
  'Data Structures & Algorithms',
  'Git & GitHub',
  'Docker & Containers',
  'Cloud Fundamentals (GCP/AWS)',
  'Linux & Shell Scripting',
  'Computer Networks & Security',
];

const NON_TECH_OPTIONS = [
  'Structured Communication',
  'Technical Writing',
  'Team Collaboration',
  'Presentation Skills',
];

const WORK_PREFERENCES = [
  'Collaborative product engineering team',
  'Research & experimentation oriented',
  'Data analysis & business decision support',
  'Infrastructure, reliability & automation',
  'Still exploring what environment suits me best',
];

function MultiChoiceGrid({
  options,
  selected,
  onToggle,
}: {
  options: string[];
  selected: string[];
  onToggle: (val: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const active = selected.some((s) => s.toLowerCase() === opt.toLowerCase());
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={active}
            onClick={() => onToggle(opt)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors text-left ${
              active
                ? 'bg-[#172C43] text-white border-[#172C43]'
                : 'bg-white text-[#263F58] border-[#E1E5E2] hover:bg-[#F5F6F4]'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

export function DiscoverPage() {
  const navigate = useNavigate();
  useAgentModule('discover', null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [generatingRoadmapId, setGeneratingRoadmapId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [retakeMode, setRetakeMode] = useState(false);
  const [step, setStep] = useState(1);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [answers, setAnswers] = useState<AssessmentRecord['answers']>({
    academic_background: 'B.Tech Undergraduate',
    year_of_study: '2nd Year',
    favourite_subjects: [],
    interests: [],
    strengths: [],
    technical_skills: [],
    non_technical_skills: [],
    work_preference: WORK_PREFERENCES[4],
    career_clarity: 'undecided',
    aspirations: '',
    weekly_study_hours: 8,
    learning_pace: 'balanced',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        profile: StudentProfile;
        assessment: AssessmentRecord | null;
        careers: CareerRecord[];
      }>('/api/discover/assessment');
      setProfile(res.profile);
      setAssessment(res.assessment);
      setRetakeMode(!res.assessment);
      setAnswers({
        academic_background: res.profile.academic_background || 'B.Tech Undergraduate',
        year_of_study: res.profile.year_of_study || '2nd Year',
        favourite_subjects: res.assessment?.answers.favourite_subjects ?? res.profile.favourite_subjects ?? [],
        interests: res.assessment?.answers.interests ?? res.profile.interests ?? [],
        strengths: res.assessment?.answers.strengths ?? res.profile.strengths ?? [],
        technical_skills: res.assessment?.answers.technical_skills ?? res.profile.technical_skills ?? [],
        non_technical_skills:
          res.assessment?.answers.non_technical_skills ?? res.profile.non_technical_skills ?? [],
        work_preference:
          res.assessment?.answers.work_preference || res.profile.work_preference || WORK_PREFERENCES[4],
        career_clarity: res.assessment?.answers.career_clarity || 'undecided',
        aspirations: res.assessment?.answers.aspirations ?? res.profile.aspirations ?? '',
        weekly_study_hours:
          res.assessment?.answers.weekly_study_hours ?? res.profile.weekly_study_hours ?? 8,
        learning_pace:
          res.assessment?.answers.learning_pace ?? res.profile.learning_pace ?? 'balanced',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery assessment');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleItem = (
    field: 'favourite_subjects' | 'interests' | 'strengths' | 'technical_skills' | 'non_technical_skills',
    value: string
  ) => {
    setAnswers((prev) => {
      const exists = prev[field].some((v) => v.toLowerCase() === value.toLowerCase());
      return {
        ...prev,
        [field]: exists ? prev[field].filter((v) => v.toLowerCase() !== value.toLowerCase()) : [...prev[field], value],
      };
    });
  };

  const handleSubmitAssessment = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentRecord }>('/api/discover/assessment', {
        method: 'POST',
        body: JSON.stringify(answers),
      });
      setAssessment(res.assessment);
      setRetakeMode(false);
      setStep(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate recommendations');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSave = async (careerId: string) => {
    try {
      const res = await apiFetch<{ saved_career_ids: string[] }>('/api/discover/save-career', {
        method: 'POST',
        body: JSON.stringify({ career_id: careerId }),
      });
      setAssessment((prev) =>
        prev ? { ...prev, saved_career_ids: res.saved_career_ids } : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save career');
    }
  };

  const handleToggleCompare = (careerId: string) => {
    setCompareIds((prev) =>
      prev.includes(careerId) ? prev.filter((id) => id !== careerId) : [...prev, careerId].slice(-3)
    );
  };

  const handleSelectAndBuildRoadmap = async (careerId: string) => {
    setGeneratingRoadmapId(careerId);
    setError(null);
    try {
      await apiFetch('/api/roadmap/generate', {
        method: 'POST',
        body: JSON.stringify({ career_id: careerId }),
      });
      navigate('/app/roadmap');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to build roadmap');
    } finally {
      setGeneratingRoadmapId(null);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  const allRecommendations: CareerRecommendation[] = assessment
    ? [...assessment.top_recommendations, ...assessment.alternative_recommendations]
    : [];
  const comparedCareers = allRecommendations.filter((c) => compareIds.includes(c.career_id));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Module 01 · Discover Careers"
        title={retakeMode ? 'Guided Career Discovery Assessment' : 'Your Career Recommendations'}
        description={
          retakeMode
            ? 'Not sure what role to pick yet? Answer five short sections about your subjects, interests, strengths, and current skills to discover fitting pathways.'
            : 'Dataset-grounded recommendations based on your academic profile, interests, strengths, and skills.'
        }
        actions={
          !retakeMode && assessment ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStep(1);
                setRetakeMode(true);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retake Assessment
            </Button>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {retakeMode ? (
        <Panel className="space-y-6">
          <StepIndicator
            currentStep={step}
            totalSteps={5}
            labels={[
              'Academic Context',
              'Subjects & Interests',
              'Strengths & Environment',
              'Current Skills',
              'Aspirations & Review',
            ]}
          />

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#172C43]">
                1. Academic Background & Current Clarity
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <Select
                  label="Academic Background"
                  value={answers.academic_background}
                  onChange={(e) => setAnswers({ ...answers, academic_background: e.target.value })}
                >
                  <option value="B.Tech Undergraduate">B.Tech / B.E. Undergraduate</option>
                  <option value="BCA / B.Sc Computing">BCA / B.Sc. Computing</option>
                  <option value="Class 11–12 / Pre-Engineering">Class 11–12 / Pre-Engineering</option>
                  <option value="Fresh Engineering Graduate">Fresh Engineering Graduate</option>
                </Select>

                <Select
                  label="Year of Study"
                  value={answers.year_of_study}
                  onChange={(e) => setAnswers({ ...answers, year_of_study: e.target.value })}
                >
                  <option value="1st Year">1st Year</option>
                  <option value="2nd Year">2nd Year</option>
                  <option value="3rd Year">3rd Year</option>
                  <option value="Final Year">Final Year</option>
                  <option value="Fresh Graduate">Fresh Graduate</option>
                </Select>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#172C43]">
                  How clear are you about your target career right now?
                </span>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      id: 'undecided',
                      title: 'Completely undecided',
                      desc: 'Help me explore options from scratch.',
                    },
                    {
                      id: 'exploring',
                      title: 'Exploring 2–3 directions',
                      desc: 'I have rough ideas and want structured comparison.',
                    },
                    {
                      id: 'focused',
                      title: 'Focused on a direction',
                      desc: 'Verify fit and show exact skill gaps.',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={answers.career_clarity === opt.id}
                      onClick={() =>
                        setAnswers({
                          ...answers,
                          career_clarity: opt.id as AssessmentRecord['answers']['career_clarity'],
                        })
                      }
                      className={`p-3 rounded-md border text-left transition-colors ${
                        answers.career_clarity === opt.id
                          ? 'bg-[#E8F0EB] border-[#527C70] text-[#172C43]'
                          : 'bg-white border-[#E1E5E2] hover:bg-[#F5F6F4]'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.title}</p>
                      <p className="text-[11px] text-[#4A6075] mt-1">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-[#172C43]">
                  2. Favourite Subjects & Topics You Enjoy
                </h2>
                <p className="text-xs text-[#4A6075]">
                  Select subjects you find engaging, even if you haven’t mastered them yet.
                </p>
                <MultiChoiceGrid
                  options={SUBJECT_OPTIONS}
                  selected={answers.favourite_subjects}
                  onToggle={(v) => toggleItem('favourite_subjects', v)}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[#E1E5E2]">
                <span className="block text-xs font-medium text-[#172C43]">
                  Areas of Interest
                </span>
                <MultiChoiceGrid
                  options={INTEREST_OPTIONS}
                  selected={answers.interests}
                  onToggle={(v) => toggleItem('interests', v)}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-[#172C43]">
                  3. Strengths & Preferred Working Environment
                </h2>
                <p className="text-xs text-[#4A6075]">
                  Pick the strengths that peers or teachers often notice in you.
                </p>
                <MultiChoiceGrid
                  options={STRENGTH_OPTIONS}
                  selected={answers.strengths}
                  onToggle={(v) => toggleItem('strengths', v)}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[#E1E5E2]">
                <Select
                  label="Preferred Working Environment"
                  value={answers.work_preference}
                  onChange={(e) => setAnswers({ ...answers, work_preference: e.target.value })}
                >
                  {WORK_PREFERENCES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-[#172C43]">
                  4. Existing Technical & Non-Technical Skills
                </h2>
                <p className="text-xs text-[#4A6075]">
                  Select skills you have already practised. If you are a beginner with none selected,
                  recommendations will still use your interests, subjects, and strengths.
                </p>
                <MultiChoiceGrid
                  options={TECH_SKILL_OPTIONS}
                  selected={answers.technical_skills}
                  onToggle={(v) => toggleItem('technical_skills', v)}
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[#E1E5E2]">
                <span className="block text-xs font-medium text-[#172C43]">
                  Non-Technical Skills
                </span>
                <MultiChoiceGrid
                  options={NON_TECH_OPTIONS}
                  selected={answers.non_technical_skills}
                  onToggle={(v) => toggleItem('non_technical_skills', v)}
                />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-[#172C43]">
                5. Study Time, Learning Pace & Aspirations
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <Select
                  label="Weekly Study Time Available"
                  value={String(answers.weekly_study_hours || 8)}
                  onChange={(e) =>
                    setAnswers({ ...answers, weekly_study_hours: Number(e.target.value) })
                  }
                >
                  <option value="4">3–5 hours / week (Light academic load)</option>
                  <option value="8">6–10 hours / week (Balanced semester pace)</option>
                  <option value="14">12+ hours / week (Intensive placement prep)</option>
                </Select>

                <Select
                  label="Preferred Learning Pace"
                  value={answers.learning_pace || 'balanced'}
                  onChange={(e) =>
                    setAnswers({ ...answers, learning_pace: e.target.value as LearningPace })
                  }
                >
                  <option value="steady">Steady (3 weeks per roadmap phase)</option>
                  <option value="balanced">Balanced (2 weeks per roadmap phase)</option>
                  <option value="intensive">Intensive (1 week per roadmap phase)</option>
                </Select>
              </div>
              <Textarea
                label="What would you like to achieve over the next 1–2 years? (Optional)"
                rows={3}
                placeholder="e.g. Understand which tech track fits me, build 2 solid GitHub projects, and qualify for a summer internship."
                value={answers.aspirations}
                onChange={(e) => setAnswers({ ...answers, aspirations: e.target.value })}
              />

              <div className="p-4 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs space-y-1.5 text-[#263F58]">
                <p>
                  <strong>Background:</strong> {answers.academic_background} ({answers.year_of_study})
                </p>
                <p>
                  <strong>Subjects ({answers.favourite_subjects.length}):</strong>{' '}
                  {answers.favourite_subjects.join(', ') || 'None selected'}
                </p>
                <p>
                  <strong>Interests ({answers.interests.length}):</strong>{' '}
                  {answers.interests.join(', ') || 'None selected'}
                </p>
                <p>
                  <strong>Current skills ({answers.technical_skills.length + answers.non_technical_skills.length}):</strong>{' '}
                  {[...answers.technical_skills, ...answers.non_technical_skills].join(', ') ||
                    'Starting from scratch'}
                </p>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-[#E1E5E2] flex items-center justify-between">
            <div className="flex items-center gap-2">
              {step > 1 && (
                <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>
                  <ArrowLeft className="w-4 h-4" />
                  Previous
                </Button>
              )}
              {assessment && (
                <Button type="button" variant="ghost" onClick={() => setRetakeMode(false)}>
                  Cancel
                </Button>
              )}
            </div>

            {step < 5 ? (
              <Button type="button" variant="secondary" onClick={() => setStep((s) => s + 1)}>
                Next Step
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={handleSubmitAssessment}
              >
                <Compass className="w-4 h-4" />
                {submitting ? 'Analysing Profile...' : 'Generate Career Recommendations'}
              </Button>
            )}
          </div>
        </Panel>
      ) : (
        assessment && (
          <div className="space-y-6">
            {/* Guidance Disclaimer */}
            <div className="flex items-start gap-2.5 p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs text-[#263F58]">
              <Info className="w-4 h-4 text-[#527C70] mt-0.5 shrink-0" />
              <div>
                <strong>Guidance Notice:</strong> Career recommendations are structured advisory
                matches grounded in CareerOS occupational & skill datasets—not scientifically
                validated psychometric guarantees. Compare paths and inspect required skills before
                committing.
              </div>
            </div>

            {/* Top 3 Recommendations */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[#172C43]">
                  Top 3 Career Matches
                </h2>
                <span className="text-xs text-[#4A6075]">
                  Check 2–3 careers to compare side-by-side
                </span>
              </div>

              <div className="grid lg:grid-cols-3 gap-4">
                {assessment.top_recommendations.map((rec, idx) => {
                  const isSaved = assessment.saved_career_ids.includes(rec.career_id);
                  const isCompared = compareIds.includes(rec.career_id);
                  const isTarget = profile?.target_career_id === rec.career_id;

                  return (
                    <Panel key={rec.career_id} className="flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <Badge tone="navy">#{idx + 1} Match</Badge>
                              {isTarget && <Badge tone="sage">Active Goal</Badge>}
                            </div>
                            <h3 className="text-base font-semibold text-[#172C43] mt-2">
                              {rec.role_name}
                            </h3>
                            <p className="text-xs text-[#4A6075]">{rec.industry}</p>
                          </div>
                          <Badge tone={rec.generated_by === 'gemini' ? 'sage' : 'neutral'}>
                            {rec.generated_by === 'gemini' ? 'Gemini Explained' : 'Dataset Match'}
                          </Badge>
                        </div>

                        <ProgressBar value={rec.compatibility_pct} label="Profile Alignment" />

                        <p className="text-xs text-[#263F58] leading-relaxed">{rec.explanation}</p>

                        <div>
                          <p className="text-[11px] font-semibold text-[#2D5247] mb-1">
                            Matching Skills ({rec.matching_skills.length})
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {rec.matching_skills.length > 0 ? (
                              rec.matching_skills.map((s) => (
                                <Badge key={s} tone="sage">
                                  {s}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-[11px] text-[#7A8C9E]">
                                Entry-level starting track
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <p className="text-[11px] font-semibold text-[#4A6075] mb-1">
                            Skills to Develop ({rec.missing_skills.length})
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {rec.missing_skills.map((s) => (
                              <Badge key={s} tone="neutral">
                                {s}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#E1E5E2] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 text-xs text-[#263F58] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isCompared}
                              onChange={() => handleToggleCompare(rec.career_id)}
                              className="rounded border-[#E1E5E2] text-[#527C70]"
                            />
                            Compare
                          </label>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={isSaved ? 'secondary' : 'outline'}
                              onClick={() => handleToggleSave(rec.career_id)}
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              {isSaved ? 'Saved' : 'Save'}
                            </Button>
                            <Link
                              to={`/app/discover/${rec.career_id}`}
                              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                            >
                              Details
                            </Link>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          className="w-full"
                          disabled={generatingRoadmapId === rec.career_id}
                          onClick={() => handleSelectAndBuildRoadmap(rec.career_id)}
                        >
                          <Map className="w-3.5 h-3.5" />
                          {generatingRoadmapId === rec.career_id
                            ? 'Building Roadmap...'
                            : 'Select & Build Roadmap'}
                        </Button>
                      </div>
                    </Panel>
                  );
                })}
              </div>
            </div>

            {/* Side-by-Side Comparison */}
            {comparedCareers.length >= 2 && (
              <Panel className="space-y-3 overflow-x-auto">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#527C70]" />
                  <h2 className="text-base font-semibold text-[#172C43]">
                    Side-by-Side Career Comparison
                  </h2>
                </div>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E1E5E2] text-[#4A6075]">
                      <th className="py-2 pr-4 font-semibold">Criteria</th>
                      {comparedCareers.map((c) => (
                        <th key={c.career_id} className="py-2 px-3 font-semibold text-[#172C43]">
                          {c.role_name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E5E2]">
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#4A6075]">Alignment</td>
                      {comparedCareers.map((c) => (
                        <td key={c.career_id} className="py-2.5 px-3 font-semibold text-[#527C70]">
                          {c.compatibility_pct}%
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#4A6075]">Matching Skills</td>
                      {comparedCareers.map((c) => (
                        <td key={c.career_id} className="py-2.5 px-3">
                          {c.matching_skills.join(', ') || 'None yet'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#4A6075]">Skills to Learn</td>
                      {comparedCareers.map((c) => (
                        <td key={c.career_id} className="py-2.5 px-3">
                          {c.missing_skills.join(', ')}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium text-[#4A6075]">Progression</td>
                      {comparedCareers.map((c) => (
                        <td key={c.career_id} className="py-2.5 px-3">
                          {c.career_progression.join(' → ')}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </Panel>
            )}

            {/* Alternative Career Paths */}
            {assessment.alternative_recommendations.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-[#172C43]">
                  Alternative & Adjacent Career Pathways
                </h2>
                <div className="grid md:grid-cols-2 gap-4">
                  {assessment.alternative_recommendations.map((alt) => (
                    <Panel key={alt.career_id} className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-[#527C70] font-medium">{alt.industry}</p>
                          <h3 className="text-sm font-semibold text-[#172C43]">{alt.role_name}</h3>
                        </div>
                        <Badge tone="neutral">{alt.compatibility_pct}% alignment</Badge>
                      </div>
                      <p className="text-xs text-[#4A6075] leading-relaxed">{alt.explanation}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E1E5E2]">
                        <Link
                          to={`/app/discover/${alt.career_id}`}
                          className="text-xs font-medium text-[#527C70] hover:underline"
                        >
                          Inspect requirements →
                        </Link>
                        <div className="flex gap-2">
                          <label className="inline-flex items-center gap-1 text-xs text-[#263F58] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={compareIds.includes(alt.career_id)}
                              onChange={() => handleToggleCompare(alt.career_id)}
                            />
                            Compare
                          </label>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={generatingRoadmapId === alt.career_id}
                            onClick={() => handleSelectAndBuildRoadmap(alt.career_id)}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Build Roadmap
                          </Button>
                        </div>
                      </div>
                    </Panel>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
