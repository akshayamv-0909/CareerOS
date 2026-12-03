import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env, getServiceStatus, isFirebaseConfigured } from './config/env.js';
import { store } from './services/store.js';
import { authRouter } from './routes/authRoutes.js';
import { workspaceRouter } from './routes/workspaceRoutes.js';
import { discoverRouter } from './routes/discoverRoutes.js';
import { roadmapRouter } from './routes/roadmapRoutes.js';
import { adminRouter } from './routes/adminRoutes.js';
import { agentRouter } from './routes/agentRoutes.js';
import {
  buildRouter,
  identityRouter,
  jobsRouter,
  learnRouter,
  opportunitiesRouter,
} from './routes/modulesRoutes.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Health & Service Status
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString(), status: getServiceStatus() });
});

app.get('/api/status', (_req, res) => {
  res.json(getServiceStatus());
});

// Auth & Workspace APIs
app.use('/api/auth', authRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/api/discover', discoverRouter);
app.use('/api/roadmap', roadmapRouter);
app.use('/api/admin', adminRouter);
app.use('/api/agent', agentRouter);
app.use('/api/learn', learnRouter);
app.use('/api/build', buildRouter);
app.use('/api/opportunities', opportunitiesRouter);
app.use('/api/identity', identityRouter);
app.use('/api/jobs', jobsRouter);

// Public Career Exploration Preview endpoints (reads live Firestore catalog when configured)
app.get('/api/public/careers', async (_req, res) => {
  const catalog = await store.getCatalog();
  res.json({ careers: catalog.careers, skills: catalog.skills });
});

app.get('/api/public/catalog-summary', async (_req, res) => {
  const catalog = await store.getCatalog();
  res.json({
    careersCount: catalog.careers.length,
    coursesCount: catalog.courses.length,
    projectsCount: catalog.projects.length,
    opportunitiesCount: catalog.opportunities.length,
  });
});

// Serve built client in production (supports both tsx src/ and compiled dist/server/src/)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const candidateDistPaths = [
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(process.cwd(), '../client/dist'),
];
const clientDistPath = candidateDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (clientDistPath) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

app.listen(env.port, '0.0.0.0', () => {
  const status = getServiceStatus();
  console.log(`CareerOS server running on http://0.0.0.0:${env.port} [mode=${status.mode}]`);
  if (isFirebaseConfigured()) {
    store.ensureFirestoreCatalogSeeded().catch((err) => {
      console.warn('Firestore auto-seed warning:', err instanceof Error ? err.message : err);
    });
  }
});
