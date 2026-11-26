/// <reference path="./types/express.d.ts" />
import cors, { CorsOptions } from 'cors';
import express, { Express, NextFunction, Request, Response } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { dbManager } from './config/db.js';
import {
  DEV_APP_URL,
  PREVIEW_APP_URL,
  getServerAuth,
  getServerAuthBaseUrl,
  isProjectVercelOrigin,
  resolveAllowedOrigins,
} from './config/auth.js';
import { imageController } from './controllers/imageController.js';
import { authRateLimiter, imageValidationRateLimiter } from './middleware/rateLimit.js';
import eventRoutes from './routes/eventRoutes.js';
import userRoutes from './routes/userRoutes.js';

export const app: Express = express();

app.set('trust proxy', 1);

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  if (resolveAllowedOrigins().includes(origin)) return true;
  if (isProjectVercelOrigin(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.run.app') || parsed.hostname.endsWith('.vercel.app'))
    ) {
      return isProjectVercelOrigin(origin) || parsed.hostname.endsWith('.run.app');
    }
  } catch {
    return false;
  }
  return false;
}

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
      return;
    }
    const err: any = new Error('Origin not allowed by CORS');
    err.status = 403;
    err.code = 'CORS_ORIGIN_FORBIDDEN';
    callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['set-auth-token'],
};

app.use(cors(corsOptions));

// Root health check for Vercel base URL & uptime monitors
app.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    message: 'Uddomi API is running',
  });
});

app.get('/api/health', async (_req: Request, res: Response) => {
  const dbConnected = await dbManager.initialize();
  res.status(200).json({
    status: 'ok',
    service: 'uddomi-server',
    dbConnected,
    dbError: dbManager.getConnectionError(),
    migration: dbManager.getMigrationSummary(),
  });
});

function isGithubConfigured(): boolean {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  return Boolean(
    clientId &&
      clientSecret &&
      clientId !== 'your_github_client_id' &&
      clientId !== 'your_github_oauth_client_id' &&
      clientSecret !== 'your_github_client_secret' &&
      clientSecret !== 'your_github_oauth_client_secret'
  );
}

app.get('/api/auth/status', (req: Request, res: Response) => {
  const rawHost =
    (req.headers['x-forwarded-host'] as string) ||
    req.headers.host ||
    new URL(getServerAuthBaseUrl()).host;
  const host = rawHost.split(',')[0].trim();
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const rawProto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = isLocalHost ? rawProto || 'http' : 'https';
  const currentCallbackUrl = `${proto}://${host}/api/auth/callback/github`;

  res.status(200).json({
    githubEnabled: isGithubConfigured(),
    currentCallbackUrl,
    callbackUrls: Array.from(
      new Set([
        currentCallbackUrl,
        `${DEV_APP_URL}/api/auth/callback/github`,
        `${PREVIEW_APP_URL}/api/auth/callback/github`,
      ])
    ),
  });
});

// Mount Better Auth handler BEFORE express.json() so raw request bodies reach toNodeHandler cleanly
app.all('/api/auth/*', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const auth = await getServerAuth();
    const handler = toNodeHandler(auth);
    await handler(req, res);
  } catch (err: any) {
    console.error('Server Better Auth handler error:', err?.message || err);
    if (!res.headersSent) {
      const msg = 'Authentication service unavailable. Please verify MongoDB Atlas connectivity.';
      res.status(503).json({
        error: msg,
        message: msg,
      });
    }
  }
});

app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '6mb' }));

app.post('/api/validate-image', imageValidationRateLimiter, imageController.validateImage);
app.use('/api/events', eventRoutes);
app.use('/api/user', userRoutes);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.code === 'CORS_ORIGIN_FORBIDDEN' || err?.status === 403) {
    res.status(403).json({ error: 'CORS_ORIGIN_FORBIDDEN' });
    return;
  }
  console.error('Unhandled server error:', err?.message || err);
  res.status(err?.status || 500).json({
    error: err?.status && err.status < 500 ? err.message : 'Internal server error.',
  });
});

export default app;
