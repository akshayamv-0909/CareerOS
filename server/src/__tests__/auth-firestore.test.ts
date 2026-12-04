import request from 'supertest';
import type admin from 'firebase-admin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { cleanGeminiApiKey, env, parseFirebasePrivateKey } from '../config/env.js';
import { SEED_CAREERS, SEED_COURSES, SEED_JOBS, SEED_OPPORTUNITIES, SEED_PROJECTS } from '../data/seedCatalog.js';
import { runAgentTurn } from '../services/agentTools.js';
import { buildRoadmapForCareer, scoreCareersForStudent } from '../services/careerEngine.js';
import * as geminiService from '../services/gemini.js';
import { personalizeCareerExplanations } from '../services/gemini.js';
import { setFirestoreTestAdapters, store } from '../services/store.js';

type DocMap = Map<string, Record<string, unknown>>;

function assertNoUndefined(obj: unknown, path = 'root'): void {
  if (obj === undefined) {
    throw new Error(`Firestore invalid undefined value at ${path}`);
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoUndefined(item, `${path}[${idx}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v === undefined) {
        throw new Error(`Firestore invalid undefined value at ${path}.${k}`);
      }
      assertNoUndefined(v, `${path}.${k}`);
    }
  }
}

function createInMemoryFirestore() {
  const collections = new Map<string, DocMap>();
  const getCol = (name: string): DocMap => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  };

  const makeDocRef = (colName: string, docId: string) => {
    const ref = {
      id: docId,
      async get() {
        const val = getCol(colName).get(docId);
        return {
          exists: Boolean(val),
          id: docId,
          data: () => (val ? structuredClone(val) : undefined),
          ref,
        };
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        assertNoUndefined(data, `${colName}/${docId}`);
        const col = getCol(colName);
        if (opts?.merge && col.has(docId)) {
          col.set(docId, { ...col.get(docId)!, ...structuredClone(data) });
        } else {
          col.set(docId, structuredClone(data));
        }
      },
      async delete() {
        getCol(colName).delete(docId);
      },
    };
    return ref;
  };

  const makeQuery = (colName: string, filters: Array<{ field: string; value: unknown }>, lim?: number) => ({
    where(field: string, _op: string, value: unknown) {
      return makeQuery(colName, [...filters, { field, value }], lim);
    },
    limit(n: number) {
      return makeQuery(colName, filters, n);
    },
    orderBy() {
      return makeQuery(colName, filters, lim);
    },
    async get() {
      const col = getCol(colName);
      let entries = [...col.entries()].filter(([, doc]) =>
        filters.every((f) => doc[f.field] === f.value)
      );
      if (lim !== undefined) entries = entries.slice(0, lim);
      return {
        empty: entries.length === 0,
        docs: entries.map(([id, data]) => ({
          id,
          exists: true,
          data: () => structuredClone(data),
          ref: makeDocRef(colName, id),
        })),
      };
    },
  });

  return {
    collections,
    db: {
      collection(name: string) {
        return {
          doc: (id: string) => makeDocRef(name, id),
          where: (field: string, op: string, value: unknown) =>
            makeQuery(name, [{ field, value }]),
          orderBy: () => makeQuery(name, []),
          limit: (n: number) => makeQuery(name, [], n),
          async get() {
            return makeQuery(name, []).get();
          },
          async add(data: Record<string, unknown>) {
            const id = `auto-${Math.random().toString(36).slice(2, 9)}`;
            await makeDocRef(name, id).set(data);
            return makeDocRef(name, id);
          },
        };
      },
      batch() {
        const ops: Array<() => Promise<void>> = [];
        return {
          set(ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            ops.push(() => ref.set(data, opts));
          },
          delete(ref: { delete: () => Promise<void> }) {
            ops.push(() => ref.delete());
          },
          async commit() {
            await Promise.all(ops.map((fn) => fn()));
          },
        };
      },
    } as unknown as admin.firestore.Firestore,
  };
}

const origEnv = {
  projectId: env.firebaseProjectId,
  clientEmail: env.firebaseClientEmail,
  privateKey: env.firebasePrivateKey,
  geminiApiKey: env.geminiApiKey,
  geminiModel: env.geminiModel,
  adminEmails: [...env.adminEmails],
};

afterEach(() => {
  setFirestoreTestAdapters(null, null);
  geminiService.clearGeminiCaches();
  geminiService.setGeminiTestClient(undefined);
  env.firebaseProjectId = origEnv.projectId;
  env.firebaseClientEmail = origEnv.clientEmail;
  env.firebasePrivateKey = origEnv.privateKey;
  env.geminiModel = origEnv.geminiModel;
  env.geminiApiKey = origEnv.geminiApiKey;
  env.adminEmails = [...origEnv.adminEmails];
  vi.restoreAllMocks();
});

const app = createApp();

describe('Firebase Auth, Firestore Persistence & AI Integration', () => {
  it('explains backend Firebase Admin misconfiguration when a Firebase JWT arrives without server keys', async () => {
    env.firebaseProjectId = '';
    env.firebaseClientEmail = '';
    env.firebasePrivateKey = '';

    const res = await request(app)
      .get('/api/auth/session')
      .set('Authorization', 'Bearer header.payload.signature');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Backend Firebase Admin SDK is not configured/i);
  });

  it('verifies Firebase ID tokens and rejects invalid Firebase tokens cleanly', async () => {
    const { db } = createInMemoryFirestore();
    env.firebaseProjectId = 'careeros-17ce1';
    env.firebaseClientEmail = 'firebase-adminsdk@careeros-17ce1.iam.gserviceaccount.com';
    env.firebasePrivateKey = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n';

    const mockAuth = {
      async verifyIdToken(token: string) {
        if (token === 'valid.firebase.jwt') {
          return { uid: 'fb-uid-1', email: 'priya@college.edu.in', name: 'Priya Nair' };
        }
        throw new Error('Firebase ID token has expired or is invalid.');
      },
    } as unknown as admin.auth.Auth;

    setFirestoreTestAdapters(db, mockAuth);

    const ok = await request(app)
      .get('/api/auth/session')
      .set('Authorization', 'Bearer valid.firebase.jwt');
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({
      uid: 'fb-uid-1',
      email: 'priya@college.edu.in',
      display_name: 'Priya Nair',
      authProvider: 'firebase',
      isDemo: false,
    });

    const bad = await request(app)
      .get('/api/auth/session')
      .set('Authorization', 'Bearer invalid.firebase.jwt');
    expect(bad.status).toBe(401);
    expect(bad.body.error).toMatch(/Invalid or expired Firebase session token/i);
  });

  it('persists profiles, assessments, and roadmaps (check & uncheck) in Firestore and isolates per uid', async () => {
    const { db, collections } = createInMemoryFirestore();
    setFirestoreTestAdapters(db, null);

    // 1. Initial provisioning for Student A
    const bundleA = await store.getUserBundle('fb-student-a', 'a@college.edu.in', 'Student A');
    expect(bundleA.profile.uid).toBe('fb-student-a');
    expect(collections.get('student_profiles')?.has('fb-student-a')).toBe(true);
    expect(collections.get('users')?.has('fb-student-a')).toBe(true);

    // 2. Profile update persisted in Firestore
    await store.updateProfile('fb-student-a', {
      branch: 'Computer Science',
      technical_skills: ['Python', 'SQL'],
    });

    // 3. Assessment saved in Firestore
    const answers = {
      academic_background: 'B.Tech Undergraduate',
      year_of_study: '3rd Year',
      favourite_subjects: ['Mathematics'],
      interests: ['Artificial Intelligence'],
      strengths: ['Analytical Thinking'],
      technical_skills: ['Python', 'SQL'],
      non_technical_skills: [],
      work_preference: 'Research',
      career_clarity: 'focused' as const,
      aspirations: 'ML Engineer',
    };
    const scored = scoreCareersForStudent(answers, SEED_CAREERS);
    await store.saveAssessment(
      'fb-student-a',
      {
        assessment_id: 'assess-fb-a',
        uid: 'fb-student-a',
        answers,
        top_recommendations: scored.top3,
        alternative_recommendations: scored.alternatives,
        saved_career_ids: ['ai-ml-engineer'],
        created_at: new Date().toISOString(),
      },
      { technical_skills: ['Python', 'SQL'] }
    );

    // 4. Roadmap generation + check + uncheck milestone (verifies no undefined Firestore writes)
    const career = SEED_CAREERS.find((c) => c.career_id === 'ai-ml-engineer')!;
    const roadmap = buildRoadmapForCareer(career, bundleA.profile, SEED_COURSES, SEED_PROJECTS);
    roadmap.uid = 'fb-student-a';
    await store.saveRoadmap('fb-student-a', roadmap);

    const msId = roadmap.milestones[0].id;
    const checked = await store.updateRoadmap('fb-student-a', { milestoneId: msId, completed: true });
    expect(checked.milestones[0].completed).toBe(true);

    const unchecked = await store.updateRoadmap('fb-student-a', { milestoneId: msId, completed: false });
    expect(unchecked.milestones[0].completed).toBe(false);
    expect('completed_at' in unchecked.milestones[0]).toBe(false);

    // 5. Reload Student A from Firestore & verify Student B isolation
    const reloadedA = await store.getUserBundle('fb-student-a');
    expect(reloadedA.profile.branch).toBe('Computer Science');
    expect(reloadedA.assessment?.assessment_id).toBe('assess-fb-a');
    expect(reloadedA.roadmap?.roadmap_id).toBe(roadmap.roadmap_id);

    const bundleB = await store.getUserBundle('fb-student-b', 'b@college.edu.in', 'Student B');
    expect(bundleB.assessment).toBeNull();
    expect(bundleB.roadmap).toBeNull();
  });

  it('gracefully falls back when Gemini is unconfigured and executes confirmable AI agent actions', async () => {
    const scored = scoreCareersForStudent(
      {
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '2nd Year',
        favourite_subjects: ['Mathematics'],
        interests: ['Artificial Intelligence'],
        strengths: ['Analytical Thinking'],
        technical_skills: ['Python'],
        non_technical_skills: [],
        work_preference: 'Research',
        career_clarity: 'undecided',
        aspirations: '',
      },
      SEED_CAREERS
    );

    const personalized = await personalizeCareerExplanations(
      {
        academic_background: 'B.Tech Undergraduate',
        year_of_study: '2nd Year',
        favourite_subjects: ['Mathematics'],
        interests: ['Artificial Intelligence'],
        strengths: ['Analytical Thinking'],
        technical_skills: ['Python'],
        non_technical_skills: [],
        work_preference: 'Research',
        career_clarity: 'undecided',
        aspirations: '',
      },
      scored.top3
    );
    expect(personalized.recommendations).toHaveLength(3);
    expect(typeof personalized.usedGemini).toBe('boolean');

    // Agent chat -> pending confirmation -> confirm action flow in Demo Mode
    const chat = await request(app)
      .post('/api/agent/chat')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({
        message: 'Mark my first roadmap milestone as complete',
        context: { activeModule: 'roadmap' },
      });
    expect(chat.status).toBe(200);
    expect(chat.body.reply.role).toBe('assistant');
    if (chat.body.reply.pending_action?.action_id) {
      const conf = await request(app)
        .post('/api/agent/confirm')
        .set('X-Demo-User-Id', 'demo-student-ananya')
        .send({ action_id: chat.body.reply.pending_action.action_id, decision: 'confirm' });
      expect(conf.status).toBe(200);
      expect(conf.body.status).toBe('confirmed');
    }
  });

  it('normalizes escaped, double-escaped, multiline quoted, and trailing-comma Firebase private keys', () => {
    const expected = '-----BEGIN PRIVATE KEY-----\nLINE1\nLINE2\n-----END PRIVATE KEY-----';
    expect(
      parseFirebasePrivateKey('"-----BEGIN PRIVATE KEY-----\\nLINE1\\nLINE2\\n-----END PRIVATE KEY-----\\n",')
    ).toBe(expected);
    expect(
      parseFirebasePrivateKey('-----BEGIN PRIVATE KEY-----\\\\nLINE1\\\\nLINE2\\\\n-----END PRIVATE KEY-----')
    ).toBe(expected);
    expect(
      parseFirebasePrivateKey(`"-----BEGIN PRIVATE KEY-----\r\nLINE1\r\nLINE2\r\n-----END PRIVATE KEY-----\r\n"`)
    ).toBe(expected);
  });

  it('reports live mode and firestoreConnected only when Firebase Admin & Firestore truly initialize', async () => {
    env.firebaseProjectId = 'careeros-17ce1';
    env.firebaseClientEmail = 'firebase-adminsdk@careeros-17ce1.iam.gserviceaccount.com';
    env.firebasePrivateKey = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n';
    env.geminiApiKey = 'test-gemini-placeholder';

    // Env strings present, but Admin SDK not initialized -> must NOT falsely report live
    const notReady = await request(app).get('/api/status');
    expect(notReady.status).toBe(200);
    expect(notReady.body.firebaseConfigured).toBe(false);
    expect(notReady.body.mode).toBe('demo');

    const fsFail = await request(app).get('/api/health/firestore');
    expect(fsFail.status).toBe(503);
    expect(fsFail.body.connected).toBe(false);
    expect(JSON.stringify(fsFail.body)).not.toContain('BEGIN PRIVATE KEY');

    // Never silently fall back to local storage for a live account if Firestore failed to initialize
    await expect(store.getUserBundle('real-firebase-user-1')).rejects.toThrow(
      /refusing to use local demo persistence/i
    );

    // Attach initialized Firestore + Auth adapters and verify real diagnostic write+read
    const { db } = createInMemoryFirestore();
    const mockAuth = { verifyIdToken: vi.fn() } as unknown as admin.auth.Auth;
    setFirestoreTestAdapters(db, mockAuth);

    const health = await request(app).get('/api/health?verify=firestore');
    expect(health.status).toBe(200);
    expect(health.body.status.firebaseConfigured).toBe(true);
    expect(health.body.status.firestoreConnected).toBe(true);
    expect(health.body.status.firebaseProjectId).toBe('careeros-17ce1');
    expect(health.body.status.mode).toBe('live');
    expect(health.body.firestoreDiagnostic.diagnosticWriteOk).toBe(true);
    expect(health.body.firestoreDiagnostic.diagnosticReadOk).toBe(true);
    expect(health.body.firebaseDiagnostics.hasProjectId).toBe(true);
    expect(health.body.firebaseDiagnostics.hasClientEmail).toBe(true);
    expect(health.body.firebaseDiagnostics.hasPrivateKey).toBe(true);
    expect(JSON.stringify(health.body)).not.toContain('BEGIN PRIVATE KEY');
    expect(JSON.stringify(health.body)).not.toContain('firebase-adminsdk@');

    const status = await request(app).get('/api/status');
    expect(status.status).toBe(200);
    expect(status.body.firebaseConfigured).toBe(true);
    expect(status.body.mode).toBe('live');
  });

  it('enforces admin-only RBAC in live Firebase mode and rejects invalid dataset uploads', async () => {
    const { db } = createInMemoryFirestore();
    env.firebaseProjectId = 'careeros-17ce1';
    env.firebaseClientEmail = 'firebase-adminsdk@careeros-17ce1.iam.gserviceaccount.com';
    env.firebasePrivateKey = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n';
    env.adminEmails = ['admin@careeros.edu.in'];

    const mockAuth = {
      async verifyIdToken(token: string) {
        if (token === 'student.fb.jwt') {
          return { uid: 'stu-1', email: 'student@careeros.edu.in', name: 'Student' };
        }
        if (token === 'admin.fb.jwt') {
          return { uid: 'adm-1', email: 'admin@careeros.edu.in', name: 'Admin User' };
        }
        throw new Error('Invalid token');
      },
    } as unknown as admin.auth.Auth;

    setFirestoreTestAdapters(db, mockAuth);

    const stuRead = await request(app)
      .get('/api/admin/datasets')
      .set('Authorization', 'Bearer student.fb.jwt');
    expect(stuRead.status).toBe(403);

    const stuWrite = await request(app)
      .post('/api/admin/import')
      .set('Authorization', 'Bearer student.fb.jwt')
      .send({ category: 'opportunities', format: 'json', content: '[]' });
    expect(stuWrite.status).toBe(403);

    const admRead = await request(app)
      .get('/api/admin/datasets')
      .set('Authorization', 'Bearer admin.fb.jwt');
    expect(admRead.status).toBe(200);

    const badExt = await request(app)
      .post('/api/admin/import')
      .set('Authorization', 'Bearer admin.fb.jwt')
      .field('category', 'opportunities')
      .attach('file', Buffer.from('bad'), 'script.exe');
    expect(badExt.status).toBe(400);

    const admCsv = [
      'name,type,domain,organisation,description,required_skills,eligibility,location,mode,deadline,official_url,source,verification_status,record_type',
      `Admin Live Hack ${Date.now()},hackathon,AI,Org,Valid listing,Python,All,Online,online,2028-10-01,https://example.com/hack,Org,verified,verified_live`,
    ].join('\n');
    const admImport = await request(app)
      .post('/api/admin/import')
      .set('Authorization', 'Bearer admin.fb.jwt')
      .send({ category: 'opportunities', format: 'csv', filename: 'admin.csv', content: admCsv });
    expect(admImport.status).toBe(201);
    expect(admImport.body.report.imported).toBe(1);
  });

  it('handles malformed/empty Gemini responses safely and caches identical career explanation calls', async () => {
    const answers = {
      academic_background: 'B.Tech Undergraduate',
      year_of_study: '3rd Year',
      favourite_subjects: ['Mathematics'],
      interests: ['Artificial Intelligence'],
      strengths: ['Analytical Thinking'],
      technical_skills: ['Python'],
      non_technical_skills: [],
      work_preference: 'Research',
      career_clarity: 'focused' as const,
      aspirations: 'ML Engineer',
    };
    const { top3 } = scoreCareersForStudent(answers, SEED_CAREERS);

    // 1. Malformed JSON from Gemini falls back safely
    const malformedGen = vi.fn().mockResolvedValue({ text: '{{not-valid-json' });
    geminiService.setGeminiTestClient({
      models: { generateContent: malformedGen },
    } as any);

    const resMalformed = await personalizeCareerExplanations(answers, top3);
    expect(resMalformed.usedGemini).toBe(false);
    expect(resMalformed.recommendations).toHaveLength(3);

    // 2. Empty response / missing array falls back safely
    const emptyGen = vi.fn().mockResolvedValue({ text: JSON.stringify({ explanations: [] }) });
    geminiService.setGeminiTestClient({
      models: { generateContent: emptyGen },
    } as any);

    const resEmpty = await personalizeCareerExplanations(answers, top3);
    expect(resEmpty.usedGemini).toBe(false);

    // 3. Valid Gemini JSON is cached to avoid redundant API quota calls
    const validGen = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        explanations: [
          {
            career_id: top3[0].career_id,
            explanation: 'Strong fit grounded in Python and Mathematics fundamentals.',
          },
        ],
      }),
    });
    geminiService.setGeminiTestClient({
      models: { generateContent: validGen },
    } as any);

    const first = await personalizeCareerExplanations(answers, top3);
    const second = await personalizeCareerExplanations(answers, top3);
    expect(first.usedGemini).toBe(true);
    expect(first.recommendations[0].generated_by).toBe('gemini');
    expect(second.recommendations[0].generated_by).toBe('gemini');
    expect(validGen).toHaveBeenCalledTimes(1);

    // 4. Agent turn handles non-429 Gemini error cleanly without crashing
    const errGen = vi.fn().mockRejectedValue(new Error('503 Service Unavailable'));
    geminiService.setGeminiTestClient({
      models: { generateContent: errGen },
    } as any);
    const agentRes = await runAgentTurn('demo-student-ananya', 'What should I study next?', {
      activeModule: 'learn',
      selectedRecord: null,
    });
    expect(agentRes.mode).toBe('demo_tool_router');
    expect(agentRes.content).toMatch(/Live Gemini API call failed.*503 Service Unavailable/i);
  });

  it('caches per-UID Firestore bundles and invalidates cache immediately on writes', async () => {
    const { db } = createInMemoryFirestore();
    const collectionSpy = vi.spyOn(db, 'collection');
    setFirestoreTestAdapters(db, null);

    await store.getUserBundle('fb-cache-u1', 'cache@college.edu.in', 'Cache Student');
    const callsAfterFirstRead = collectionSpy.mock.calls.length;
    expect(callsAfterFirstRead).toBeGreaterThan(0);

    // Second read within TTL hits bundleCache without additional Firestore queries
    await store.getUserBundle('fb-cache-u1');
    expect(collectionSpy.mock.calls.length).toBe(callsAfterFirstRead);

    // Mutation immediately invalidates cache so next read reflects updated branch
    await store.updateProfile('fb-cache-u1', { branch: 'Data Science' });
    const afterUpdate = await store.getUserBundle('fb-cache-u1');
    expect(afterUpdate.profile.branch).toBe('Data Science');
  });

  it('creates Google OAuth Firestore student profile on first login without overwriting existing data on repeat sign-ins', async () => {
    const { db, collections } = createInMemoryFirestore();
    env.firebaseProjectId = 'careeros-17ce1';
    env.firebaseClientEmail = 'firebase-adminsdk@careeros-17ce1.iam.gserviceaccount.com';
    env.firebasePrivateKey = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n';

    const mockAuth = {
      async verifyIdToken(token: string) {
        if (token === 'google.firebase.jwt') {
          return { uid: 'fb-google-1', email: 'kavya@college.edu.in', name: 'Kavya Google' };
        }
        throw new Error('Invalid token');
      },
    } as unknown as admin.auth.Auth;

    setFirestoreTestAdapters(db, mockAuth);

    // 1. First Google sign-in via /api/auth/session creates user + profile + learning_progress immediately
    const firstLogin = await request(app)
      .get('/api/auth/session')
      .set('Authorization', 'Bearer google.firebase.jwt');
    expect(firstLogin.status).toBe(200);
    expect(collections.get('users')?.size).toBe(1);
    expect(collections.get('student_profiles')?.size).toBe(1);
    expect(collections.get('learning_progress')?.size).toBe(1);

    // 2. Student customizes profile, display_name, and skills
    await store.updateProfile('fb-google-1', {
      display_name: 'Kavya R.',
      branch: 'Artificial Intelligence',
      technical_skills: ['Python', 'PyTorch'],
      target_career_id: 'ai-ml-engineer',
    });

    // 3. Subsequent Google sign-in does NOT overwrite customized fields or duplicate docs
    const repeatLogin = await request(app)
      .get('/api/auth/session')
      .set('Authorization', 'Bearer google.firebase.jwt');
    expect(repeatLogin.status).toBe(200);
    expect(collections.get('users')?.size).toBe(1);
    expect(collections.get('student_profiles')?.size).toBe(1);

    const bundle = await store.getUserBundle('fb-google-1');
    expect(bundle.profile.display_name).toBe('Kavya R.');
    expect(bundle.profile.branch).toBe('Artificial Intelligence');
    expect(bundle.profile.technical_skills).toEqual(['Python', 'PyTorch']);
    expect(bundle.profile.target_career_id).toBe('ai-ml-engineer');
  });

  it('normalizes GEMINI_API_KEY, redacts key leaks in errors, and never marks Gemini operational just because a key string exists', async () => {
    expect(cleanGeminiApiKey('"GEMINI_API_KEY=AIzaSyTestFakeKey1234567890"')).toBe(
      'AIzaSyTestFakeKey1234567890'
    );

    const sanitized = geminiService.sanitizeGeminiError(
      new Error('Request failed for key AIzaSySecretValue9999999999999: API_KEY_INVALID')
    );
    expect(sanitized).not.toContain('AIzaSySecretValue');
    expect(sanitized).toMatch(/API_KEY_INVALID/i);

    env.geminiApiKey = 'AIzaSyTestKeyPresentButFailing000000';

    // When key exists in env, failing live probe must keep geminiOperational = false and return 503
    geminiService.setGeminiTestClient({
      models: {
        generateContent: vi.fn().mockRejectedValue(new Error('403 API_KEY_HTTP_REFERRER_BLOCKED')),
      },
    } as any);

    const failHealth = await request(app).get('/api/health/gemini');
    expect(failHealth.status).toBe(503);
    expect(failHealth.body.geminiDiagnostics.keyPresent).toBe(true);
    expect(failHealth.body.operational).toBe(false);
    expect(failHealth.body.error).toMatch(/403|referrer/i);

    const statusDuringFailure = await request(app).get('/api/status');
    expect(statusDuringFailure.status).toBe(200);
    expect(statusDuringFailure.body.geminiConfigured).toBe(true);
    expect(statusDuringFailure.body.geminiOperational).toBe(false);
    expect(statusDuringFailure.body.geminiError).toMatch(/403|referrer/i);

    // When a real Gemini call succeeds, /api/health/gemini & /api/status report geminiOperational = true
    geminiService.setGeminiTestClient({
      models: {
        generateContent: vi.fn().mockResolvedValue({ text: 'GEMINI_LIVE_OK' }),
      },
    } as any);

    const okHealth = await request(app).get('/api/health/gemini?refresh=true');
    expect(okHealth.status).toBe(200);
    expect(okHealth.body.operational).toBe(true);
    expect(okHealth.body.error).toBeNull();

    const statusWhenLive = await request(app).get('/api/status');
    expect(statusWhenLive.status).toBe(200);
    expect(statusWhenLive.body.geminiOperational).toBe(true);
  });

  it('excludes sample_demo listings for live authenticated students, removes legacy fake Firestore docs, and exposes verified official URLs', async () => {
    const fakeCompanyNames = ['Deccan Analytics', 'NavaTech', 'FinMetric', 'InfraGrid', 'Sample Regional Student'];
    for (const opp of SEED_OPPORTUNITIES.filter((o) => o.record_type === 'verified_live')) {
      expect(opp.verification_status).toBe('verified');
      expect(opp.verified_at).toBe('2026-12-04');
      expect(opp.official_url).toMatch(/^https:\/\//);
      expect(opp.source_url).toMatch(/^https:\/\//);
    }
    for (const job of SEED_JOBS) {
      expect(job.record_type).toBe('verified_live');
      expect(job.verification_status).toBe('verified');
      expect(job.verified_at).toBe('2026-12-04');
      expect(job.application_url).toMatch(/^https:\/\//);
      for (const fakeName of fakeCompanyNames) {
        expect(job.company).not.toContain(fakeName);
      }
    }

    const { db, collections } = createInMemoryFirestore();
    env.firebaseProjectId = 'careeros-17ce1';
    env.firebaseClientEmail = 'firebase-adminsdk@careeros-17ce1.iam.gserviceaccount.com';
    env.firebasePrivateKey = '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n';

    // Simulate legacy Firestore already populated with old fake job/opportunity docs
    collections.set(
      'careers',
      new Map<string, Record<string, unknown>>([
        [SEED_CAREERS[0].career_id, SEED_CAREERS[0] as unknown as Record<string, unknown>],
      ])
    );
    collections.set(
      'jobs',
      new Map([['sample-job-ml-intern', { job_id: 'sample-job-ml-intern', company: 'Deccan Analytics Labs' }]])
    );
    collections.set(
      'opportunities',
      new Map([['sample-campus-ideathon', { opportunity_id: 'sample-campus-ideathon' }]])
    );

    const mockAuth = {
      async verifyIdToken(token: string) {
        if (token === 'live.student.jwt') {
          return { uid: 'fb-live-student', email: 'student@college.edu.in', name: 'Rohan' };
        }
        throw new Error('Invalid token');
      },
    } as unknown as admin.auth.Auth;

    setFirestoreTestAdapters(db, mockAuth);
    await store.ensureFirestoreCatalogSeeded();

    expect(collections.get('jobs')?.has('sample-job-ml-intern')).toBe(false);
    expect(collections.get('jobs')?.has('google-swe-internships-india')).toBe(true);
    expect(collections.get('opportunities')?.has('sample-campus-ideathon')).toBe(false);
    expect(collections.get('opportunities')?.has('sih-official-portal')).toBe(true);

    // Live student recommendations exclude sample_demo opportunities (like sample-expired-bootcamp)
    const liveOpps = await request(app)
      .get('/api/opportunities')
      .set('Authorization', 'Bearer live.student.jwt');
    expect(liveOpps.status).toBe(200);
    expect(liveOpps.body.opportunities.some((o: any) => o.record_type === 'sample_demo')).toBe(false);
    expect(liveOpps.body.opportunities.every((o: any) => o.verified_at)).toBe(true);

    const liveJobs = await request(app)
      .get('/api/jobs')
      .set('Authorization', 'Bearer live.student.jwt');
    expect(liveJobs.status).toBe(200);
    expect(liveJobs.body.jobs.some((j: any) => j.record_type === 'sample_demo')).toBe(false);
    expect(liveJobs.body.jobs.length).toBe(SEED_JOBS.length);

    // Agent tool execution also excludes sample_demo for live users
    const agentOppResult = (await import('../services/agentTools.js').then((m) =>
      m.executeReadTool('searchOpportunities', { only_open: false }, 'fb-live-student')
    )) as { opportunities: Array<{ record_type: string }> };
    expect(agentOppResult.opportunities.some((o) => o.record_type === 'sample_demo')).toBe(false);

    // Demo workspace explicitly keeps sample_demo visibility for testing
    const demoOpps = await request(app)
      .get('/api/opportunities')
      .set('X-Demo-User-Id', 'demo-student-ananya');
    expect(demoOpps.status).toBe(200);
    expect(demoOpps.body.opportunities.some((o: any) => o.record_type === 'sample_demo')).toBe(true);

    // Live student cannot bookmark sample_demo opportunities or save sample_demo applications
    const blockedBookmark = await request(app)
      .post('/api/opportunities/save')
      .set('Authorization', 'Bearer live.student.jwt')
      .send({ opportunity_id: 'sample-expired-bootcamp' });
    expect(blockedBookmark.status).toBe(400);

    const blockedApp = await request(app)
      .post('/api/jobs/applications')
      .set('Authorization', 'Bearer live.student.jwt')
      .send({
        job_id: 'sample-job-ml-intern',
        role: 'Sample',
        company: 'Sample',
        status: 'Saved',
      });
    expect(blockedApp.status).toBe(400);
  });

  it('uses valid non-empty Gemini FunctionDeclarations and forwards conversation history for follow-ups', async () => {
    const { AGENT_TOOL_DECLARATIONS } = await import('../services/agentTools.js');
    for (const decl of AGENT_TOOL_DECLARATIONS) {
      if (decl.parameters) {
        const props = (decl.parameters as any).properties;
        expect(props && Object.keys(props).length).toBeGreaterThan(0);
      }
    }

    env.geminiApiKey = 'AIzaSyTestMultiTurn000000000000000';
    const generateMock = vi.fn().mockResolvedValue({
      functionCalls: [],
      text: 'Follow-up grounded reply referencing TypeScript.',
    });
    geminiService.setGeminiTestClient({
      models: { generateContent: generateMock },
    } as any);

    await request(app)
      .delete('/api/agent/history')
      .set('X-Demo-User-Id', 'demo-student-ananya');

    const turnRes = await request(app)
      .post('/api/agent/chat')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({ message: 'First question about Python?' });
    expect(turnRes.status).toBe(200);
    expect(turnRes.body.reply.mode).toBe('gemini');

    const followUp = await request(app)
      .post('/api/agent/chat')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({ message: 'And what should I build next?' });
    expect(followUp.status).toBe(200);
    const secondCallContents = generateMock.mock.calls[1][0].contents;
    expect(secondCallContents.length).toBeGreaterThanOrEqual(3);
    expect(secondCallContents[0].parts[0].text).toBe('First question about Python?');
  });

  it('automatically recovers from deprecated gemini-2.5-flash 404 by resolving to gemini-3.5-flash-lite', async () => {
    env.geminiApiKey = 'AQ.TestValidKeyWithoutAIzaPrefixLength53Chars00000000';
    env.geminiModel = 'gemini-2.5-flash';
    const generateMock = vi.fn().mockImplementation(async ({ model }: { model: string }) => {
      if (model === 'gemini-2.5-flash') {
        throw new Error(
          'got status: 404 Not Found. {"error":{"code":404,"message":"This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite"}}'
        );
      }
      return { text: 'GEMINI_LIVE_OK', functionCalls: [] };
    });
    geminiService.setGeminiTestClient({ models: { generateContent: generateMock } } as any);

    const health = await request(app).get('/api/health/gemini?refresh=true');
    expect(health.status).toBe(200);
    expect(health.body.operational).toBe(true);
    expect(health.body.model).toBe('gemini-3.5-flash-lite');
    expect(health.body.geminiDiagnostics.keyLooksValidFormat).toBe(true);

    const statusRes = await request(app).get('/api/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.geminiOperational).toBe(true);
    expect(statusRes.body.geminiModel).toBe('gemini-3.5-flash-lite');
  });
});
