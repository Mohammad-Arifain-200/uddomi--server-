import 'dotenv/config';
import app from './app.js';
import { dbManager } from './config/db.js';

const PORT = Number(process.env.PORT || 4000);

const isTestEnv = Boolean(
  process.env.NODE_TEST_CONTEXT || process.env.VITEST || process.env.JEST_WORKER_ID
);

if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL && !isTestEnv) {
  dbManager
    .initialize()
    .then((connected) => {
      if (connected) {
        console.log('✅ Connected to MongoDB Atlas (goodgather)');
      } else {
        console.warn(
          `⚠️ Express server starting with local fallback store (${dbManager.getConnectionError() || 'offline'})`
        );
      }
    })
    .catch((err) => {
      console.warn('MongoDB background init note:', err?.message || err);
    });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Uddomi Express server listening on http://0.0.0.0:${PORT}`);
  });
}

export { app };
export default app;
