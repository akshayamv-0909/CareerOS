import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderGit2,
  Info,
  Linkedin,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAgentModule } from '../../context/AgentContext';
import {
  Badge,
  Button,
  Input,
  PageHeader,
  Panel,
  Select,
  Textarea,
} from '../../components/ui/Primitives';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/States';
import type { CareerRecord, ResumeAnalysisRecord, StudentProfile } from '@shared/types';

interface IdentityGuidance {
  targetCareer: CareerRecord | null;
  completedProjects: { project_id: string; title: string; github_repo_url: string; live_url: string; technologies: string[] }[];
  completedCourses: { course_id: string; course_name: string; provider: string }[];
  checklistItems: { id: string; title: string; detail: string; completed: boolean }[];
  mockInterviewQuestions: { id: string; category: string; question: string; guidance: string }[];
  introTemplate: string;
  readinessPct: number;
}

export function IdentityPage() {
  const [tab, setTab] = useState<'resume' | 'linkedin' | 'github'>('resume');
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [resumes, setResumes] = useState<ResumeAnalysisRecord[]>([]);
  const [careers, setCareers] = useState<CareerRecord[]>([]);
  const [guidance, setGuidance] = useState<IdentityGuidance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Resume form
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState('');
  const [targetCareerId, setTargetCareerId] = useState('');
  const [analysingResume, setAnalysingResume] = useState(false);

  // LinkedIn form
  const [headline, setHeadline] = useState('');
  const [about, setAbout] = useState('');
  const [experience, setExperience] = useState('');
  const [linkedinReview, setLinkedinReview] = useState<any>(null);
  const [reviewingLinkedin, setReviewingLinkedin] = useState(false);

  // GitHub form
  const [githubUrl, setGithubUrl] = useState('');
  const [githubPortfolio, setGithubPortfolio] = useState<any>(null);
  const [checkingGithub, setCheckingGithub] = useState(false);

  useAgentModule(
    'identity',
    resumes[0]
      ? { kind: 'resume', id: resumes[0].resume_id, title: resumes[0].filename }
      : null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        profile: StudentProfile;
        resumes: ResumeAnalysisRecord[];
        careers: CareerRecord[];
        identityGuidance?: IdentityGuidance;
      }>('/api/identity');
      setProfile(res.profile);
      setResumes(res.resumes);
      setCareers(res.careers);
      setGuidance(res.identityGuidance || null);
      setTargetCareerId(res.profile.target_career_id || res.careers[0]?.career_id || '');
      setGithubUrl(res.profile.github_url || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Professional Identity');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAnalyseResume = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalysingResume(true);
    setError(null);
    try {
      const form = new FormData();
      if (resumeFile) form.append('file', resumeFile);
      if (resumeText.trim()) form.append('text', resumeText.trim());
      form.append('target_career_id', targetCareerId);
      const selectedCareer = careers.find((c) => c.career_id === targetCareerId);
      if (selectedCareer) form.append('target_role', selectedCareer.role_name);

      const res = await apiFetch<{ resumes: ResumeAnalysisRecord[] }>('/api/identity/resume', {
        method: 'POST',
        body: form,
      });
      setResumes(res.resumes);
      setResumeFile(null);
      setResumeText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume analysis failed');
    } finally {
      setAnalysingResume(false);
    }
  };

  const handleReviewLinkedIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewingLinkedin(true);
    setError(null);
    try {
      const selectedCareer = careers.find((c) => c.career_id === targetCareerId);
      const res = await apiFetch<{ review: any }>('/api/identity/linkedin', {
        method: 'POST',
        body: JSON.stringify({
          headline,
          about,
          experience,
          target_role: selectedCareer?.role_name || 'Software Engineer',
        }),
      });
      setLinkedinReview(res.review);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'LinkedIn review failed');
    } finally {
      setReviewingLinkedin(false);
    }
  };

  const handleInspectGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingGithub(true);
    setError(null);
    try {
      const res = await apiFetch<{ portfolio: any }>('/api/identity/github', {
        method: 'POST',
        body: JSON.stringify({ github_url: githubUrl }),
      });
      setGithubPortfolio(res.portfolio);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub portfolio check failed');
    } finally {
      setCheckingGithub(false);
    }
  };

  const handleToggleChecklist = async (itemId: string) => {
    const res = await apiFetch<{ identity_checklist: string[] }>('/api/identity/checklist', {
      method: 'POST',
      body: JSON.stringify({ item_id: itemId }),
    });
    setGuidance((prev) =>
      prev
        ? {
            ...prev,
            checklistItems: prev.checklistItems.map((it) =>
              it.id === itemId
                ? { ...it, completed: res.identity_checklist.includes(itemId) }
                : it
            ),
          }
        : null
    );
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  const latest = resumes[0] || null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="3. Career Launch · Professional Identity"
        title="Resume Analyser, LinkedIn & GitHub Portfolio"
        description="Build clear, credible engineering presentation across your resume, LinkedIn profile, and GitHub repositories."
        actions={
          <div className="flex gap-1.5" role="tablist" aria-label="Professional identity sections">
            <Button
              size="sm"
              role="tab"
              aria-selected={tab === 'resume'}
              variant={tab === 'resume' ? 'primary' : 'outline'}
              onClick={() => setTab('resume')}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Resume Analyser
            </Button>
            <Button
              size="sm"
              role="tab"
              aria-selected={tab === 'linkedin'}
              variant={tab === 'linkedin' ? 'primary' : 'outline'}
              onClick={() => setTab('linkedin')}
            >
              <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
              LinkedIn
            </Button>
            <Button
              size="sm"
              role="tab"
              aria-selected={tab === 'github'}
              variant={tab === 'github' ? 'primary' : 'outline'}
              onClick={() => setTab('github')}
            >
              <FolderGit2 className="w-3.5 h-3.5" aria-hidden="true" />
              GitHub
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      {guidance && (
        <div className="grid lg:grid-cols-12 gap-5">
          <Panel className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172C43]">
                Career Presentation Checklist ({guidance.targetCareer?.role_name || 'Target Role'})
              </h2>
              <Badge tone="sage">Readiness {guidance.readinessPct}%</Badge>
            </div>
            <p className="text-[11px] text-[#4A6075]">
              Connected to your {guidance.completedCourses.length} completed course(s) and{' '}
              {guidance.completedProjects.length} completed project(s). CareerOS guides your updates—external LinkedIn/GitHub profiles are never altered automatically.
            </p>
            <div className="space-y-2 text-xs">
              {guidance.checklistItems.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => handleToggleChecklist(item.id)}
                    className="mt-0.5 rounded border-[#CBD2CE]"
                  />
                  <div>
                    <span className={item.completed ? 'line-through text-[#4A6075] font-medium' : 'font-medium text-[#172C43]'}>
                      {item.title}
                    </span>
                    <p className="text-[11px] text-[#4A6075] mt-0.5">{item.detail}</p>
                  </div>
                </label>
              ))}
            </div>
          </Panel>

          <Panel className="lg:col-span-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#172C43]">
              Professional Introduction & Mock Interview Prep
            </h2>
            <div className="p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-xs text-[#263F58]">
              <p className="font-semibold text-[#172C43] mb-1">Tailored 60-Second Intro Draft:</p>
              <p>{guidance.introTemplate}</p>
            </div>
            <div className="space-y-2 text-xs">
              {guidance.mockInterviewQuestions.map((q) => (
                <div key={q.id} className="p-2.5 bg-white border border-[#E1E5E2] rounded space-y-1">
                  <p className="font-semibold text-[#172C43]">[{q.category}] {q.question}</p>
                  <p className="text-[11px] text-[#4A6075]">{q.guidance}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'resume' && (
        <div className="space-y-6">
          <div className="flex items-start gap-2.5 p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs text-[#263F58]">
            <Info className="w-4 h-4 text-[#527C70] mt-0.5 shrink-0" />
            <span>
              <strong>Transparent Readiness Feedback:</strong> CareerOS provides a structural
              checklist and role-specific skill comparison rather than arbitrary scores. It does not
              claim or guarantee passing external ATS systems.
            </span>
          </div>

          <Panel className="space-y-4">
            <h2 className="text-base font-semibold text-[#172C43]">Upload PDF Resume or Paste Text</h2>
            <form onSubmit={handleAnalyseResume} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <Select
                  label="Target Role for Feedback"
                  value={targetCareerId}
                  onChange={(e) => setTargetCareerId(e.target.value)}
                >
                  {careers.map((c) => (
                    <option key={c.career_id} value={c.career_id}>
                      {c.role_name}
                    </option>
                  ))}
                </Select>

                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-[#172C43]">
                    Upload PDF Resume (.pdf)
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.txt"
                    onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-[#263F58] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#E1E5E2] file:text-xs file:font-medium file:bg-[#F5F6F4]"
                  />
                </label>
              </div>

              <Textarea
                label="Or paste resume text directly"
                rows={4}
                placeholder="Paste your education, skills, and project descriptions..."
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
              />

              <Button
                type="submit"
                variant="secondary"
                disabled={analysingResume || (!resumeFile && !resumeText.trim())}
              >
                <Upload className="w-4 h-4" />
                {analysingResume ? 'Extracting & Analysing...' : 'Analyse Resume'}
              </Button>
            </form>
          </Panel>

          {latest && (
            <Panel className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E1E5E2]">
                <div>
                  <p className="text-xs text-[#527C70] font-medium">Latest Analysis</p>
                  <h2 className="text-base font-semibold text-[#172C43]">
                    {latest.filename} — Target: {latest.target_role}
                  </h2>
                </div>
                <Badge tone={latest.generated_by === 'gemini' ? 'sage' : 'neutral'}>
                  {latest.generated_by === 'gemini' ? 'Gemini Reviewed' : 'Rule-Engine Checklist'}
                </Badge>
              </div>

              <div className="grid md:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#172C43]">Readiness Checklist</p>
                  <div className="space-y-2">
                    {latest.readiness_checklist.map((item) => (
                      <div
                        key={item.label}
                        className="p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-xs flex items-start gap-2"
                      >
                        {item.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-[#527C70] shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[#8A5300] shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-medium text-[#172C43]">{item.label}</p>
                          <p className="text-[#4A6075]">{item.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#172C43] mb-1.5">
                      Extracted Technical Skills ({latest.extracted_skills.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {latest.extracted_skills.map((s) => (
                        <Badge key={s} tone="sage">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="font-semibold text-[#172C43] mb-1">Improved Summary Draft</p>
                    <p className="p-3 bg-[#E8F0EB] border border-[#C9DBD1] rounded text-[#172C43] leading-relaxed">
                      {latest.improved_summary}
                    </p>
                  </div>

                  <div>
                    <p className="font-semibold text-[#172C43] mb-1">Missing Info & Project Feedback</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#263F58]">
                      {[...latest.missing_information, ...latest.project_feedback].map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === 'linkedin' && (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
          <Panel>
            <form onSubmit={handleReviewLinkedIn} className="space-y-4">
              <h2 className="text-base font-semibold text-[#172C43]">LinkedIn Profile Assistant</h2>
              <Select
                label="Target Role"
                value={targetCareerId}
                onChange={(e) => setTargetCareerId(e.target.value)}
              >
                {careers.map((c) => (
                  <option key={c.career_id} value={c.career_id}>
                    {c.role_name}
                  </option>
                ))}
              </Select>
              <Input
                label="Current Headline"
                placeholder="e.g. Computer Science Student at ACE Engineering College"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
              <Textarea
                label="Current About Section"
                rows={3}
                placeholder="Paste your LinkedIn About section..."
                value={about}
                onChange={(e) => setAbout(e.target.value)}
              />
              <Textarea
                label="Experience / Project Descriptions"
                rows={3}
                placeholder="Paste an experience or project bullet..."
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={reviewingLinkedin}>
                {reviewingLinkedin ? 'Reviewing...' : 'Generate LinkedIn Suggestions'}
              </Button>
            </form>
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-base font-semibold text-[#172C43]">Suggested Improvements</h2>
            {!linkedinReview ? (
              <p className="text-xs text-[#4A6075]">
                Paste your headline, About, or project bullets on the left to receive structured
                suggestions tailored to your target role.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <Badge tone={linkedinReview.generated_by === 'gemini' ? 'sage' : 'neutral'}>
                  {linkedinReview.generated_by === 'gemini' ? 'Gemini Assisted' : 'Rule-Engine Draft'}
                </Badge>
                <div>
                  <p className="font-semibold text-[#172C43]">Suggested Headline</p>
                  <p className="mt-1 p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded">
                    {linkedinReview.suggested_headline}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#172C43]">Suggested About</p>
                  <p className="mt-1 p-2.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded leading-relaxed">
                    {linkedinReview.suggested_about}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#172C43]">Experience & Project Tips</p>
                  <ul className="list-disc pl-4 mt-1 space-y-1 text-[#263F58]">
                    {linkedinReview.experience_tips?.map((t: string, i: number) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-[#172C43] mb-1">Recommended Skills to Pin</p>
                  <div className="flex flex-wrap gap-1.5">
                    {linkedinReview.recommended_skills?.map((s: string) => (
                      <Badge key={s} tone="sage">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'github' && (
        <Panel className="space-y-4">
          <h2 className="text-base font-semibold text-[#172C43]">GitHub Portfolio Inspector</h2>
          <form onSubmit={handleInspectGithub} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <Input
                label="GitHub Profile URL"
                placeholder="https://github.com/username"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" disabled={checkingGithub || !githubUrl.trim()}>
              {checkingGithub ? 'Checking...' : 'Save & Inspect Repositories'}
            </Button>
          </form>

          {githubPortfolio && (
            <div className="space-y-3 pt-3 border-t border-[#E1E5E2]">
              {!githubPortfolio.fetched_live && githubPortfolio.note && (
                <p className="text-xs text-[#8A5300] bg-[#FEF7E6] p-3 rounded border border-[#F4DFB0]">
                  {githubPortfolio.note}
                </p>
              )}

              {githubPortfolio.repos?.length > 0 ? (
                <div className="grid md:grid-cols-2 gap-3">
                  {githubPortfolio.repos.map((r: any) => (
                    <div key={r.name} className="p-3 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <a
                          href={r.html_url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#172C43] hover:underline inline-flex items-center gap-1"
                        >
                          {r.name}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <Badge tone="neutral">{r.language}</Badge>
                      </div>
                      <p className="text-[#4A6075]">{r.description || 'No description provided.'}</p>
                      <p className="text-[#2D5247]">{r.doc_suggestion}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="list-disc pl-4 text-xs text-[#263F58] space-y-1">
                  {githubPortfolio.checklist?.map((c: string, i: number) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
