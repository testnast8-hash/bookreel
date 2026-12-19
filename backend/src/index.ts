import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { apiRouter } from './routes/api.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: '*',
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Gemini-Api-Key'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'BookReel API',
      description: 'TikTok / YouTube Shorts / Instagram Reels -> Goodreads book finder',
      endpoints: ['GET /health', 'POST /api/analyze', 'POST /api/search-book'],
    });
  });

  app.use(apiRouter);

  return app;
}

const isMainModule =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() || '');

if (isMainModule || process.env.START_SERVER !== 'false') {
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`BookReel API listening on http://0.0.0.0:${config.port}`);
  });
}
