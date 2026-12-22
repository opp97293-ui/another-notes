import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  handlePublicDownloadEndpoint,
  handlePublicFolderEndpoint,
} from './src/utils/publicDriveHandlers.ts';
import {
  handleAuthLoginEndpoint,
  handleAuthSetupEndpoint,
  handleAuthStatusEndpoint,
  handleAuthVerifyEndpoint,
} from './src/utils/teamAuthServer.ts';
import { handleShortenEndpoint } from './src/utils/shortenerServer.ts';
import { handleLinksEndpoint } from './src/utils/linkHistoryServer.ts';
import { handleMarketingEndpoint } from './src/utils/marketingServer.ts';
import {
  handleDemoPdfEndpoint,
  handleDemoSignEndpoint,
} from './src/utils/demoPdfServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/api/auth/status', (req, res) => {
    void handleAuthStatusEndpoint(req, res);
  });

  app.post('/api/auth/setup', (req, res) => {
    void handleAuthSetupEndpoint(req, res);
  });

  app.post('/api/auth/login', (req, res) => {
    void handleAuthLoginEndpoint(req, res);
  });

  app.get('/api/auth/verify', (req, res) => {
    void handleAuthVerifyEndpoint(req, res);
  });

  app.post('/api/shorten', (req, res) => {
    void handleShortenEndpoint(req, res);
  });

  app.get('/api/links', (req, res) => {
    void handleLinksEndpoint(req, res);
  });

  app.post('/api/links', (req, res) => {
    void handleLinksEndpoint(req, res);
  });

  app.get('/api/marketing', (req, res) => {
    void handleMarketingEndpoint(req, res);
  });

  app.post('/api/marketing', (req, res) => {
    void handleMarketingEndpoint(req, res);
  });

  app.get('/api/public-drive/folder', (req, res) => {
    void handlePublicFolderEndpoint(req, res);
  });

  app.get('/api/public-drive/download', (req, res) => {
    void handlePublicDownloadEndpoint(req, res);
  });

  app.post('/api/demo/sign', (req, res) => {
    void handleDemoSignEndpoint(req, res);
  });

  app.get('/api/demo-pdf', (req, res) => {
    void handleDemoPdfEndpoint(req, res);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
