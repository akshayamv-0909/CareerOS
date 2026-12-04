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

async function main() {
  if (!isFirebaseConfigured()) {
    console.error(
      'ERROR: Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) are not configured in .env.'
    );
    process.exit(1);
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.firebaseProjectId,
        clientEmail: env.firebaseClientEmail,
        privateKey: env.firebasePrivateKey,
      }),
    });
  }

  const db = admin.firestore();
  const collections: Array<{ name: string; idField: string; rows: any[] }> = [
    { name: 'careers', idField: 'career_id', rows: SEED_CAREERS },
    { name: 'skills', idField: 'skill_id', rows: SEED_SKILLS },
    { name: 'courses', idField: 'course_id', rows: SEED_COURSES },
    { name: 'projects', idField: 'project_id', rows: SEED_PROJECTS },
    { name: 'opportunities', idField: 'opportunity_id', rows: SEED_OPPORTUNITIES },
    { name: 'jobs', idField: 'job_id', rows: SEED_JOBS },
  ];

  for (const col of collections) {
    const batch = db.batch();
    for (const row of col.rows) {
      const docId = String(row[col.idField]);
      batch.set(db.collection(col.name).doc(docId), row, { merge: true });
    }
    await batch.commit();
    console.log(`Seeded ${col.rows.length} records into Firestore collection "${col.name}".`);
  }

  const cleanupBatch = db.batch();
  for (const oldOppId of ['sample-campus-ideathon']) {
    cleanupBatch.delete(db.collection('opportunities').doc(oldOppId));
  }
  for (const oldJobId of [
    'sample-job-ml-intern',
    'sample-job-fullstack-intern',
    'sample-job-data-analyst',
    'sample-job-cloud-intern',
  ]) {
    cleanupBatch.delete(db.collection('jobs').doc(oldJobId));
  }
  await cleanupBatch.commit();
  console.log('Cleaned up legacy fake sample opportunity/job fixtures from Firestore.');

  console.log('Firestore catalog seeding complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
