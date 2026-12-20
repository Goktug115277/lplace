import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import canvasHandler from '../api/canvas.js';
import pixelHandler from '../api/pixel.js';
import healthHandler from '../api/health.js';
import uploadHandler from '../api/upload.js';
import { saveCanvasToDisk } from '../api/_store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json());

app.get('/api/canvas', canvasHandler);
app.post('/api/pixel', pixelHandler);
app.post('/api/upload', uploadHandler);
app.get('/api/health', healthHandler);

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const server = http.createServer(app);

function handleShutdown() {
  saveCanvasToDisk(true);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(0);
  }, 2000).unref();
}

process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

server.listen(PORT, () => {
  console.log(`lplace server running at http://localhost:${PORT}`);
});
