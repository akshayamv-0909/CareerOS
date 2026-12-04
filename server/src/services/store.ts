import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import admin from 'firebase-admin';
import { env, isFirebaseConfigured } from '../config/env.js';
import {
  SEED_CAREERS,
  SEED_COURSES,
  SEED_JOBS,
  SEED_OPPORTUNITIES,
  SEED_PROJECTS,
  SEED_SKILLS,
} from '../data/seedCatalog.js';
import {
  createFreshDemoBundle,
  createPopulatedDemoBundle,
  DEMO_FRESH_UID,
  DEMO_STUDENT_UID,
  type DemoUserBundle,
} from '../data/demoStudent.js';
import type {
  AgentMessage,
  ApplicationRecord,
  AssessmentRecord,
  CareerRecord,
  CourseRecord,
  DatasetCategory,
  ImportValidationReport,
  JobRecord,
  LearningProgress,
  OpportunityRecord,
  ProjectProgressItem,
  ProjectRecord,
  ResumeAnalysisRecord,
  RoadmapRecord,
  SkillRecord,
  StudentProfile,
} from '../../../shared/types.js';

export interface LocalUserAccount {
  uid: string;
  email: string;
  display_name: string;
  role: 'student' | 'admin';
  passwordHash: string;
  created_at: string;
}

interface RuntimeStoreData {
  users: Record<string, LocalUserAccount>;
  bundles: Record<string, DemoUserBundle>;
  catalog: {
    careers: CareerRecord[];
    skills: SkillRecord[];
    courses: CourseRecord[];
    projects: ProjectRecord[];
    opportunities: OpportunityRecord[];
    jobs: JobRecord[];
  };
  importLogs?: ImportValidationReport[];
  conversations?: Record<string, AgentMessage[]>;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME_FILE = path.resolve(__dirname, '../../data/runtime-store.json');

let firestoreDb: admin.firestore.Firestore | null = null;
let firebaseAuth: admin.auth.Auth | null = null;
let firestoreConnected = false;
let firebaseInitError: string | null = null;
let firestoreLastError: string | null = null;

if (isFirebaseConfigured()) {
  try {
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.firebaseProjectId,
          clientEmail: env.firebaseClientEmail,
          privateKey: env.firebasePrivateKey,
        }),
      });
    }
    firestoreDb = admin.firestore();
    try {
      firestoreDb.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Settings already applied on existing Firestore instance
    }
    firebaseAuth = admin.auth();
    firebaseInitError = null;
  } catch (err) {
    firebaseInitError = err instanceof Error ? err.message : 'Invalid Firebase Admin credentials';
    console.error('Firebase Admin initialization failed:', firebaseInitError);
    firestoreDb = null;
    firebaseAuth = null;
    firestoreConnected = false;
  }
}

export function getFirebaseRuntimeStatus() {
  return {
    initialized: Boolean(firestoreDb && firebaseAuth),
    firestoreConnected,
    projectId: env.firebaseProjectId || null,
  };
}

export function getFirebaseDiagnostics() {
  const missingVars: string[] = [];
  if (!env.firebaseProjectId) missingVars.push('FIREBASE_PROJECT_ID');
  if (!env.firebaseClientEmail) missingVars.push('FIREBASE_CLIENT_EMAIL');
  if (!env.firebasePrivateKey) missingVars.push('FIREBASE_PRIVATE_KEY');

  return {
    hasProjectId: Boolean(env.firebaseProjectId),
    hasClientEmail: Boolean(env.firebaseClientEmail),
    hasPrivateKey: Boolean(env.firebasePrivateKey),
    privateKeyLooksPem:
      env.firebasePrivateKey.includes('BEGIN PRIVATE KEY') &&
      env.firebasePrivateKey.includes('END PRIVATE KEY'),
    adminInitialized: Boolean(firestoreDb && firebaseAuth),
    firestoreConnected,
    projectId: env.firebaseProjectId || null,
    initError:
      firebaseInitError ||
      (missingVars.length > 0 ? `Missing server environment variables: ${missingVars.join(', ')}` : null),
    firestoreError: firestoreLastError,
  };
}

export function setFirestoreTestAdapters(
  db: admin.firestore.Firestore | null,
  authInstance: admin.auth.Auth | null
) {
  firestoreDb = db;
  firebaseAuth = authInstance;
  firestoreConnected = Boolean(db);
  firebaseInitError = null;
  firestoreLastError = null;
  bundleCache.clear();
  catalogCache = null;
}

// In production, Firebase-configured mode, or Vitest tests, keep local/demo state
// purely in-memory so parallel test workers and Render containers never race on disk.
const useInMemoryDemoOnly = Boolean(
  firestoreDb || env.nodeEnv === 'production' || env.nodeEnv === 'test'
);
const memoryDemoState: {
  users: Record<string, LocalUserAccount>;
  bundles: Record<string, DemoUserBundle>;
  conversations: Record<string, AgentMessage[]>;
} = {
  users: {},
  bundles: {
    [DEMO_STUDENT_UID]: createPopulatedDemoBundle(),
    [DEMO_FRESH_UID]: createFreshDemoBundle(DEMO_FRESH_UID),
  },
  conversations: {},
};

export function isDemoUid(uid: string): boolean {
  return uid === DEMO_STUDENT_UID || uid === DEMO_FRESH_UID;
}

function shouldUseFirestore(uid: string): boolean {
  if (isDemoUid(uid)) return false;
  if (firestoreDb) return true;
  if (isFirebaseConfigured()) {
    throw new Error(
      'Firebase Admin Firestore is unavailable; refusing to use local demo persistence for a live account.'
    );
  }
  return false;
}

let catalogCache: { data: RuntimeStoreData['catalog']; expiresAt: number } | null = null;
const CATALOG_CACHE_TTL_MS = 30_000;

export function invalidateCatalogCache() {
  catalogCache = null;
}

const BUNDLE_CACHE_TTL_MS = 15_000;
const bundleCache = new Map<string, { data: DemoUserBundle; expiresAt: number }>();

export function invalidateUserBundleCache(uid: string) {
  bundleCache.delete(uid);
}

function createInitialStore(): RuntimeStoreData {
  return {
    users: {},
    bundles: {
      [DEMO_STUDENT_UID]: createPopulatedDemoBundle(),
      [DEMO_FRESH_UID]: createFreshDemoBundle(DEMO_FRESH_UID),
    },
    catalog: {
      careers: [...SEED_CAREERS],
      skills: [...SEED_SKILLS],
      courses: [...SEED_COURSES],
      projects: [...SEED_PROJECTS],
      opportunities: [...SEED_OPPORTUNITIES],
      jobs: [...SEED_JOBS],
    },
    importLogs: [],
    conversations: {},
  };
}

function loadLocalStore(): RuntimeStoreData {
  if (useInMemoryDemoOnly) {
    return {
      users: memoryDemoState.users,
      bundles: memoryDemoState.bundles,
      catalog: {
        careers: [...SEED_CAREERS],
        skills: [...SEED_SKILLS],
        courses: [...SEED_COURSES],
        projects: [...SEED_PROJECTS],
        opportunities: [...SEED_OPPORTUNITIES],
        jobs: [...SEED_JOBS],
      },
      importLogs: [],
      conversations: memoryDemoState.conversations,
    };
  }
  try {
    if (fs.existsSync(RUNTIME_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf-8')) as RuntimeStoreData;
      if (!parsed.bundles[DEMO_STUDENT_UID]) {
        parsed.bundles[DEMO_STUDENT_UID] = createPopulatedDemoBundle();
      }
      if (!parsed.bundles[DEMO_FRESH_UID]) {
        parsed.bundles[DEMO_FRESH_UID] = createFreshDemoBundle(DEMO_FRESH_UID);
      }
      parsed.catalog.skills = [...SEED_SKILLS];
      return parsed;
    }
  } catch {
    // Re-seed cleanly if runtime file is corrupted
  }
  const initial = createInitialStore();
  saveLocalStore(initial);
  return initial;
}

function saveLocalStore(data: RuntimeStoreData): void {
  if (useInMemoryDemoOnly) {
    memoryDemoState.users = data.users;
    memoryDemoState.bundles = data.bundles;
    memoryDemoState.conversations = data.conversations || {};
    return;
  }
  const dir = path.dirname(RUNTIME_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(RUNTIME_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export async function verifyFirebaseToken(token: string) {
  if (!firebaseAuth) return null;
  return firebaseAuth.verifyIdToken(token);
}

export function evaluateOpportunityStatus(opp: OpportunityRecord): OpportunityRecord {
  const today = new Date().toISOString().slice(0, 10);
  const isExpired = Boolean(opp.deadline && opp.deadline < today);
  return {
    ...opp,
    status: isExpired ? 'closed' : opp.status,
  };
}

const REPLACED_SAMPLE_OPPORTUNITY_IDS = ['sample-campus-ideathon'];
const REPLACED_SAMPLE_JOB_IDS = [
  'sample-job-ml-intern',
  'sample-job-fullstack-intern',
  'sample-job-data-analyst',
  'sample-job-cloud-intern',
];

export const store = {
  async verifyFirestoreConnection(): Promise<boolean> {
    if (!firestoreDb) return false;
    try {
      await firestoreDb.collection('careers').limit(1).get();
      firestoreConnected = true;
      firestoreLastError = null;
      return true;
    } catch (err) {
      firestoreConnected = false;
      firestoreLastError = err instanceof Error ? err.message : 'Firestore read failed';
      console.warn('Firestore connectivity check failed:', firestoreLastError);
      return false;
    }
  },

  async runFirestoreDiagnosticWriteRead(): Promise<{
    connected: boolean;
    diagnosticWriteOk: boolean;
    diagnosticReadOk: boolean;
    projectId: string | null;
    checkedAt: string;
    error: string | null;
  }> {
    const checkedAt = new Date().toISOString();
    if (!firestoreDb) {
      return {
        connected: false,
        diagnosticWriteOk: false,
        diagnosticReadOk: false,
        projectId: env.firebaseProjectId || null,
        checkedAt,
        error: getFirebaseDiagnostics().initError || 'Firestore Admin client is not initialized.',
      };
    }

    try {
      const ref = firestoreDb.collection('_diagnostics').doc('server_health');
      await ref.set(
        {
          status: 'ok',
          project_id: env.firebaseProjectId || null,
          checked_at: checkedAt,
        },
        { merge: true }
      );
      const snap = await ref.get();
      const data = snap.data() as { checked_at?: string } | undefined;
      const readOk = Boolean(snap.exists && data?.checked_at === checkedAt);
      firestoreConnected = readOk;
      firestoreLastError = readOk ? null : 'Diagnostic document write succeeded but read verification failed.';
      return {
        connected: readOk,
        diagnosticWriteOk: true,
        diagnosticReadOk: readOk,
        projectId: env.firebaseProjectId || null,
        checkedAt,
        error: firestoreLastError,
      };
    } catch (err) {
      firestoreConnected = false;
      firestoreLastError = err instanceof Error ? err.message : 'Firestore diagnostic write/read failed';
      return {
        connected: false,
        diagnosticWriteOk: false,
        diagnosticReadOk: false,
        projectId: env.firebaseProjectId || null,
        checkedAt,
        error: firestoreLastError,
      };
    }
  },

  async ensureFirestoreCatalogSeeded(): Promise<void> {
    if (!firestoreDb) return;
    const careersSnap = await firestoreDb.collection('careers').limit(1).get();
    firestoreConnected = true;

    const collections: Array<{ name: string; idField: string; rows: any[] }> = careersSnap.empty
      ? [
          { name: 'careers', idField: 'career_id', rows: SEED_CAREERS },
          { name: 'skills', idField: 'skill_id', rows: SEED_SKILLS },
          { name: 'courses', idField: 'course_id', rows: SEED_COURSES },
          { name: 'projects', idField: 'project_id', rows: SEED_PROJECTS },
          { name: 'opportunities', idField: 'opportunity_id', rows: SEED_OPPORTUNITIES },
          { name: 'jobs', idField: 'job_id', rows: SEED_JOBS },
        ]
      : [
          { name: 'opportunities', idField: 'opportunity_id', rows: SEED_OPPORTUNITIES },
          { name: 'jobs', idField: 'job_id', rows: SEED_JOBS },
        ];

    for (const col of collections) {
      const batch = firestoreDb.batch();
      for (const row of col.rows) {
        batch.set(firestoreDb.collection(col.name).doc(String(row[col.idField])), row, { merge: true });
      }
      await batch.commit();
    }

    // Remove legacy fake sample IDs that were replaced by verified official portals
    const cleanupBatch = firestoreDb.batch();
    for (const oldOppId of REPLACED_SAMPLE_OPPORTUNITY_IDS) {
      cleanupBatch.delete(firestoreDb.collection('opportunities').doc(oldOppId));
    }
    for (const oldJobId of REPLACED_SAMPLE_JOB_IDS) {
      cleanupBatch.delete(firestoreDb.collection('jobs').doc(oldJobId));
    }
    await cleanupBatch.commit();

    invalidateCatalogCache();
    console.log(
      careersSnap.empty
        ? 'Seeded initial CareerOS catalog into Firestore.'
        : 'Synchronized verified opportunities and jobs catalog into Firestore.'
    );
  },

  async getCatalog() {
    if (catalogCache && Date.now() < catalogCache.expiresAt) {
      return {
        ...catalogCache.data,
        opportunities: catalogCache.data.opportunities.map(evaluateOpportunityStatus),
      };
    }

    if (firestoreDb) {
      // Read from Firestore if populated, else fallback to seed catalog
      const careersSnap = await firestoreDb.collection('careers').get();
      if (!careersSnap.empty) {
        const [skillsSnap, coursesSnap, projectsSnap, oppSnap, jobsSnap] = await Promise.all([
          firestoreDb.collection('skills').get(),
          firestoreDb.collection('courses').get(),
          firestoreDb.collection('projects').get(),
          firestoreDb.collection('opportunities').get(),
          firestoreDb.collection('jobs').get(),
        ]);
        const data: RuntimeStoreData['catalog'] = {
          careers: careersSnap.docs.map((d) => d.data() as CareerRecord),
          skills: skillsSnap.empty ? SEED_SKILLS : skillsSnap.docs.map((d) => d.data() as SkillRecord),
          courses: coursesSnap.empty ? SEED_COURSES : coursesSnap.docs.map((d) => d.data() as CourseRecord),
          projects: projectsSnap.empty ? SEED_PROJECTS : projectsSnap.docs.map((d) => d.data() as ProjectRecord),
          opportunities: (oppSnap.empty
            ? SEED_OPPORTUNITIES
            : oppSnap.docs.map((d) => d.data() as OpportunityRecord)
          ).map(evaluateOpportunityStatus),
          jobs: jobsSnap.empty ? SEED_JOBS : jobsSnap.docs.map((d) => d.data() as JobRecord),
        };
        catalogCache = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
        return data;
      }
    }
    const local = loadLocalStore();
    const data = {
      ...local.catalog,
      opportunities: local.catalog.opportunities.map(evaluateOpportunityStatus),
    };
    catalogCache = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
    return data;
  },

  async registerLocalUser(email: string, password: string, displayName: string): Promise<LocalUserAccount> {
    const local = loadLocalStore();
    const normalized = email.trim().toLowerCase();
    const existing = Object.values(local.users).find((u) => u.email === normalized);
    if (existing) {
      throw new Error('An account with this email already exists.');
    }
    const uid = `local-${crypto.randomUUID().slice(0, 12)}`;
    const role: 'student' | 'admin' = env.adminEmails.includes(normalized) ? 'admin' : 'student';
    const user: LocalUserAccount = {
      uid,
      email: normalized,
      display_name: displayName.trim() || normalized.split('@')[0],
      role,
      passwordHash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    local.users[uid] = user;
    local.bundles[uid] = createFreshDemoBundle(uid, normalized, user.display_name);
    saveLocalStore(local);
    return user;
  },

  async loginLocalUser(email: string, password: string): Promise<LocalUserAccount> {
    const local = loadLocalStore();
    const normalized = email.trim().toLowerCase();
    const user = Object.values(local.users).find((u) => u.email === normalized);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }
    return user;
  },

  async getLocalUserByUid(uid: string): Promise<LocalUserAccount | null> {
    const local = loadLocalStore();
    return local.users[uid] || null;
  },

  async ensureStudentProfile(uid: string, email = '', displayName = 'Student'): Promise<StudentProfile> {
    const cleanEmail = email.trim();
    const cleanName = displayName.trim() || 'Student';
    const now = new Date().toISOString();

    if (shouldUseFirestore(uid) && firestoreDb) {
      const userRef = firestoreDb.collection('users').doc(uid);
      const profileRef = firestoreDb.collection('student_profiles').doc(uid);
      const lpRef = firestoreDb.collection('learning_progress').doc(uid);

      const [userSnap, profileSnap, lpSnap] = await Promise.all([
        userRef.get(),
        profileRef.get(),
        lpRef.get(),
      ]);

      if (!userSnap.exists) {
        await userRef.set(
          {
            uid,
            email: cleanEmail,
            display_name: cleanName,
            role: env.adminEmails.includes(cleanEmail.toLowerCase()) ? 'admin' : 'student',
            created_at: now,
            last_login_at: now,
          },
          { merge: true }
        );
      } else {
        const existingUser = (userSnap.data() || {}) as Record<string, unknown>;
        const userPatch: Record<string, unknown> = { last_login_at: now };
        if (!existingUser.email && cleanEmail) userPatch.email = cleanEmail;
        if ((!existingUser.display_name || existingUser.display_name === 'Student') && cleanName !== 'Student') {
          userPatch.display_name = cleanName;
        }
        await userRef.set(userPatch, { merge: true });
      }

      if (!profileSnap.exists) {
        const fresh = createFreshDemoBundle(uid, cleanEmail, cleanName);
        await Promise.all([
          profileRef.set(fresh.profile),
          lpSnap.exists ? Promise.resolve() : lpRef.set(fresh.learningProgress),
        ]);
        invalidateUserBundleCache(uid);
        return fresh.profile;
      }

      const existingProfile = profileSnap.data() as StudentProfile;
      const profilePatch: Partial<StudentProfile> = {};
      if (!existingProfile.email && cleanEmail) profilePatch.email = cleanEmail;
      if ((!existingProfile.display_name || existingProfile.display_name === 'Student') && cleanName !== 'Student') {
        profilePatch.display_name = cleanName;
      }
      if (!lpSnap.exists) {
        await lpRef.set(createFreshDemoBundle(uid, cleanEmail, cleanName).learningProgress);
      }
      if (Object.keys(profilePatch).length > 0) {
        profilePatch.updated_at = now;
        await profileRef.set(profilePatch, { merge: true });
        invalidateUserBundleCache(uid);
        return { ...existingProfile, ...profilePatch };
      }
      return existingProfile;
    }

    const local = loadLocalStore();
    if (!local.bundles[uid]) {
      local.bundles[uid] =
        uid === DEMO_STUDENT_UID
          ? createPopulatedDemoBundle()
          : createFreshDemoBundle(uid, cleanEmail, cleanName);
      saveLocalStore(local);
      return local.bundles[uid].profile;
    }

    const existing = local.bundles[uid].profile;
    let changed = false;
    if (!existing.email && cleanEmail) {
      existing.email = cleanEmail;
      changed = true;
    }
    if ((!existing.display_name || existing.display_name === 'Student') && cleanName !== 'Student') {
      existing.display_name = cleanName;
      changed = true;
    }
    if (changed) {
      existing.updated_at = now;
      saveLocalStore(local);
    }
    return existing;
  },

  async getUserBundle(uid: string, email = '', displayName = 'Student'): Promise<DemoUserBundle> {
    if (shouldUseFirestore(uid) && firestoreDb) {
      const cached = bundleCache.get(uid);
      if (cached && Date.now() < cached.expiresAt) {
        return structuredClone(cached.data);
      }

      const profileRef = firestoreDb.collection('student_profiles').doc(uid);
      const profileSnap = await profileRef.get();
      if (!profileSnap.exists) {
        await this.ensureStudentProfile(uid, email, displayName);
        const freshBundle = createFreshDemoBundle(uid, email, displayName);
        bundleCache.set(uid, {
          data: structuredClone(freshBundle),
          expiresAt: Date.now() + BUNDLE_CACHE_TTL_MS,
        });
        return freshBundle;
      }

      const [assessSnap, roadmapSnap, lpSnap, oppSnap, appSnap, resSnap] = await Promise.all([
        firestoreDb.collection('assessments').where('uid', '==', uid).get(),
        firestoreDb.collection('roadmaps').where('uid', '==', uid).get(),
        firestoreDb.collection('learning_progress').doc(uid).get(),
        firestoreDb.collection('saved_opportunities').where('uid', '==', uid).get(),
        firestoreDb.collection('applications').where('uid', '==', uid).get(),
        firestoreDb.collection('resumes').where('uid', '==', uid).get(),
      ]);

      const assessments = assessSnap.docs
        .map((d) => d.data() as AssessmentRecord)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      const roadmaps = roadmapSnap.docs
        .map((d) => d.data() as RoadmapRecord)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      const resumes = resSnap.docs
        .map((d) => d.data() as ResumeAnalysisRecord)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 5);

      const profileData = profileSnap.data() as StudentProfile & { project_progress?: ProjectProgressItem[] };
      const bundle: DemoUserBundle = {
        profile: profileData,
        assessment: assessments[0] || null,
        roadmap: roadmaps[0] || null,
        learningProgress: lpSnap.exists
          ? (lpSnap.data() as LearningProgress)
          : createFreshDemoBundle(uid, email, displayName).learningProgress,
        projectProgress: profileData.project_progress || [],
        savedOpportunityIds: oppSnap.docs.map((d) => String(d.data().opportunity_id)),
        applications: appSnap.docs.map((d) => d.data() as ApplicationRecord),
        resumes,
      };
      if (bundleCache.size >= 200) bundleCache.clear();
      bundleCache.set(uid, { data: structuredClone(bundle), expiresAt: Date.now() + BUNDLE_CACHE_TTL_MS });
      return bundle;
    }

    const local = loadLocalStore();
    if (!local.bundles[uid]) {
      local.bundles[uid] =
        uid === DEMO_STUDENT_UID
          ? createPopulatedDemoBundle()
          : createFreshDemoBundle(uid, email, displayName);
      saveLocalStore(local);
    }
    return local.bundles[uid];
  },

  async updateProfile(uid: string, patch: Partial<StudentProfile>): Promise<StudentProfile> {
    const updatedAt = new Date().toISOString();
    if (shouldUseFirestore(uid) && firestoreDb) {
      const ref = firestoreDb.collection('student_profiles').doc(uid);
      const current = await this.getUserBundle(uid);
      const next: StudentProfile = {
        ...current.profile,
        ...patch,
        uid,
        updated_at: updatedAt,
      };
      await ref.set(next, { merge: true });
      invalidateUserBundleCache(uid);
      return next;
    }

    const local = loadLocalStore();
    const bundle = local.bundles[uid] || createFreshDemoBundle(uid);
    bundle.profile = {
      ...bundle.profile,
      ...patch,
      uid,
      updated_at: updatedAt,
    };
    local.bundles[uid] = bundle;
    saveLocalStore(local);
    return bundle.profile;
  },

  async resetDemoWorkspace(variant: 'populated' | 'fresh'): Promise<DemoUserBundle> {
    const local = loadLocalStore();
    if (variant === 'populated') {
      local.bundles[DEMO_STUDENT_UID] = createPopulatedDemoBundle();
      saveLocalStore(local);
      return local.bundles[DEMO_STUDENT_UID];
    }
    local.bundles[DEMO_FRESH_UID] = createFreshDemoBundle(DEMO_FRESH_UID);
    saveLocalStore(local);
    return local.bundles[DEMO_FRESH_UID];
  },

  async saveAssessment(
    uid: string,
    assessment: AssessmentRecord,
    profileSync: Partial<StudentProfile>
  ): Promise<AssessmentRecord> {
    const now = new Date().toISOString();
    const activityItem = {
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      action: `Completed Career Discovery Assessment (Top match: ${assessment.top_recommendations[0]?.role_name || 'Updated'})`,
      timestamp: now,
    };

    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('assessments').doc(assessment.assessment_id).set(assessment);
      await this.updateProfile(uid, profileSync);
      const lpRef = firestoreDb.collection('learning_progress').doc(uid);
      const lpSnap = await lpRef.get();
      const lp = (lpSnap.data() as LearningProgress | undefined) || createFreshDemoBundle(uid).learningProgress;
      lp.activity_log = [activityItem, ...(lp.activity_log || [])].slice(0, 20);
      await lpRef.set(lp, { merge: true });
      invalidateUserBundleCache(uid);
      return assessment;
    }

    const local = loadLocalStore();
    const bundle = local.bundles[uid] || createFreshDemoBundle(uid);
    bundle.assessment = assessment;
    bundle.profile = {
      ...bundle.profile,
      ...profileSync,
      uid,
      updated_at: now,
    };
    bundle.learningProgress.activity_log = [
      activityItem,
      ...bundle.learningProgress.activity_log,
    ].slice(0, 20);
    local.bundles[uid] = bundle;
    saveLocalStore(local);
    return assessment;
  },

  async toggleSavedCareer(uid: string, careerId: string): Promise<string[]> {
    if (shouldUseFirestore(uid) && firestoreDb) {
      const snap = await firestoreDb
        .collection('assessments')
        .where('uid', '==', uid)
        .get();
      if (snap.empty) return [];
      const sorted = [...snap.docs].sort((a, b) =>
        String(b.data().created_at || '').localeCompare(String(a.data().created_at || ''))
      );
      const doc = sorted[0];
      const assess = doc.data() as AssessmentRecord;
      const exists = assess.saved_career_ids.includes(careerId);
      const next = exists
        ? assess.saved_career_ids.filter((id) => id !== careerId)
        : [...assess.saved_career_ids, careerId];
      await doc.ref.set({ saved_career_ids: next }, { merge: true });
      invalidateUserBundleCache(uid);
      return next;
    }

    const local = loadLocalStore();
    const bundle = local.bundles[uid] || createFreshDemoBundle(uid);
    if (!bundle.assessment) return [];
    const exists = bundle.assessment.saved_career_ids.includes(careerId);
    bundle.assessment.saved_career_ids = exists
      ? bundle.assessment.saved_career_ids.filter((id) => id !== careerId)
      : [...bundle.assessment.saved_career_ids, careerId];
    local.bundles[uid] = bundle;
    saveLocalStore(local);
    return bundle.assessment.saved_career_ids;
  },

  async saveRoadmap(uid: string, roadmap: RoadmapRecord): Promise<RoadmapRecord> {
    const now = new Date().toISOString();
    const activityItem = {
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      action: `Generated personalised career roadmap for ${roadmap.career_name}`,
      timestamp: now,
    };

    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('roadmaps').doc(roadmap.roadmap_id).set(roadmap);
      await this.updateProfile(uid, { target_career_id: roadmap.career_id });
      const lpRef = firestoreDb.collection('learning_progress').doc(uid);
      const lpSnap = await lpRef.get();
      const lp = (lpSnap.data() as LearningProgress | undefined) || createFreshDemoBundle(uid).learningProgress;
      lp.activity_log = [activityItem, ...(lp.activity_log || [])].slice(0, 20);
      await lpRef.set(lp, { merge: true });
      invalidateUserBundleCache(uid);
      return roadmap;
    }

    const local = loadLocalStore();
    const bundle = local.bundles[uid] || createFreshDemoBundle(uid);
    bundle.roadmap = roadmap;
    bundle.profile.target_career_id = roadmap.career_id;
    bundle.profile.updated_at = now;
    bundle.learningProgress.activity_log = [
      activityItem,
      ...bundle.learningProgress.activity_log,
    ].slice(0, 20);
    local.bundles[uid] = bundle;
    saveLocalStore(local);
    return roadmap;
  },

  async updateRoadmap(
    uid: string,
    patch: {
      short_term_goals?: string[];
      long_term_goals?: string[];
      milestoneId?: string;
      completed?: boolean;
      taskId?: string;
      taskStatus?: 'pending' | 'in_progress' | 'completed';
      evidence_note?: string;
      evidence_url?: string;
      rescheduleDueDate?: string;
      confirmReschedule?: boolean;
      addTask?: {
        milestoneId?: string;
        title: string;
        what_to_do: string;
        why_it_matters: string;
        completion_criteria: string;
        due_date: string;
        priority?: 'high' | 'medium' | 'low';
        linked_opportunity_id?: string;
        linked_job_id?: string;
      };
    }
  ): Promise<RoadmapRecord> {
    const now = new Date().toISOString();
    const bundle = await this.getUserBundle(uid);
    if (!bundle.roadmap) {
      throw new Error('No active roadmap found. Generate a roadmap first.');
    }

    if (patch.rescheduleDueDate && !patch.confirmReschedule) {
      throw new Error('Rescheduling requires explicit student confirmation (confirmReschedule: true).');
    }

    let activityAction: string | null = null;
    const completedProjectsMap = new Map(
      bundle.projectProgress.map((p) => [p.project_id, p])
    );
    const completedCoursesSet = new Set(bundle.learningProgress.completed_course_ids);

    const nextMilestones = bundle.roadmap.milestones.map((m, idx) => {
      // Optionally add a connected task to a target milestone (or first incomplete milestone)
      if (patch.addTask) {
        const targetMatch =
          (patch.addTask.milestoneId && m.id === patch.addTask.milestoneId) ||
          (!patch.addTask.milestoneId &&
            (m.id === (bundle.roadmap?.milestones.find((ms) => !ms.completed)?.id || bundle.roadmap?.milestones[0]?.id)));
        if (targetMatch && idx === bundle.roadmap!.milestones.findIndex((ms) => ms.id === m.id)) {
          const newTask = {
            id: `tsk-ext-${crypto.randomUUID().slice(0, 6)}`,
            title: patch.addTask.title,
            cadence: 'weekly' as const,
            what_to_do: patch.addTask.what_to_do,
            why_it_matters: patch.addTask.why_it_matters,
            completion_criteria: patch.addTask.completion_criteria,
            status: 'pending' as const,
            priority: patch.addTask.priority || ('medium' as const),
            start_date: now.slice(0, 10),
            due_date: patch.addTask.due_date,
            reminder_enabled: true,
            ...(patch.addTask.linked_opportunity_id
              ? { linked_opportunity_id: patch.addTask.linked_opportunity_id }
              : {}),
            ...(patch.addTask.linked_job_id ? { linked_job_id: patch.addTask.linked_job_id } : {}),
          };
          activityAction = `Connected task "${patch.addTask.title}" to roadmap milestone "${m.title}"`;
          return {
            ...m,
            tasks: [...(m.tasks || []), newTask],
          };
        }
      }

      if (patch.milestoneId && m.id === patch.milestoneId) {
        // Reschedule milestone or task with confirmation
        if (patch.rescheduleDueDate && patch.confirmReschedule && !patch.taskId) {
          const originalDue = m.original_due_date || m.due_date;
          activityAction = `Rescheduled milestone "${m.title}" from ${originalDue || 'unscheduled'} to ${patch.rescheduleDueDate}`;
          return {
            ...m,
            ...(originalDue ? { original_due_date: originalDue } : {}),
            due_date: patch.rescheduleDueDate,
          };
        }

        // Update specific task within milestone
        if (patch.taskId && Array.isArray(m.tasks)) {
          const nextTasks = m.tasks.map((t) => {
            if (t.id !== patch.taskId) return t;
            if (patch.rescheduleDueDate && patch.confirmReschedule) {
              const orig = t.original_due_date || t.due_date;
              activityAction = `Rescheduled task "${t.title}" to ${patch.rescheduleDueDate}`;
              return {
                ...t,
                ...(orig ? { original_due_date: orig } : {}),
                due_date: patch.rescheduleDueDate,
              };
            }

            const nextStatus = patch.taskStatus || t.status;
            const nextNote =
              patch.evidence_note !== undefined ? patch.evidence_note.trim() : t.evidence_note;
            const nextUrl =
              patch.evidence_url !== undefined ? patch.evidence_url.trim() : t.evidence_url;

            if (nextStatus === 'completed' && t.requires_evidence) {
              const linkedProjDone =
                t.linked_project_id &&
                completedProjectsMap.get(t.linked_project_id)?.status === 'completed';
              const linkedCourseDone =
                t.linked_course_id && completedCoursesSet.has(t.linked_course_id);
              const hasEvidence =
                Boolean(nextNote && nextNote.length >= 8) ||
                Boolean(nextUrl && /^https?:\/\//i.test(nextUrl)) ||
                linkedProjDone ||
                linkedCourseDone;
              if (!hasEvidence) {
                throw new Error(
                  `Cannot complete "${t.title}" without completion evidence: submit a deliverable note (>= 8 chars) or valid repository/demo URL, or complete the linked project.`
                );
              }
            }

            if (nextStatus === 'completed') {
              activityAction = `Completed roadmap task: ${t.title}`;
              return {
                ...t,
                status: 'completed' as const,
                ...(nextNote ? { evidence_note: nextNote } : {}),
                ...(nextUrl ? { evidence_url: nextUrl } : {}),
                completed_at: now,
              };
            }
            const { completed_at: _c, ...restTask } = t;
            if (nextStatus === 'in_progress') {
              activityAction = `Started roadmap task: ${t.title}`;
            }
            return {
              ...restTask,
              status: nextStatus,
              ...(nextNote ? { evidence_note: nextNote } : {}),
              ...(nextUrl ? { evidence_url: nextUrl } : {}),
            };
          });

          const allTasksDone = nextTasks.length > 0 && nextTasks.every((t) => t.status === 'completed');
          const anyActive = nextTasks.some((t) => t.status !== 'pending');
          return {
            ...m,
            tasks: nextTasks,
            status: allTasksDone ? ('completed' as const) : anyActive ? ('in_progress' as const) : ('not_started' as const),
          };
        }

        // Toggle whole milestone completion
        const done = patch.completed ?? !m.completed;
        if (done) {
          activityAction = `Completed milestone: ${m.title}`;
          return {
            ...m,
            completed: true,
            status: 'completed' as const,
            completed_at: now,
          };
        }
        const { completed_at: _removed, ...rest } = m;
        return {
          ...rest,
          completed: false,
          status: m.tasks?.some((t) => t.status !== 'pending') ? ('in_progress' as const) : ('not_started' as const),
        };
      }
      return m;
    });

    const nextRoadmap: RoadmapRecord = {
      ...bundle.roadmap,
      short_term_goals: patch.short_term_goals ?? bundle.roadmap.short_term_goals,
      long_term_goals: patch.long_term_goals ?? bundle.roadmap.long_term_goals,
      milestones: nextMilestones,
      updated_at: now,
    };

    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('roadmaps').doc(nextRoadmap.roadmap_id).set(nextRoadmap, { merge: true });
      if (activityAction) {
        await this.updateLearningProgress(uid, { newActivity: activityAction });
      }
      invalidateUserBundleCache(uid);
      return nextRoadmap;
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    current.roadmap = nextRoadmap;
    if (activityAction) {
      current.learningProgress.activity_log = [
        {
          id: `act-${crypto.randomUUID().slice(0, 6)}`,
          action: activityAction,
          timestamp: now,
        },
        ...current.learningProgress.activity_log,
      ].slice(0, 20);
    }
    local.bundles[uid] = current;
    saveLocalStore(local);
    return nextRoadmap;
  },

  async addCatalogRecords(
    category: DatasetCategory,
    records: (CareerRecord | CourseRecord | OpportunityRecord | ProjectRecord | JobRecord)[],
    report: ImportValidationReport
  ): Promise<void> {
    invalidateCatalogCache();
    if (firestoreDb) {
      const batch = firestoreDb.batch();
      const idFieldMap: Record<DatasetCategory, string> = {
        careers: 'career_id',
        courses: 'course_id',
        opportunities: 'opportunity_id',
        projects: 'project_id',
        jobs: 'job_id',
      };
      const idField = idFieldMap[category];
      for (const rec of records) {
        const docId = String((rec as unknown as Record<string, unknown>)[idField] || crypto.randomUUID());
        batch.set(firestoreDb.collection(category).doc(docId), rec, { merge: true });
      }
      batch.set(firestoreDb.collection('import_logs').doc(report.import_id), report);
      await batch.commit();
      return;
    }

    const local = loadLocalStore();
    if (category === 'careers') local.catalog.careers.push(...(records as CareerRecord[]));
    if (category === 'courses') local.catalog.courses.push(...(records as CourseRecord[]));
    if (category === 'opportunities') local.catalog.opportunities.push(...(records as OpportunityRecord[]));
    if (category === 'projects') local.catalog.projects.push(...(records as ProjectRecord[]));
    if (category === 'jobs') local.catalog.jobs.push(...(records as JobRecord[]));
    local.importLogs = [report, ...(local.importLogs || [])].slice(0, 50);
    saveLocalStore(local);
  },

  async getImportLogs(): Promise<ImportValidationReport[]> {
    if (firestoreDb) {
      const snap = await firestoreDb
        .collection('import_logs')
        .orderBy('imported_at', 'desc')
        .limit(25)
        .get();
      return snap.docs.map((d) => d.data() as ImportValidationReport);
    }
    const local = loadLocalStore();
    return local.importLogs || [];
  },

  async updateLearningProgress(
    uid: string,
    patch: Partial<LearningProgress> & { newActivity?: string }
  ): Promise<LearningProgress> {
    const now = new Date().toISOString();
    const bundle = await this.getUserBundle(uid);
    const next: LearningProgress = {
      ...bundle.learningProgress,
      ...patch,
      uid,
    };
    if (patch.newActivity) {
      next.activity_log = [
        { id: `act-${crypto.randomUUID().slice(0, 6)}`, action: patch.newActivity, timestamp: now },
        ...next.activity_log,
      ].slice(0, 20);
    }

    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('learning_progress').doc(uid).set(next, { merge: true });
      invalidateUserBundleCache(uid);
      return next;
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    current.learningProgress = next;
    local.bundles[uid] = current;
    saveLocalStore(local);
    return next;
  },

  async getAgentMessages(uid: string): Promise<AgentMessage[]> {
    if (shouldUseFirestore(uid) && firestoreDb) {
      const doc = await firestoreDb.collection('ai_conversations').doc(uid).get();
      if (!doc.exists) return [];
      return (doc.data()?.messages as AgentMessage[]) || [];
    }
    const local = loadLocalStore();
    return local.conversations?.[uid] || [];
  },

  async saveAgentMessages(uid: string, messages: AgentMessage[]): Promise<void> {
    const trimmed = messages.slice(-40);
    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('ai_conversations').doc(uid).set(
        { uid, messages: trimmed, updated_at: new Date().toISOString() },
        { merge: true }
      );
      return;
    }
    const local = loadLocalStore();
    local.conversations = local.conversations || {};
    local.conversations[uid] = trimmed;
    saveLocalStore(local);
  },

  async upsertProjectProgress(uid: string, item: ProjectProgressItem): Promise<ProjectProgressItem[]> {
    const now = new Date().toISOString();
    const bundle = await this.getUserBundle(uid);
    const existing = bundle.projectProgress.filter((p) => p.project_id !== item.project_id);
    const nextList = [{ ...item, updated_at: now }, ...existing];
    const act = {
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      action: `Project "${item.project_id}" marked ${item.status.replace('_', ' ')}`,
      timestamp: now,
    };

    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('student_profiles').doc(uid).set(
        { project_progress: nextList, updated_at: now },
        { merge: true }
      );
      await this.updateLearningProgress(uid, { newActivity: act.action });
      invalidateUserBundleCache(uid);
      return nextList;
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    current.projectProgress = nextList;
    current.learningProgress.activity_log = [act, ...current.learningProgress.activity_log].slice(0, 20);
    local.bundles[uid] = current;
    saveLocalStore(local);
    return nextList;
  },

  async toggleSavedOpportunity(uid: string, opportunityId: string): Promise<string[]> {
    const now = new Date().toISOString();
    if (shouldUseFirestore(uid) && firestoreDb) {
      const col = firestoreDb.collection('saved_opportunities');
      const snap = await col
        .where('uid', '==', uid)
        .where('opportunity_id', '==', opportunityId)
        .get();
      if (!snap.empty) {
        await Promise.all(snap.docs.map((d) => d.ref.delete()));
      } else {
        await col.add({ uid, opportunity_id: opportunityId, saved_at: now, reminder_enabled: true });
      }
      invalidateUserBundleCache(uid);
      const allSnap = await col.where('uid', '==', uid).get();
      return allSnap.docs.map((d) => String(d.data().opportunity_id));
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    const exists = current.savedOpportunityIds.includes(opportunityId);
    current.savedOpportunityIds = exists
      ? current.savedOpportunityIds.filter((id) => id !== opportunityId)
      : [...current.savedOpportunityIds, opportunityId];
    if (!exists) {
      current.learningProgress.activity_log = [
        {
          id: `act-${crypto.randomUUID().slice(0, 6)}`,
          action: `Bookmarked opportunity: ${opportunityId}`,
          timestamp: now,
        },
        ...current.learningProgress.activity_log,
      ].slice(0, 20);
    }
    local.bundles[uid] = current;
    saveLocalStore(local);
    return current.savedOpportunityIds;
  },

  async saveResumeAnalysis(uid: string, record: ResumeAnalysisRecord): Promise<ResumeAnalysisRecord[]> {
    const now = new Date().toISOString();
    if (shouldUseFirestore(uid) && firestoreDb) {
      await firestoreDb.collection('resumes').doc(record.resume_id).set(record);
      await this.updateLearningProgress(uid, {
        newActivity: `Analysed resume "${record.filename}" for ${record.target_role}`,
      });
      invalidateUserBundleCache(uid);
      const snap = await firestoreDb
        .collection('resumes')
        .where('uid', '==', uid)
        .get();
      return snap.docs
        .map((d) => d.data() as ResumeAnalysisRecord)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 5);
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    current.resumes = [record, ...current.resumes].slice(0, 5);
    current.learningProgress.activity_log = [
      {
        id: `act-${crypto.randomUUID().slice(0, 6)}`,
        action: `Analysed resume "${record.filename}" for ${record.target_role}`,
        timestamp: now,
      },
      ...current.learningProgress.activity_log,
    ].slice(0, 20);
    local.bundles[uid] = current;
    saveLocalStore(local);
    return current.resumes;
  },

  async upsertApplication(uid: string, app: ApplicationRecord): Promise<ApplicationRecord[]> {
    const now = new Date().toISOString();
    const record: ApplicationRecord = { ...app, uid, updated_at: now };

    if (shouldUseFirestore(uid) && firestoreDb) {
      const ref = firestoreDb.collection('applications').doc(record.application_id);
      const existing = await ref.get();
      if (existing.exists && existing.data()?.uid !== uid) {
        throw new Error('Unauthorized application update.');
      }
      await ref.set(record, { merge: true });
      await this.updateLearningProgress(uid, {
        newActivity: `Application "${record.role}" at ${record.company} set to ${record.status}`,
      });
      invalidateUserBundleCache(uid);
      const snap = await firestoreDb.collection('applications').where('uid', '==', uid).get();
      return snap.docs.map((d) => d.data() as ApplicationRecord);
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    const others = current.applications.filter(
      (a) => a.application_id !== record.application_id && a.job_id !== record.job_id
    );
    current.applications = [record, ...others];
    current.learningProgress.activity_log = [
      {
        id: `act-${crypto.randomUUID().slice(0, 6)}`,
        action: `Application "${record.role}" at ${record.company} set to ${record.status}`,
        timestamp: now,
      },
      ...current.learningProgress.activity_log,
    ].slice(0, 20);
    local.bundles[uid] = current;
    saveLocalStore(local);
    return current.applications;
  },

  async deleteApplication(uid: string, applicationId: string): Promise<ApplicationRecord[]> {
    if (shouldUseFirestore(uid) && firestoreDb) {
      const ref = firestoreDb.collection('applications').doc(applicationId);
      const existing = await ref.get();
      if (existing.exists && existing.data()?.uid !== uid) {
        throw new Error('Unauthorized application deletion.');
      }
      if (existing.exists) {
        await ref.delete();
        invalidateUserBundleCache(uid);
      }
      const snap = await firestoreDb.collection('applications').where('uid', '==', uid).get();
      return snap.docs.map((d) => d.data() as ApplicationRecord);
    }

    const local = loadLocalStore();
    const current = local.bundles[uid] || createFreshDemoBundle(uid);
    current.applications = current.applications.filter((a) => a.application_id !== applicationId);
    local.bundles[uid] = current;
    saveLocalStore(local);
    return current.applications;
  },
};
