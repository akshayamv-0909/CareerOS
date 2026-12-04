import crypto from 'crypto';
import { getActiveLLMProvider } from '../ai/llm.factory.js';
import { runToolAugmentedChat } from '../ai/llm.service.js';
import { CAREEROS_TOOL_REGISTRY, MUTATING_TOOL_NAMES } from '../ai/tool-registry.js';
import { buildRoadmapForCareer } from './careerEngine.js';
import { computeCentralizedProgress } from './progressEngine.js';
import { isDemoUid, store } from './store.js';
import type {
  AgentContextPayload,
  AgentMessage,
  AgentPendingAction,
} from '../../../shared/types.js';

export const AGENT_TOOL_DECLARATIONS = CAREEROS_TOOL_REGISTRY.map((t) => {
  const hasProps = Object.keys(t.parameters.properties || {}).length > 0;
  return hasProps
    ? { name: t.name, description: t.description, parameters: t.parameters }
    : { name: t.name, description: t.description };
});

function normalize(val: string): string {
  return val.trim().toLowerCase();
}

export async function executeReadTool(
  toolName: string,
  args: Record<string, unknown>,
  uid: string
): Promise<unknown> {
  const [bundle, catalog] = await Promise.all([store.getUserBundle(uid), store.getCatalog()]);
  const studentSkills = new Set(
    [...bundle.profile.technical_skills, ...bundle.profile.non_technical_skills].map(normalize)
  );

  switch (toolName) {
    case 'getStudentProfile': {
      const summary = computeCentralizedProgress(bundle, catalog);
      const nextMilestone = bundle.roadmap?.milestones.find((m) => !m.completed) || null;
      const nextTask =
        nextMilestone?.tasks?.find((t) => t.status !== 'completed') || null;
      return {
        profile: bundle.profile,
        target_career_id: bundle.profile.target_career_id,
        overall_readiness_pct: summary.overall_readiness_pct,
        assessment_clarity: bundle.assessment?.answers.career_clarity || null,
        roadmap_progress: bundle.roadmap
          ? {
              career_name: bundle.roadmap.career_name,
              completed: summary.milestones_completed,
              total: summary.milestones_total,
              learning_pace: bundle.roadmap.learning_pace || bundle.profile.learning_pace || 'balanced',
              next_milestone: nextMilestone
                ? {
                    id: nextMilestone.id,
                    week: nextMilestone.week,
                    title: nextMilestone.title,
                    due_date: nextMilestone.due_date || null,
                    next_task: nextTask,
                  }
                : null,
            }
          : null,
        skills_completed: summary.skills_completed,
        skills_remaining: summary.skills_remaining,
        upcoming_and_overdue_alerts: summary.alerts.slice(0, 6),
        earned_achievements: summary.achievements.filter((a) => a.earned).map((a) => a.title),
        weekly_plan: summary.weekly_plan,
        applications_count: bundle.applications.length,
        applications: bundle.applications,
        saved_opportunities_count: bundle.savedOpportunityIds.length,
      };
    }

    case 'getCareerRequirements': {
      const q = normalize(String(args.career_id || bundle.profile.target_career_id || ''));
      const career =
        catalog.careers.find(
          (c) => normalize(c.career_id) === q || normalize(c.role_name).includes(q)
        ) || catalog.careers[0];
      return career || { error: 'Career not found' };
    }

    case 'analyseSkillGap': {
      const q = normalize(String(args.career_id || bundle.profile.target_career_id || 'ai-ml-engineer'));
      const career =
        catalog.careers.find(
          (c) => normalize(c.career_id) === q || normalize(c.role_name).includes(q)
        ) || catalog.careers[0];
      const matching = career.required_skills.filter((s) => studentSkills.has(normalize(s)));
      const missing = career.required_skills.filter((s) => !studentSkills.has(normalize(s)));
      return {
        career_id: career.career_id,
        role_name: career.role_name,
        matching_skills: matching,
        missing_skills: missing,
        readiness_pct: Math.round((matching.length / Math.max(1, career.required_skills.length)) * 100),
      };
    }

    case 'searchCourses': {
      const skillQ = normalize(String(args.skill || ''));
      const matches = skillQ
        ? catalog.courses.filter(
            (c) =>
              c.related_skills.some((s) => normalize(s).includes(skillQ)) ||
              normalize(c.course_name).includes(skillQ)
          )
        : catalog.courses;
      return { courses: matches.slice(0, 5) };
    }

    case 'recommendProjects': {
      const cId = normalize(String(args.career_id || bundle.profile.target_career_id || ''));
      const matches = cId
        ? catalog.projects.filter((p) => p.related_careers.some((rc) => normalize(rc) === cId))
        : catalog.projects;
      return {
        projects: (matches.length ? matches : catalog.projects).slice(0, 4),
        student_project_progress: bundle.projectProgress,
      };
    }

    case 'searchOpportunities': {
      const q = normalize(String(args.query || ''));
      const onlyOpen = args.only_open !== false;
      const allowSamples = isDemoUid(uid);
      const matches = catalog.opportunities.filter((o) => {
        if (!allowSamples && o.record_type === 'sample_demo') return false;
        if (onlyOpen && o.status !== 'open') return false;
        if (!q) return true;
        return (
          normalize(o.name).includes(q) ||
          normalize(o.domain).includes(q) ||
          o.required_skills.some((s) => normalize(s).includes(q))
        );
      });
      return { opportunities: matches.slice(0, 5) };
    }

    case 'analyseResume':
      return {
        latest_resume: bundle.resumes[0] || null,
        note: bundle.resumes[0]
          ? 'Loaded latest stored resume analysis.'
          : 'No resume uploaded yet. Ask student to upload a PDF in Professional Identity.',
      };

    case 'matchJobs': {
      const jobId = normalize(String(args.job_id || ''));
      const allowSamples = isDemoUid(uid);
      const visibleJobs = allowSamples
        ? catalog.jobs
        : catalog.jobs.filter((j) => j.record_type !== 'sample_demo');
      const targetJobs = jobId
        ? visibleJobs.filter((j) => normalize(j.job_id) === jobId)
        : visibleJobs;
      return {
        jobs: targetJobs.map((j) => {
          const matching = j.required_skills.filter((s) => studentSkills.has(normalize(s)));
          const missing = j.required_skills.filter((s) => !studentSkills.has(normalize(s)));
          return {
            job_id: j.job_id,
            role: j.role,
            company: j.company,
            type: j.type,
            eligibility: j.eligibility,
            record_type: j.record_type,
            matching_skills: matching,
            missing_skills: missing,
            match_pct: Math.round((matching.length / Math.max(1, j.required_skills.length)) * 100),
          };
        }),
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

export async function confirmAgentAction(
  uid: string,
  action: AgentPendingAction
): Promise<{ message: string; updated: boolean }> {
  const [bundle, catalog] = await Promise.all([store.getUserBundle(uid), store.getCatalog()]);

  if (action.tool_name === 'generateRoadmap') {
    const careerId = String(action.args.career_id || bundle.profile.target_career_id || '');
    const career = catalog.careers.find((c) => c.career_id === careerId);
    if (!career) throw new Error('Target career not found in dataset.');
    const roadmap = buildRoadmapForCareer(career, bundle.profile, catalog.courses, catalog.projects, {
      assessment: bundle.assessment,
      existingProgress: bundle.learningProgress,
    });
    await store.saveRoadmap(uid, roadmap);
    return {
      updated: true,
      message: `Confirmed and saved new roadmap for ${career.role_name} (${roadmap.milestones.length} phases).`,
    };
  }

  if (action.tool_name === 'updateProgress') {
    const milestoneId = String(action.args.milestone_id || '');
    const completed = Boolean(action.args.completed);
    const updated = await store.updateRoadmap(uid, { milestoneId, completed });
    const ms = updated.milestones.find((m) => m.id === milestoneId);
    return {
      updated: true,
      message: `Updated milestone "${ms?.title || milestoneId}" to ${completed ? 'completed' : 'in progress'}.`,
    };
  }

  if (action.tool_name === 'generateWeeklyPlan') {
    const focusSkill = String(action.args.focus_skill || '');
    const nextMs = bundle.roadmap?.milestones.find((m) => !m.completed);
    const items = [
      {
        id: `wp-${crypto.randomUUID().slice(0, 6)}`,
        title: focusSkill
          ? `Complete core module & practice exercises for ${focusSkill}`
          : `Advance ${nextMs?.title || 'core skill fundamentals'}`,
        skill: focusSkill || nextMs?.skills[0] || 'Core Fundamentals',
        done: false,
      },
      {
        id: `wp-${crypto.randomUUID().slice(0, 6)}`,
        title: 'Push documented code progress to GitHub with clear README notes',
        skill: 'Git & GitHub',
        done: false,
      },
      {
        id: `wp-${crypto.randomUUID().slice(0, 6)}`,
        title: 'Review 1 upcoming opportunity or internship eligibility checklist',
        skill: 'Structured Communication',
        done: false,
      },
    ];
    await store.updateLearningProgress(uid, {
      weekly_plan_items: items,
      newActivity: 'Updated weekly career action plan via AI Career Companion',
    });
    return {
      updated: true,
      message: 'Saved 3-task weekly career action plan to Learn & Upskill.',
    };
  }

  throw new Error('Unsupported pending action');
}

export async function runAgentTurn(
  uid: string,
  userMessage: string,
  context: AgentContextPayload,
  history: AgentMessage[] = []
): Promise<AgentMessage> {
  const { provider, configured } = getActiveLLMProvider();
  const toolsUsed: string[] = [];
  let pendingAction: AgentPendingAction | null = null;
  let aiFallbackReason: string | null = null;

  const historyMessages = history
    .slice(-8)
    .filter((m) => Boolean(m.content?.trim()))
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      text: m.content,
    }));

  const outcome = await runToolAugmentedChat({
    userMessage,
    historyMessages,
    context,
    executeTool: async (call) => {
      const name = call.name;
      const args = call.args || {};
      toolsUsed.push(name);

      if (MUTATING_TOOL_NAMES.has(name)) {
        pendingAction = {
          action_id: `act-${crypto.randomUUID().slice(0, 8)}`,
          tool_name: name as AgentPendingAction['tool_name'],
          args,
          summary:
            name === 'generateRoadmap'
              ? `Generate and save a new roadmap for "${args.career_id}"`
              : name === 'updateProgress'
              ? `Mark milestone "${args.milestone_id}" as ${args.completed ? 'completed' : 'incomplete'}`
              : `Create a 3-task weekly career action plan${args.focus_skill ? ` focusing on ${args.focus_skill}` : ''}`,
          status: 'pending',
        };
        return {
          status: 'awaiting_user_confirmation',
          summary: pendingAction.summary,
        };
      }

      return executeReadTool(name, args, uid);
    },
  });

  if (outcome.ok && outcome.providerUsed) {
    return {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: outcome.reply,
      tools_used: Array.from(new Set([...toolsUsed, ...outcome.toolsUsed])),
      pending_action: pendingAction,
      context,
      mode: outcome.providerUsed,
      provider: outcome.providerUsed,
      model: outcome.modelUsed || undefined,
      timestamp: new Date().toISOString(),
    };
  }

  if (configured && outcome.error) {
    const label =
      provider.id === 'openai' ? 'OpenAI' : provider.id === 'gemini' ? 'Gemini' : 'Compatible LLM';
    console.warn(`${label} agent fallback:`, outcome.error);
    aiFallbackReason = /429|quota|rate[- ]limit|resource_exhausted/i.test(outcome.error)
      ? `Note: Live ${label} API rate limit reached; showing dataset-grounded deterministic guidance.`
      : `Note: Live ${label} API call failed (${outcome.error}); showing dataset-grounded deterministic guidance.`;
  }

  // Transparent Deterministic Demo Tool Router (when LLM key is unset or live AI call fails)
  const q = userMessage.toLowerCase();
  const profileData = (await executeReadTool('getStudentProfile', {}, uid)) as any;
  toolsUsed.push('getStudentProfile');
  const lines: string[] = [];
  if (aiFallbackReason) {
    lines.push(aiFallbackReason);
  }

  if (context.selectedRecord?.kind === 'job') {
    const jobRes = (await executeReadTool('matchJobs', { job_id: context.selectedRecord.id }, uid)) as any;
    toolsUsed.push('matchJobs');
    const j = jobRes.jobs?.[0];
    if (j) {
      lines.push(
        `Analysing selected role **${j.role}** at **${j.company}** (${j.record_type === 'sample_demo' ? 'Sample Demo Record' : 'Verified Record'}):`
      );
      lines.push(`- **Skill Match:** ${j.match_pct}% (${j.matching_skills.join(', ') || 'None yet'})`);
      lines.push(`- **Missing Skills:** ${j.missing_skills.join(', ') || 'All listed skills covered'}`);
      lines.push(`- **Eligibility:** ${j.eligibility}`);
      if (j.missing_skills.length > 0) {
        const courseRes = (await executeReadTool('searchCourses', { skill: j.missing_skills[0] }, uid)) as any;
        toolsUsed.push('searchCourses');
        if (courseRes.courses?.length) {
          lines.push(
            `- **Suggested Next Resource:** ${courseRes.courses[0].course_name} (${courseRes.courses[0].provider})`
          );
        }
      }
    }
  } else if (context.selectedRecord?.kind === 'opportunity') {
    const oppRes = (await executeReadTool('searchOpportunities', { query: context.selectedRecord.title, only_open: false }, uid)) as any;
    toolsUsed.push('searchOpportunities');
    const o = oppRes.opportunities?.[0];
    if (o) {
      lines.push(`Reviewing selected opportunity **${o.name}** (${o.status.toUpperCase()}, deadline ${o.deadline}):`);
      lines.push(`- **Eligibility:** ${o.eligibility}`);
      lines.push(`- **Required Skills:** ${o.required_skills.join(', ')}`);
      lines.push(`- **Provenance:** ${o.record_type === 'verified_live' ? 'Verified Listing' : 'Sample Demo Record'} (${o.source})`);
    }
  } else if (q.includes('weekly') || q.includes('plan')) {
    const gap = (await executeReadTool('analyseSkillGap', {}, uid)) as any;
    toolsUsed.push('analyseSkillGap');
    const focus = gap.missing_skills?.[0] || gap.matching_skills?.[0] || 'Core Skills';
    pendingAction = {
      action_id: `act-${crypto.randomUUID().slice(0, 8)}`,
      tool_name: 'generateWeeklyPlan',
      args: { focus_skill: focus },
      summary: `Create a 3-task weekly action plan focusing on "${focus}"`,
      status: 'pending',
    };
    lines.push(
      `Based on your profile and ${gap.role_name} skill gap (${gap.readiness_pct}% ready), your top priority skill is **${focus}**.`
    );
    lines.push('Confirm below if you would like me to save a 3-task weekly plan into Learn & Upskill.');
  } else if (q.includes('roadmap') && (q.includes('create') || q.includes('generate') || q.includes('switch'))) {
    const targetId =
      context.selectedRecord?.kind === 'career'
        ? context.selectedRecord.id
        : profileData.target_career_id || 'ai-ml-engineer';
    pendingAction = {
      action_id: `act-${crypto.randomUUID().slice(0, 8)}`,
      tool_name: 'generateRoadmap',
      args: { career_id: targetId },
      summary: `Generate and save a career roadmap for "${targetId}"`,
      status: 'pending',
    };
    lines.push(`I can build an updated milestone roadmap for **${targetId}** tailored to your existing skills.`);
  } else if (q.includes('resume')) {
    const resData = (await executeReadTool('analyseResume', {}, uid)) as any;
    toolsUsed.push('analyseResume');
    if (resData.latest_resume) {
      lines.push(`Latest Resume Analysis (**${resData.latest_resume.filename}** for ${resData.latest_resume.target_role}):`);
      lines.push(`- **Extracted Skills:** ${resData.latest_resume.extracted_skills.join(', ')}`);
      lines.push(`- **Key Gaps:** ${resData.latest_resume.missing_information.join(' | ')}`);
    } else {
      lines.push('No resume analysis is saved yet. Upload a PDF resume under **Career Launch → Professional Identity**.');
    }
  } else if (q.includes('opportunit') || q.includes('hackathon')) {
    const oppRes = (await executeReadTool('searchOpportunities', { only_open: true }, uid)) as any;
    toolsUsed.push('searchOpportunities');
    lines.push(`Found ${oppRes.opportunities.length} open opportunities in the database:`);
    for (const o of oppRes.opportunities.slice(0, 3)) {
      lines.push(`- **${o.name}** (${o.type}, deadline ${o.deadline}) [${o.record_type}]`);
    }
  } else if (q.includes('job') || q.includes('intern')) {
    const jobRes = (await executeReadTool('matchJobs', {}, uid)) as any;
    toolsUsed.push('matchJobs');
    lines.push('Here is how current job/internship records compare against your profile:');
    for (const j of jobRes.jobs.slice(0, 3)) {
      lines.push(`- **${j.role}** (${j.company}) — ${j.match_pct}% skill match; missing: ${j.missing_skills.join(', ') || 'None'}`);
    }
  } else {
    const gap = (await executeReadTool('analyseSkillGap', {}, uid)) as any;
    const nextMs = profileData.roadmap_progress?.next_milestone;
    const alerts = (profileData.upcoming_and_overdue_alerts || []) as Array<{
      kind: string;
      title: string;
      message: string;
      due_date?: string;
    }>;

    if (q.includes('deadline') || q.includes('approaching') || q.includes('due') || q.includes('behind') || q.includes('delay') || q.includes('track')) {
      toolsUsed.push('analyseSkillGap');
      const overdueAlerts = alerts.filter((a) => a.kind === 'overdue' || a.kind === 'delay');
      const upcomingAlerts = alerts.filter((a) => a.kind !== 'overdue' && a.kind !== 'achievement');
      lines.push(
        `**Career Track Status — ${gap.role_name}** (${profileData.overall_readiness_pct ?? gap.readiness_pct}% overall readiness · ${profileData.roadmap_progress?.completed || 0}/${profileData.roadmap_progress?.total || 0} phases completed):`
      );
      if (overdueAlerts.length > 0) {
        lines.push(`- **Falling Behind (${overdueAlerts.length} overdue item(s)):** ${overdueAlerts.map((a) => a.message).join(' ')}`);
      } else {
        lines.push('- **Schedule Status:** You have **0 overdue milestones** right now.');
      }
      if (upcomingAlerts.length > 0) {
        lines.push('- **Approaching Deadlines & Priorities:**');
        for (const a of upcomingAlerts.slice(0, 3)) {
          lines.push(`  - ${a.title}: ${a.message}`);
        }
      }
      if (gap.missing_skills?.length) {
        lines.push(`- **Missing Skills to Close Next:** ${gap.missing_skills.join(', ')}`);
      }
    } else if (q.includes('today') || q.includes('next') || q.includes('milestone')) {
      const courses = (await executeReadTool('searchCourses', { skill: gap.missing_skills?.[0] || '' }, uid)) as any;
      const projects = (await executeReadTool('recommendProjects', {}, uid)) as any;
      toolsUsed.push('analyseSkillGap', 'searchCourses', 'recommendProjects');

      lines.push(
        `Here is your connected priority plan from **${context.activeModule}** for **${gap.role_name}** (${profileData.overall_readiness_pct ?? gap.readiness_pct}% readiness):`
      );
      if (nextMs) {
        lines.push(`- **Next Roadmap Milestone:** ${nextMs.week} — **${nextMs.title}**${nextMs.due_date ? ` (Due ${nextMs.due_date})` : ''}`);
        if (nextMs.next_task) {
          lines.push(`- **Do Today:** ${nextMs.next_task.title} — ${nextMs.next_task.what_to_do}`);
        }
      } else {
        lines.push('- **Roadmap:** Generate or select your career roadmap in Discover Careers / My Roadmap.');
      }
      lines.push(`- **Missing Skills:** ${gap.missing_skills.join(', ') || 'None — all target skills covered'}`);
      if (courses.courses?.length) {
        lines.push(`- **Next Recommended Course:** ${courses.courses[0].course_name} (${courses.courses[0].provider})`);
      }
      if (projects.projects?.length) {
        lines.push(`- **Suggested Project:** ${projects.projects[0].title} (${projects.projects[0].difficulty})`);
      }
      if (alerts.length > 0) {
        lines.push(`- **Active Alert:** ${alerts[0].message}`);
      }
    } else {
      const courses = (await executeReadTool('searchCourses', { skill: gap.missing_skills?.[0] || '' }, uid)) as any;
      const projects = (await executeReadTool('recommendProjects', {}, uid)) as any;
      toolsUsed.push('analyseSkillGap', 'searchCourses', 'recommendProjects');

      lines.push(
        `Here is your grounded guidance from **${context.activeModule}** for **${gap.role_name}** (${profileData.overall_readiness_pct ?? gap.readiness_pct}% readiness):`
      );
      lines.push(`- **Matched Skills:** ${gap.matching_skills.join(', ') || 'None listed yet'}`);
      lines.push(`- **Missing Skills:** ${gap.missing_skills.join(', ') || 'None — focus on portfolio depth'}`);
      if (nextMs) {
        lines.push(`- **Active Milestone:** ${nextMs.week}: ${nextMs.title}`);
      }
      if (courses.courses?.length) {
        lines.push(`- **Recommended Course:** ${courses.courses[0].course_name} (${courses.courses[0].provider})`);
      }
      if (projects.projects?.length) {
        lines.push(`- **Suggested Project:** ${projects.projects[0].title} (${projects.projects[0].difficulty})`);
      }
    }
  }

  return {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    content: lines.join('\n'),
    tools_used: Array.from(new Set(toolsUsed)),
    pending_action: pendingAction,
    context,
    mode: 'demo_tool_router',
    timestamp: new Date().toISOString(),
  };
}
