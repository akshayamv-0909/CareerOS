import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { runAgentTurn } from '../services/agentTools.js';

const app = createApp();
const origGeminiKey = env.geminiApiKey;

afterEach(() => {
  env.geminiApiKey = origGeminiKey;
  vi.restoreAllMocks();
});

describe('CareerOS End-to-End Student Journey & Security Boundaries', () => {
  it('completes realistic student onboarding -> all 8 modules -> AI agent -> logout/re-login', async () => {
    const email = `e2e_${Date.now()}@ace.edu.in`;
    const password = 'E2eStrongPassword1!';

    // 1. Public catalog accessible without login
    const publicRes = await request(app).get('/api/public/careers');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.careers.length).toBeGreaterThanOrEqual(8);

    // 2. Reject invalid registration & wrong login
    const badReg = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: '123', display_name: 'A' });
    expect(badReg.status).toBe(400);

    // 3. Register new student
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email, password, display_name: 'E2E Student' });
    expect(reg.status).toBe(201);
    const studentToken = reg.body.token as string;

    // Wrong password rejected
    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    // 4. Module 1: Discover Careers (invalid input -> 400, valid assessment -> 201 + career detail)
    const badAssess = await request(app)
      .post('/api/discover/assessment')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ academic_background: '' });
    expect(badAssess.status).toBe(400);

    const assess = await request(app)
      .post('/api/discover/assessment')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '3rd Year',
        favourite_subjects: ['Mathematics', 'Computer Science'],
        interests: ['Artificial Intelligence'],
        strengths: ['Analytical Thinking'],
        technical_skills: ['Python', 'SQL'],
        non_technical_skills: ['Technical Writing'],
        work_preference: 'Research',
        career_clarity: 'exploring',
        aspirations: 'Build reliable ML systems',
      });
    expect(assess.status).toBe(201);
    const chosenCareerId = assess.body.assessment.top_recommendations[0].career_id as string;

    const detail = await request(app)
      .get(`/api/discover/careers/${chosenCareerId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.career.career_id).toBe(chosenCareerId);

    // 5. Module 2: Roadmap generate + milestone toggle
    const roadmapGen = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ career_id: chosenCareerId });
    expect(roadmapGen.status).toBe(201);
    const firstMsId = roadmapGen.body.roadmap.milestones[0].id as string;

    const milestoneDone = await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ milestoneId: firstMsId, completed: true });
    expect(milestoneDone.status).toBe(200);
    expect(milestoneDone.body.roadmap.milestones[0].completed).toBe(true);

    // 6. Module 3: Learn & Upskill (skill gap + enroll + daily goal update)
    const learn = await request(app)
      .get('/api/learn')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(learn.status).toBe(200);
    const courseId = learn.body.courses[0].course_id as string;

    const enroll = await request(app)
      .post('/api/learn/enroll')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ course_id: courseId });
    expect(enroll.status).toBe(200);
    expect(enroll.body.learningProgress.enrolled_course_ids).toContain(courseId);

    const goals = await request(app)
      .patch('/api/learn/goals')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ daily_goal_minutes: 60, newTaskTitle: 'Build linear regression notebook', newTaskSkill: 'Machine Learning' });
    expect(goals.status).toBe(200);
    expect(goals.body.learningProgress.daily_goal_minutes).toBe(60);
    expect(goals.body.learningProgress.weekly_plan_items.length).toBeGreaterThanOrEqual(1);

    // 7. Module 4: Build & Showcase (progress + README draft + GitHub URL)
    const build = await request(app)
      .get('/api/build')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(build.status).toBe(200);
    const projId = build.body.projects[0].project_id as string;

    const readme = await request(app)
      .post('/api/build/readme-draft')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ project_id: projId });
    expect(readme.status).toBe(200);
    expect(readme.body.readme).toContain(build.body.projects[0].title);

    const prog = await request(app)
      .post('/api/build/progress')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ project_id: projId, status: 'in_progress', github_repo_url: 'https://github.com/demo/ml-app' });
    expect(prog.status).toBe(200);

    // 8. Module 5: Opportunities (filter open + save toggle)
    const openOpps = await request(app)
      .get('/api/opportunities?status=open')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(openOpps.status).toBe(200);
    expect(openOpps.body.opportunities.every((o: { status: string }) => o.status === 'open')).toBe(true);

    // 9. Module 6: Professional Identity (reject disallowed file extension -> accept text -> validate GitHub URL)
    const badFile = await request(app)
      .post('/api/identity/resume')
      .set('Authorization', `Bearer ${studentToken}`)
      .attach('file', Buffer.from('binary'), 'payload.exe');
    expect(badFile.status).toBe(400);
    expect(badFile.body.error).toMatch(/Only \.pdf, \.txt, or \.md/i);

    const badGithub = await request(app)
      .post('/api/identity/github')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ github_url: 'https://evil.internal/admin' });
    expect(badGithub.status).toBe(400);

    const goodResume = await request(app)
      .post('/api/identity/resume')
      .set('Authorization', `Bearer ${studentToken}`)
      .attach(
        'file',
        Buffer.from('E2E Student, B.Tech CSE, github.com/e2e. Built ML projects using Python, SQL, and Docker achieving 0.92 F1.'),
        'resume.txt'
      );
    expect(goodResume.status).toBe(201);
    expect(goodResume.body.analysis.extracted_skills).toContain('Docker & Containers');
    expect(goodResume.body.analysis.extracted_skills).not.toContain('TypeScript');

    // 10. Module 7 & 8: Jobs & Applications (create, invalid status rejected 400, valid PATCH, cross-student isolation)
    const jobsRes = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${studentToken}`);
    const job = jobsRes.body.jobs[0];

    const appCreate = await request(app)
      .post('/api/jobs/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ job_id: job.job_id, role: job.role, company: job.company, status: 'Saved' });
    expect(appCreate.status).toBe(201);
    const appId = appCreate.body.applications[0].application_id as string;

    const badStatusPatch = await request(app)
      .patch(`/api/jobs/applications/${appId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'HackedStatus' });
    expect(badStatusPatch.status).toBe(400);

    const goodPatch = await request(app)
      .patch(`/api/jobs/applications/${appId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ status: 'Interview', notes: 'Technical round scheduled' });
    expect(goodPatch.status).toBe(200);
    expect(goodPatch.body.applications[0].status).toBe('Interview');

    // Second student cannot read/modify first student's application
    const reg2 = await request(app)
      .post('/api/auth/register')
      .send({ email: `other_${Date.now()}@ace.edu.in`, password, display_name: 'Other Student' });
    const otherPatch = await request(app)
      .patch(`/api/jobs/applications/${appId}`)
      .set('Authorization', `Bearer ${reg2.body.token}`)
      .send({ status: 'Rejected' });
    expect(otherPatch.status).toBe(404);

    // 11. Central AI Companion & honest non-fabrication
    const agentOpp = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        message: 'Which open opportunities fit me?',
        context: { activeModule: 'opportunities' },
      });
    expect(agentOpp.status).toBe(200);
    expect(agentOpp.body.reply.tools_used).toContain('searchOpportunities');
    expect(agentOpp.body.reply.content).not.toMatch(/guaranteed/i);

    // 12. Re-login verifies full persisted state
    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password });
    expect(relogin.status).toBe(200);

    const overview = await request(app)
      .get('/api/workspace/overview')
      .set('Authorization', `Bearer ${relogin.body.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.roadmap.milestones[0].completed).toBe(true);
    expect(overview.body.learningProgress.daily_goal_minutes).toBe(60);
    expect(overview.body.applications[0].status).toBe('Interview');
    expect(overview.body.resumesCount).toBe(1);
  });

  it('discloses Gemini API rate-limit or outage cleanly during runAgentTurn without crashing', async () => {
    const geminiMod = await import('../services/gemini.js');
    vi.spyOn(geminiMod, 'getGeminiClient').mockReturnValue({
      models: {
        generateContent: vi.fn().mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED quota exceeded')),
      },
    } as any);

    const msg = await runAgentTurn('demo-student-ananya', 'What should I focus on next?', {
      activeModule: 'overview',
      selectedRecord: null,
    });

    expect(msg.role).toBe('assistant');
    expect(msg.mode).toBe('demo_tool_router');
    expect(msg.content).toMatch(/rate limit/i);
    expect(msg.tools_used?.length).toBeGreaterThanOrEqual(1);
  });
});
