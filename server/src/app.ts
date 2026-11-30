import express from 'express';
import { projectsRouter } from './projects.js';
import { createDrawingStore, MAX_PDF_BYTES, type DrawingStore } from './drawings.js';
import { createStampStore, type StampStore } from './stamps.js';
import { stampRoutes } from './stampRoutes.js';
import { HttpError } from './httpError.js';
import { readPageCount } from './pdfMetadata.js';

export function createApp(providedStore?: DrawingStore, providedStamps?: StampStore) {
  const app = express();
  app.disable('x-powered-by');
  let store = providedStore;
  const drawings = () => store ??= createDrawingStore();
  let stampStore = providedStamps;
  // Local development only until login/project permissions are implemented.
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
      (origin && !['http://127.0.0.1:5173', 'http://localhost:5173'].includes(origin))) {
      res.status(403).json({ error: 'Only the local app can use this development API.' });
      return;
    }
    next();
  });
  app.use('/api/sheets', (req, res, next) => {
    const projectId = req.query.projectId;
    if (projectId !== undefined && (typeof projectId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId))) {
      res.status(400).json({ error: 'Choose a valid project.' }); return;
    }
    next();
  });
  app.use('/api/projects', projectsRouter);
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'punch-list-api' }));
  app.get('/api/sheets', async (req, res, next) => {
    try { res.json(await drawings().list(typeof req.query.projectId === 'string' ? req.query.projectId : undefined)); } catch (error) { next(error); }
  });
  app.post('/api/sheets', express.raw({ type: 'application/pdf', limit: MAX_PDF_BYTES }), async (req, res, next) => {
    const filename = typeof req.query.filename === 'string' ? req.query.filename.trim() : '';
    if (!filename || filename.length > 255 || !filename.toLowerCase().endsWith('.pdf')) {
      res.status(400).json({ error: 'Choose a PDF filename of at most 255 characters.' }); return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.subarray(0, 5).toString() !== '%PDF-') {
      res.status(400).json({ error: 'The file must be a nonempty PDF.' }); return;
    }
    try {
      const pageCount = await readPageCount(req.body);
      res.status(201).json(await drawings().save(filename, req.body, pageCount, typeof req.query.projectId === 'string' ? req.query.projectId : undefined));
    } catch (error) { next(error); }
  });
  app.get('/api/sheets/:id/file', async (req, res, next) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
      res.status(400).json({ error: 'Invalid drawing ID.' }); return;
    }
    try {
      const file = await drawings().open(req.params.id, typeof req.query.projectId === 'string' ? req.query.projectId : undefined);
      if (!file) { res.status(404).json({ error: 'Drawing not found.' }); return; }
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/pdf').send(Buffer.from(file.bytes));
    } catch (error) { next(error); }
  });
  app.use('/api', stampRoutes(() => stampStore ??= createStampStore()));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not implemented' }));
  const errorHandler: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
    if (error.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON request.' }); return; }
    if (error.type === 'entity.too.large') {
      res.status(413).json({ error: error.limit === MAX_PDF_BYTES ? 'PDFs must be 10 MB or smaller.' : 'Stamp requests must be 16 KB or smaller.' }); return;
    }
    if (!providedStore && !providedStamps && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY)) {
      res.status(503).json({ error: 'Supabase is not configured. Follow README.md and restart the backend.' }); return;
    }
    console.error('Drawing/stamp request failed:', error.message ?? 'Unknown service error');
    res.status(502).json({ error: 'Could not access saved drawings or stamps. Check the Supabase setup and stamp migration, then reload.' });
  };
  app.use(errorHandler);
  return app;
}
export const app = createApp();
