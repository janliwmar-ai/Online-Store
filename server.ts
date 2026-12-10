import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiRouter } from './src/server/routes.ts';
import { db } from './src/server/db.ts';
import { injectProductSocialMetadata } from './src/server/ogMeta.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProduction = process.env.NODE_ENV === 'production';

  // Wait for authoritative Cloud Firestore synchronization before listening
  try {
    await db.ready();
  } catch (err) {
    console.warn('Initial Cloud Firestore sync notice:', err);
  }

  // Body parsers with rawBody capture for payment webhook HMAC verification and proof uploads
  app.use(
    express.json({
      limit: '20mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Mount API endpoints
  app.use('/api', apiRouter);

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  if (!isProduction) {
    // Development mode with Vite dev server middleware
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });

    // Inject dynamic Open Graph & Twitter tags when crawlers or browsers request direct product URLs
    app.get(['/product/:id', '/'], async (req, res, next) => {
      const isDirectProductUrl =
        req.path.startsWith('/product/') || typeof req.query.product === 'string';
      if (!isDirectProductUrl) {
        return next();
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const withOg = await injectProductSocialMetadata(transformed, req);
        return res.status(200).set({ 'Content-Type': 'text/html' }).end(withOg);
      } catch (err) {
        return next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    // Production mode: serve built assets from dist with dynamic product OG metadata
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req, res) => {
      const distIndexPath = path.resolve(distPath, 'index.html');
      try {
        const html = fs.readFileSync(distIndexPath, 'utf-8');
        const withOg = await injectProductSocialMetadata(html, req);
        return res.status(200).set({ 'Content-Type': 'text/html' }).send(withOg);
      } catch {
        return res.sendFile(distIndexPath);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 LuminaClean E-Commerce Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
