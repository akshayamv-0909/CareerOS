import compression from 'compression';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env, getServiceStatus, isFirebaseConfigured } from './config/env.js';
import { adminRouter } from './routes/adminRoutes.js';
import { agentRouter } from './routes/agentRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { discoverRouter } from './routes/discoverRoutes.js';
import {
  buildRouter,
  identityRouter,
  jobsRouter,
  learnRouter,
  opportunitiesRouter,
} from './routes/modulesRoutes.js';
import { roadmapRouter } from './routes/roadmapRoutes.js';
import { workspaceRouter } from './routes/workspaceRoutes.js';
import {
  getFirebaseDiagnostics,
  getFirebaseRuntimeStatus,
  store,
} from './services/store.js';

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (env.nodeEnv === 'test') return next();
    const key = req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
    return next();
  };
}

export function createApp() {
  const app = express();
  const allowedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.disable('x-powered-by');
  app.use(compression());
  app.use(
    cors(
      allowedOrigins.length > 0
        ? {
            origin: (origin, cb) => {
              if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
              return cb(new Error('Origin not allowed by CORS policy'));
            },
            credentials: true,
          }
        : undefined
    )
  );
  app.use(express.json({ limit: '5mb' }));

  // Baseline security headers (preserving Firebase popup compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  function buildLiveServiceStatus() {
    const base = getServiceStatus();
    const rt = getFirebaseRuntimeStatus();
    const firebaseReady = isFirebaseConfigured() && rt.initialized;
    return {
      ...base,
      firebaseConfigured: firebaseReady,
      mode: firebaseReady && base.geminiConfigured ? ('live' as const) : ('demo' as const),
      firebaseProjectId: rt.projectId,
      firestoreConnected: rt.firestoreConnected,
    };
  }

  // Health & Service Status
  app.get('/api/health', async (req, res) => {
    let firestoreDiagnostic = null;
    if (req.query.verify === 'firestore') {
      firestoreDiagnostic = await store.runFirestoreDiagnosticWriteRead();
    }
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      status: buildLiveServiceStatus(),
      firebaseDiagnostics: getFirebaseDiagnostics(),
      ...(firestoreDiagnostic ? { firestoreDiagnostic } : {}),
    });
  });

  app.get('/api/health/firestore', async (_req, res) => {
    const diagnostic = await store.runFirestoreDiagnosticWriteRead();
    res.status(diagnostic.connected ? 200 : 503).json({
      ...diagnostic,
      firebaseDiagnostics: getFirebaseDiagnostics(),
    });
  });

  app.get('/api/status', (_req, res) => {
    res.json(buildLiveServiceStatus());
  });

  // Rate-limited sensitive endpoints
  const authLimiter = createRateLimiter(60, 60_000);
  const agentLimiter = createRateLimiter(45, 60_000);

  // Auth & Workspace APIs
  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/workspace', workspaceRouter);
  app.use('/api/discover', discoverRouter);
  app.use('/api/roadmap', roadmapRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/agent', agentLimiter, agentRouter);
  app.use('/api/learn', learnRouter);
  app.use('/api/build', buildRouter);
  app.use('/api/opportunities', opportunitiesRouter);
  app.use('/api/identity', identityRouter);
  app.use('/api/jobs', jobsRouter);

  // Public Career Exploration Preview endpoints
  app.get('/api/public/careers', async (_req, res, next) => {
    try {
      const catalog = await store.getCatalog();
      res.json({ careers: catalog.careers, skills: catalog.skills });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/catalog-summary', async (_req, res, next) => {
    try {
      const catalog = await store.getCatalog();
      res.json({
        careersCount: catalog.careers.length,
        coursesCount: catalog.courses.length,
        projectsCount: catalog.projects.length,
        opportunitiesCount: catalog.opportunities.length,
      });
    } catch (err) {
      next(err);
    }
  });

  // Serve built client in production
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidateDistPaths = [
    path.resolve(__dirname, '../../../client/dist'),
    path.resolve(__dirname, '../../../../client/dist'),
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
  ];
  const clientDistPath = candidateDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (clientDistPath) {
    const assetsDir = path.join(clientDistPath, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, { maxAge: '1y', immutable: true })
      );
    }
    app.use(express.static(clientDistPath, { maxAge: '5m' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  // Centralized safe error handler (never leaks stack traces in JSON)
  app.use((err: Error & { code?: string; status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size limit.' });
    }
    if (err.message?.includes('Only ') || err.message?.includes('CORS policy')) {
      return res.status(400).json({ error: err.message });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    console.error('Unhandled API error:', err.message);
    return res.status(err.status && err.status >= 400 && err.status < 500 ? err.status : 500).json({
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}
