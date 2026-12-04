import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { isFirebaseConfigured } from '../config/env.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { ingestDataset, parseRawDataset } from '../services/ingestion.js';
import { store } from '../services/store.js';
import type { DatasetCategory } from '../../../shared/types.js';

export const adminRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext && ext !== '.csv' && ext !== '.json') {
      return cb(new Error('Only .csv or .json dataset files are allowed.'));
    }
    cb(null, true);
  },
});

const VALID_CATEGORIES: DatasetCategory[] = [
  'careers',
  'courses',
  'opportunities',
  'projects',
  'jobs',
];

adminRouter.use(requireAuth);

// Read access: allowed for admins and Demo Mode inspection.
// Write access (POST /import): strictly requires admin role whenever Firebase is configured.
function requireAdminReadOrDemo(req: AuthenticatedRequest, res: any, next: any) {
  const user = req.authUser;
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  if (isFirebaseConfigured() && !user.isDemo && user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required for dataset management.' });
  }
  return next();
}

function requireAdminWrite(req: AuthenticatedRequest, res: any, next: any) {
  const user = req.authUser;
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  if (isFirebaseConfigured() && (user.isDemo || user.role !== 'admin')) {
    return res.status(403).json({
      error: 'Dataset imports in live Firestore mode require an authenticated admin account (ADMIN_EMAILS).',
    });
  }
  return next();
}

adminRouter.use(requireAdminReadOrDemo);

adminRouter.get('/datasets', async (_req, res, next) => {
  try {
    const [catalog, importLogs] = await Promise.all([store.getCatalog(), store.getImportLogs()]);
    res.json({
      catalog,
      importLogs,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/import', requireAdminWrite, upload.single('file'), async (req, res) => {
  try {
    const category = String(req.body?.category || '').trim() as DatasetCategory;
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Valid category is required (careers, courses, opportunities, projects, jobs).' });
    }

    let rawContent = '';
    let filename = 'inline-upload.json';
    let format: 'csv' | 'json' = 'json';

    if (req.file) {
      filename = path.basename(req.file.originalname || 'upload.json').replace(/[^\w.\- ]/g, '_');
      rawContent = req.file.buffer.toString('utf-8');
      format = filename.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
    } else if (typeof req.body?.content === 'string') {
      rawContent = req.body.content;
      format = req.body?.format === 'csv' ? 'csv' : 'json';
      filename = path.basename(String(req.body?.filename || `manual.${format}`)).replace(/[^\w.\- ]/g, '_');
    } else {
      return res.status(400).json({ error: 'Provide a CSV/JSON file upload or content payload.' });
    }

    const rows = parseRawDataset(rawContent, format);
    const report = await ingestDataset(category, rows, filename);
    return res.status(201).json({ report });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to parse or validate dataset payload',
    });
  }
});
