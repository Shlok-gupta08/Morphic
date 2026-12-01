import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { checkDependencies } from './utils/deps.js';
import { startTempCleanup } from './utils/tempfile.js';

import mergeRoutes from './routes/merge.js';
import splitRoutes from './routes/split.js';
import convertRoutes from './routes/convert.js';
import pdfRoutes from './routes/pdf.js';
import ocrRoutes from './routes/ocr.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// ─── Middleware ───────────────────────────────────────────

app.use(cors({ exposedHeaders: ['Content-Disposition', 'X-Original-Size', 'X-Compressed-Size'] }));
app.use(express.json({ limit: config.uploadLimit }));
app.use(express.urlencoded({ extended: true, limit: config.uploadLimit }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB
});

// ─── API Routes ──────────────────────────────────────────

app.use('/api/merge', upload.array('files', 100), mergeRoutes);
app.use('/api/split', upload.single('file'), splitRoutes);
app.use('/api/convert', upload.fields([{ name: 'file', maxCount: 1 }, { name: 'files', maxCount: 100 }]), convertRoutes);
app.use('/api/pdf', upload.single('file'), pdfRoutes);
app.use('/api/ocr', upload.single('file'), ocrRoutes);

// ─── Health & Info ───────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ 
    status: 'ok', 
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    memory: process.memoryUsage(),
    env: process.env.NODE_ENV || 'development'
  });
});

app.get('/api/deps', (_req, res) => {
  const deps = checkDependencies();
  res.json({ dependencies: deps });
});

app.use('/api', (_req, res) => { res.status(404).json({ error: 'API endpoint not found' }); });
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err instanceof multer.MulterError ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : err.status || 500;
  res.status(status).json({ error: err.message || 'Request failed' });
});

// ─── Serve React Frontend (production) ───────────────────

const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // Catch-all route for SPA client-side routing (Express 5 syntax)
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
  logger.info('Serving frontend from client/dist');
}

// ─── Start ───────────────────────────────────────────────

const HOST = process.env.HOST || '0.0.0.0';
export function startServer() {
return app.listen(config.port, HOST, () => {
  logger.info(`╔══════════════════════════════════════════╗`);
  logger.info(`║  File Converter running on port ${config.port}      ║`);
  logger.info(`║  http://${HOST}:${config.port}                  ║`);
  logger.info(`╚══════════════════════════════════════════╝`);

  // Check dependencies
  logger.info('Checking external dependencies...');
  checkDependencies();

  // Start temp file cleanup
  startTempCleanup();
});

}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer();

export default app;
