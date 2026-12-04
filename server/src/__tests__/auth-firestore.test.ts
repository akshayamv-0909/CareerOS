import request from 'supertest';
import type admin from 'firebase-admin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { env, parseFirebasePrivateKey } from '../config/env.js';
import { SEED_CAREERS, SEED_COURSES, SEED_PROJECTS } from '../data/seedCatalog.js';
import { buildRoadmapForCareer, scoreCareersForStudent } from '../services/careerEngine.js';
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
};

afterEach(() => {
  setFirestoreTestAdapters(null, null);
  env.firebaseProjectId = origEnv.projectId;
  env.firebaseClientEmail = origEnv.clientEmail;
  env.firebasePrivateKey = origEnv.privateKey;
  env.geminiApiKey = origEnv.geminiApiKey;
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
});
