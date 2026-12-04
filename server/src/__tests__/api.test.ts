import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { buildContentSecurityPolicy } from '../config/csp.js';

const app = createApp();

describe('CareerOS API integration tests', () => {
  it('exposes health, status, strict CSP & security headers, and public career catalog without auth', async () => {
    const health = await request(app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');

    const csp = String(health.headers['content-security-policy'] || '');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' https://apis.google.com https://www.gstatic.com");
    expect(csp).toContain("style-src 'self' https://fonts.googleapis.com");
    expect(csp).toContain("img-src 'self' data: https://lh3.googleusercontent.com");
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");

    const prodCsp = buildContentSecurityPolicy({
      firebaseProjectId: 'careeros-17ce1',
      includeUpgradeInsecureRequests: true,
    });
    expect(prodCsp).toContain('https://careeros-17ce1.firebaseapp.com');
    expect(prodCsp).toContain('https://careeros-17ce1.web.app');
    expect(prodCsp).toContain('https://identitytoolkit.googleapis.com');
    expect(prodCsp).toContain('https://securetoken.googleapis.com');
    expect(prodCsp).toContain('https://accounts.google.com');

    const status = await request(app).get('/api/status');
    expect(status.status).toBe(200);
    expect(status.body.mode).toBe('demo');

    const careers = await request(app).get('/api/public/careers');
    expect(careers.status).toBe(200);
    expect(careers.body.careers.length).toBeGreaterThanOrEqual(8);
  });

  it('blocks unauthenticated and spoofed workspace requests with 401', async () => {
    const unauth = await request(app).get('/api/workspace/overview');
    expect(unauth.status).toBe(401);

    const spoof = await request(app)
      .get('/api/workspace/overview')
      .set('X-Demo-User-Id', 'arbitrary-spoof-uid');
    expect(spoof.status).toBe(401);
  });

  it('supports Demo Mode populated & fresh workspaces plus demo reset', async () => {
    const resetFresh = await request(app)
      .post('/api/workspace/demo/reset')
      .set('X-Demo-User-Id', 'demo-student-fresh')
      .send({ variant: 'fresh' });
    expect(resetFresh.status).toBe(200);

    const fresh = await request(app)
      .get('/api/workspace/overview')
      .set('X-Demo-User-Id', 'demo-student-fresh');
    expect(fresh.status).toBe(200);
    expect(fresh.body.assessment).toBeNull();

    const reset = await request(app)
      .post('/api/workspace/demo/reset')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({ variant: 'populated' });
    expect(reset.status).toBe(200);
    expect(reset.body.ok).toBe(true);

    const pop = await request(app)
      .get('/api/workspace/overview')
      .set('X-Demo-User-Id', 'demo-student-ananya');
    expect(pop.status).toBe(200);
    expect(pop.body.profile.display_name).toContain('Ananya');
  });

  it('executes full student journey across all 8 modules and persists after re-login', async () => {
    const email = `vitest_${Date.now()}@ace.edu.in`;
    const password = 'Password123!';

    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email, password, display_name: 'Vitest Student' });
    expect(reg.status).toBe(201);
    const token = reg.body.token as string;
    expect(token).toBeTruthy();

    // Profile update + validation error
    const badProfile = await request(app)
      .put('/api/workspace/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ display_name: '' });
    expect(badProfile.status).toBe(400);

    const updProfile = await request(app)
      .put('/api/workspace/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ branch: 'CSE', year_of_study: '3rd Year', technical_skills: ['Python', 'SQL'] });
    expect(updProfile.status).toBe(200);

    // Discover Careers assessment + save
    const assess = await request(app)
      .post('/api/discover/assessment')
      .set('Authorization', `Bearer ${token}`)
      .send({
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '3rd Year',
        favourite_subjects: ['Probability & Statistics'],
        interests: ['Data & Patterns'],
        strengths: ['Analytical Thinking'],
        technical_skills: ['Python', 'SQL'],
        non_technical_skills: [],
        work_preference: 'Data analysis',
        career_clarity: 'undecided',
        aspirations: 'Data Scientist',
      });
    expect(assess.status).toBe(201);
    expect(assess.body.assessment.top_recommendations).toHaveLength(3);

    const targetId = assess.body.assessment.top_recommendations[0].career_id;
    const savedCareer = await request(app)
      .post('/api/discover/save-career')
      .set('Authorization', `Bearer ${token}`)
      .send({ career_id: targetId });
    expect(savedCareer.status).toBe(200);

    // Roadmap generation & milestone completion
    const genRm = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ career_id: targetId });
    expect(genRm.status).toBe(201);
    const msId = genRm.body.roadmap.milestones[0].id;

    const patchRm = await request(app)
      .patch('/api/roadmap')
      .set('Authorization', `Bearer ${token}`)
      .send({ milestoneId: msId, completed: true });
    expect(patchRm.status).toBe(200);
    expect(patchRm.body.roadmap.milestones[0].completed).toBe(true);

    // Learn & Upskill
    const learn = await request(app)
      .get('/api/learn')
      .set('Authorization', `Bearer ${token}`);
    expect(learn.status).toBe(200);
    const courseId = learn.body.courses[0].course_id;
    const compCourse = await request(app)
      .post('/api/learn/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({ course_id: courseId });
    expect(compCourse.body.learningProgress.completed_course_ids).toContain(courseId);

    // Build & Showcase
    const build = await request(app)
      .get('/api/build')
      .set('Authorization', `Bearer ${token}`);
    expect(build.status).toBe(200);
    const projId = build.body.projects[0].project_id;
    const projProg = await request(app)
      .post('/api/build/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({ project_id: projId, status: 'completed', github_repo_url: 'https://github.com/test/repo' });
    expect(projProg.status).toBe(200);

    // Opportunities + Pagination + Bookmark
    const oppsPage = await request(app)
      .get('/api/opportunities?limit=2&offset=0')
      .set('Authorization', `Bearer ${token}`);
    expect(oppsPage.status).toBe(200);
    expect(oppsPage.body.opportunities).toHaveLength(2);
    expect(oppsPage.body.total).toBeGreaterThanOrEqual(5);

    const saveOpp = await request(app)
      .post('/api/opportunities/save')
      .set('Authorization', `Bearer ${token}`)
      .send({ opportunity_id: 'promptwars-intheloop-2026' });
    expect(saveOpp.body.savedOpportunityIds).toContain('promptwars-intheloop-2026');

    // Professional Identity (Resume + LinkedIn)
    const resAnalysis = await request(app)
      .post('/api/identity/resume')
      .set('Authorization', `Bearer ${token}`)
      .field(
        'text',
        'Vitest Student, B.Tech CSE (vitest@ace.edu.in, github.com/vitest). Built ML projects with Python, SQL, and Docker achieving 0.90 F1.'
      )
      .field('target_career_id', targetId);
    expect(resAnalysis.status).toBe(201);
    expect(resAnalysis.body.analysis.extracted_skills).toContain('Docker & Containers');
    expect(resAnalysis.body.analysis.extracted_skills).not.toContain('TypeScript');

    // Jobs & Applications
    const jobsRes = await request(app)
      .get('/api/jobs?limit=2&offset=0')
      .set('Authorization', `Bearer ${token}`);
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.jobs).toHaveLength(2);
    const job = jobsRes.body.jobs[0];

    const appCreate = await request(app)
      .post('/api/jobs/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({ job_id: job.job_id, role: job.role, company: job.company, status: 'Applied' });
    expect(appCreate.status).toBe(201);

    // Central AI Agent (context + confirmation gate)
    const chat = await request(app)
      .post('/api/agent/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Generate a weekly plan for my next skill gap',
        context: { activeModule: 'jobs', selectedRecord: { kind: 'job', id: job.job_id, title: job.role } },
      });
    expect(chat.status).toBe(200);
    expect(chat.body.reply.tools_used.length).toBeGreaterThanOrEqual(1);

    // Admin CSV ingestion validation & duplicate detection
    const csv = [
      'name,type,domain,organisation,description,required_skills,eligibility,location,mode,deadline,official_url,source,verification_status,record_type',
      `Test Event ${Date.now()},hackathon,AI,OrgX,Valid event,Python,All,Online,online,2027-09-01,https://example.com/event,OrgX,verified,verified_live`,
      `Expired Event ${Date.now()},workshop,Cloud,OrgY,Expired event,Docker,All,Online,online,2023-05-01,https://example.com/old,OrgY,sample,sample_demo`,
      'Bad Event,hackathon,AI,OrgZ,Invalid,Python,All,Online,online,bad-date,not-a-url,Bad,unverified,sample_demo',
    ].join('\n');

    const imp = await request(app)
      .post('/api/admin/import')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'opportunities', format: 'csv', filename: 'test.csv', content: csv });
    expect(imp.status).toBe(201);
    expect(imp.body.report.imported).toBe(2);
    expect(imp.body.report.rejected).toBe(1);
    expect(imp.body.report.expired_marked_closed).toBe(1);

    // Re-login & verify persisted data
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email, password });
    expect(login.status).toBe(200);
    const freshToken = login.body.token as string;

    const overview = await request(app)
      .get('/api/workspace/overview')
      .set('Authorization', `Bearer ${freshToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.roadmap.milestones[0].completed).toBe(true);
    expect(overview.body.applications[0].status).toBe('Applied');
    expect(overview.body.savedOpportunities.length).toBeGreaterThanOrEqual(1);
  });
});
