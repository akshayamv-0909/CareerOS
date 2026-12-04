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
    const { env } = await import('../config/env.js');
    const geminiMod = await import('../services/gemini.js');
    const prevProvider = env.llmProvider;
    const prevGemKey = env.geminiApiKey;
    env.llmProvider = 'gemini';
    env.geminiApiKey = 'AIzaSyTestE2ERateLimit00000000000';
    geminiMod.setGeminiTestClient({
      models: {
        generateContent: vi.fn().mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED quota exceeded')),
      },
    } as any);

    try {
      const msg = await runAgentTurn('demo-student-ananya', 'What should I focus on next?', {
        activeModule: 'overview',
        selectedRecord: null,
      });

      expect(msg.role).toBe('assistant');
      expect(msg.mode).toBe('demo_tool_router');
      expect(msg.content).toMatch(/rate limit/i);
      expect(msg.tools_used?.length).toBeGreaterThanOrEqual(1);
    } finally {
      geminiMod.setGeminiTestClient(undefined);
      env.llmProvider = prevProvider;
      env.geminiApiKey = prevGemKey;
    }
  });

  it('executes connected CareerOS ecosystem scenarios A-H for Full-Stack Developer across all 8 blocks', async () => {
    const email = `fullstack_${Date.now()}@ace.edu.in`;
    const password = 'ConnectedPassword1!';
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email, password, display_name: 'FullStack Student' });
    expect(reg.status).toBe(201);
    const token = reg.body.token as string;

    // Scenario A: Discover assessment -> Select Full-Stack Developer -> 6-phase personalized roadmap
    const assess = await request(app)
      .post('/api/discover/assessment')
      .set('Authorization', `Bearer ${token}`)
      .send({
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '3rd Year',
        favourite_subjects: ['Web Technologies', 'Database Management'],
        interests: ['Building Software', 'Product Design'],
        strengths: ['Building Prototypes', 'System Thinking'],
        technical_skills: ['JavaScript', 'Git & GitHub'],
        non_technical_skills: ['Structured Communication'],
        work_preference: 'Collaborative product engineering team',
        career_clarity: 'focused',
        aspirations: 'Become a Full-Stack Web Developer',
        weekly_study_hours: 10,
        learning_pace: 'balanced',
      });
    expect(assess.status).toBe(201);

    const selectGoal = await request(app)
      .post('/api/discover/select-goal')
      .set('Authorization', `Bearer ${token}`)
      .send({ career_id: 'fullstack-developer', learning_pace: 'balanced', weekly_study_hours: 10 });
    expect(selectGoal.status).toBe(201);
    expect(selectGoal.body.targetCareer.career_id).toBe('fullstack-developer');
    expect(selectGoal.body.roadmap.milestones).toHaveLength(6);
    expect(selectGoal.body.roadmap.milestones[1].skills).toContain('React');
    expect(selectGoal.body.roadmap.milestones[1].tasks.length).toBeGreaterThanOrEqual(3);

    // Scenario B: Learn & Upskill -> career-relevant React course completion syncs skill & roadmap task
    const learnRes = await request(app)
      .get('/api/learn')
      .set('Authorization', `Bearer ${token}`);
    expect(learnRes.status).toBe(200);
    expect(learnRes.body.courses.some((c: { course_id: string }) => c.course_id === 'react-official-learn')).toBe(true);
    expect(learnRes.body.skillBreakdown.length).toBeGreaterThanOrEqual(6);

    const completeCourse = await request(app)
      .post('/api/learn/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({ course_id: 'react-official-learn' });
    expect(completeCourse.status).toBe(200);
    expect(completeCourse.body.learningProgress.completed_course_ids).toContain('react-official-learn');
    const reactTask = completeCourse.body.roadmap.milestones[1].tasks.find(
      (t: { linked_course_id?: string }) => t.linked_course_id === 'react-official-learn'
    );
    expect(reactTask?.status).toBe('completed');

    // Scenario C: Build & Showcase -> enforce completion criteria, then verify GitHub deliverable unlocks achievement
    const buildRes = await request(app)
      .get('/api/build')
      .set('Authorization', `Bearer ${token}`);
    const fsProject = buildRes.body.projects.find((p: { career_match: boolean }) => p.career_match);
    expect(fsProject).toBeTruthy();

    const prematureComplete = await request(app)
      .post('/api/build/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ project_id: fsProject.project_id, status: 'completed' });
    expect(prematureComplete.status).toBe(400);

    const validComplete = await request(app)
      .post('/api/build/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({
        project_id: fsProject.project_id,
        status: 'completed',
        github_repo_url: 'https://github.com/fullstack-student/portfolio',
        live_url: 'https://fullstack-student.onrender.com',
        completed_steps: [0, 1, 2],
      });
    expect(validComplete.status).toBe(200);

    // Scenario D: Professional Identity -> connected guidance + toggle presentation checklist
    const identityRes = await request(app)
      .get('/api/identity')
      .set('Authorization', `Bearer ${token}`);
    expect(identityRes.status).toBe(200);
    expect(identityRes.body.identityGuidance.completedProjects.length).toBeGreaterThanOrEqual(1);
    expect(identityRes.body.identityGuidance.mockInterviewQuestions.length).toBeGreaterThanOrEqual(3);

    const checklistToggle = await request(app)
      .post('/api/identity/checklist')
      .set('Authorization', `Bearer ${token}`)
      .send({ item_id: 'id-mock-interview' });
    expect(checklistToggle.status).toBe(200);
    expect(checklistToggle.body.identity_checklist).toContain('id-mock-interview');

    // Scenario E: Opportunities & Internships/Jobs connected to Roadmap
    const oppsRes = await request(app)
      .get('/api/opportunities?status=open')
      .set('Authorization', `Bearer ${token}`);
    const openOpp = oppsRes.body.opportunities[0];
    const oppConnect = await request(app)
      .post('/api/opportunities/connect-roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({ opportunity_id: openOpp.opportunity_id });
    expect(oppConnect.status).toBe(201);

    const jobsRes = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${token}`);
    const matchedJob = jobsRes.body.jobs[0];
    expect(matchedJob.why_it_matches).toBeTruthy();

    const appCreate = await request(app)
      .post('/api/jobs/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        job_id: matchedJob.job_id,
        role: matchedJob.role,
        company: matchedJob.company,
        status: 'Applied',
        notes: 'Submitted via company portal',
        deadline: new Date().toISOString().slice(0, 10),
      });
    expect(appCreate.status).toBe(201);
    const createdAppId = appCreate.body.applications[0].application_id as string;

    const prepConnect = await request(app)
      .post(`/api/jobs/applications/${createdAppId}/connect-prep`)
      .set('Authorization', `Bearer ${token}`);
    expect(prepConnect.status).toBe(201);

    // Scenario G: Deadline Alerts (due today, upcoming, overdue) + Reschedule Confirmation preserving original_due_date
    const ms0 = selectGoal.body.roadmap.milestones[0];
    const task0 = ms0.tasks[0];

    // Reject reschedule without explicit confirmation
    const unconfirmedResched = await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({ milestoneId: ms0.id, taskId: task0.id, rescheduleDueDate: '2025-01-15' });
    expect(unconfirmedResched.status).toBe(400);

    // Move task0 into overdue state to verify overdue & delay alerts
    const pastDate = '2024-02-01';
    const confirmedOverdue = await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({
        milestoneId: ms0.id,
        taskId: task0.id,
        rescheduleDueDate: pastDate,
        confirmReschedule: true,
      });
    expect(confirmedOverdue.status).toBe(200);
    const updatedTask0 = confirmedOverdue.body.roadmap.milestones[0].tasks[0];
    expect(updatedTask0.due_date).toBe(pastDate);
    expect(updatedTask0.original_due_date).toBeTruthy();

    // Also add an upcoming (+1 day) and due-today task
    const todayIso = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({
        milestoneId: ms0.id,
        taskId: ms0.tasks[1].id,
        rescheduleDueDate: tomorrow,
        confirmReschedule: true,
      });
    await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({
        milestoneId: ms0.id,
        taskId: ms0.tasks[2].id,
        rescheduleDueDate: todayIso,
        confirmReschedule: true,
      });

    const alertsRes = await request(app)
      .get('/api/workspace/alerts')
      .set('Authorization', `Bearer ${token}`);
    expect(alertsRes.status).toBe(200);
    const kinds = alertsRes.body.alerts.map((a: { kind: string }) => a.kind);
    expect(kinds).toContain('overdue');
    expect(kinds).toContain('due_today');
    expect(kinds).toContain('application_deadline');
    expect(kinds).toContain('upcoming_deadline');

    const weeklyReview = await request(app)
      .post('/api/learn/weekly-review')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmShift: false });
    expect(weeklyReview.status).toBe(200);
    expect(weeklyReview.body.review.delayed_count).toBeGreaterThanOrEqual(1);

    // Scenario F: AI Agent reads real student milestones, missing skills, deadlines & delays
    const agentRes = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'What deadlines are approaching and why am I falling behind?',
        context: { activeModule: 'roadmap' },
      });
    expect(agentRes.status).toBe(200);
    expect(agentRes.body.reply.content).toMatch(/overdue|falling behind|deadline/i);

    // Scenario H: Logout / re-login persistence + Overview centralized summary & achievements
    const relogin = await request(app).post('/api/auth/login').send({ email, password });
    expect(relogin.status).toBe(200);
    const ov = await request(app)
      .get('/api/workspace/overview')
      .set('Authorization', `Bearer ${relogin.body.token}`);
    expect(ov.status).toBe(200);
    expect(ov.body.summary.overall_readiness_pct).toBeGreaterThan(0);
    expect(ov.body.summary.projects_completed_count).toBe(1);
    expect(ov.body.summary.achievements.some((a: { id: string; earned: boolean }) => a.id === 'ach-build' && a.earned)).toBe(true);
    expect(ov.body.summary.applications_submitted_count).toBe(1);
  });
});
