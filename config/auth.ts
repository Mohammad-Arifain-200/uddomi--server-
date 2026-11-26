import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { bearer, jwt } from 'better-auth/plugins';
import { symmetricDecrypt } from 'better-auth/crypto';
import bcrypt from 'bcryptjs';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { Db, ObjectId } from 'mongodb';
import { connectMongo } from './mongoClient.js';

export const AUTH_AUDIENCE = 'uddomi-api';
export const DEV_APP_URL =
  'https://ais-dev-w4hennzj3azcwy3u4wbk7q-149637408810.asia-southeast1.run.app';
export const PREVIEW_APP_URL =
  'https://ais-pre-w4hennzj3azcwy3u4wbk7q-149637408810.asia-southeast1.run.app';

const PLACEHOLDER_SECRETS = new Set([
  'better_auth_secret_key_random_hash_min_32_characters_here',
  'replace_with_a_cryptographically_random_secret_min_32_characters',
  'your_better_auth_secret_here',
  'changeme',
]);

function sanitizeUrl(raw?: string): string | null {
  if (!raw || raw === 'MY_APP_URL') return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function normalizeVercelOrigin(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim().replace(/^https?:\/\//i, '');
  return sanitizeUrl(`https://${cleaned}`);
}

export function isProjectVercelOrigin(origin?: string | null): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return /^uddomi[a-z0-9-]*\.vercel\.app$/i.test(host);
  } catch {
    return false;
  }
}

export function isAiStudioRuntime(): boolean {
  const candidates = [
    process.env.APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL,
    process.env.BETTER_AUTH_TRUSTED_ORIGINS,
  ];
  const hasExplicit = candidates.some((v) => Boolean(v && v.trim() && v.trim() !== 'MY_APP_URL'));
  if (!hasExplicit) return !process.env.VERCEL;
  return candidates.some((v) => Boolean(v && /\.run\.app(?:[:/,]|$)/i.test(v)));
}

export function getServerAuthBaseUrl(): string {
  const configured =
    sanitizeUrl(process.env.BETTER_AUTH_URL) ||
    normalizeVercelOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeVercelOrigin(process.env.VERCEL_URL) ||
    sanitizeUrl(process.env.APP_URL);

  if (configured) return configured;
  return process.env.VERCEL === '1'
    ? 'https://uddomi-server.vercel.app'
    : `http://localhost:${process.env.PORT || '4000'}`;
}

export function resolveAllowedOrigins(): string[] {
  const origins = new Set<string>([
    getServerAuthBaseUrl(),
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    'https://uddomi-client.vercel.app',
    'https://uddomi-client-ehfv.vercel.app',
    'https://uddomi-client-nffz.vercel.app',
    'https://uddomi-server-ommk.vercel.app',
    'https://uddomi--client-.vercel.app',
    DEV_APP_URL,
    PREVIEW_APP_URL,
  ]);

  const singleCandidates = [
    process.env.CLIENT_URL,
    process.env.BETTER_AUTH_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_API_URL,
    process.env.FRONTEND_ORIGIN,
    normalizeVercelOrigin(process.env.VERCEL_URL) ?? undefined,
    normalizeVercelOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ?? undefined,
  ];

  for (const candidate of singleCandidates) {
    const clean = sanitizeUrl(candidate);
    if (clean) origins.add(clean);
  }

  const listCandidates = [
    process.env.CLIENT_URL,
    process.env.BETTER_AUTH_TRUSTED_ORIGINS,
    process.env.FRONTEND_ORIGINS,
  ];

  for (const listStr of listCandidates) {
    if (!listStr) continue;
    for (const part of listStr.split(',')) {
      const clean = sanitizeUrl(part);
      if (clean) origins.add(clean);
    }
  }

  return Array.from(origins);
}

export function validatePasswordComplexity(password: string): { valid: boolean; message?: string } {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, message: 'Password must be at least 6 characters long.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one uppercase letter (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one lowercase letter (a-z).' };
  }
  return { valid: true };
}

function resolveAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (secret && !PLACEHOLDER_SECRETS.has(secret) && secret.length >= 32) {
    return secret;
  }

  if (
    process.env.NODE_ENV === 'production' &&
    !isAiStudioRuntime() &&
    process.env.VERCEL_ENV !== 'preview'
  ) {
    throw new Error(
      'Missing or insecure BETTER_AUTH_SECRET in production environment (minimum 32 characters required).'
    );
  }

  return 'uddomi_shared_runtime_auth_secret_key_min_32_chars_2026';
}

function resolveAllowedHosts(): string[] {
  const hosts = new Set<string>();
  for (const origin of resolveAllowedOrigins()) {
    try {
      hosts.add(new URL(origin).host);
    } catch {
      // Ignore invalid origin
    }
  }
  hosts.add('localhost:*');
  hosts.add('127.0.0.1:*');
  hosts.add('*.run.app');
  hosts.add('*.vercel.app');
  return Array.from(hosts);
}

const globalForServerAuth = globalThis as unknown as {
  __uddomiServerBetterAuth?: any;
  __uddomiServerBetterAuthDb?: Db | null;
};

async function pruneUndecryptableJwks(db: Db, authSecret: string): Promise<void> {
  try {
    const docs = await db.collection('jwks').find({}).toArray();
    if (!docs.length) return;

    const staleIds: unknown[] = [];
    for (const doc of docs) {
      if (!doc?.privateKey || typeof doc.privateKey !== 'string') {
        staleIds.push(doc._id);
        continue;
      }
      try {
        const parsed = JSON.parse(doc.privateKey);
        await symmetricDecrypt({ key: authSecret, data: parsed });
      } catch {
        staleIds.push(doc._id);
      }
    }

    if (staleIds.length > 0) {
      await db.collection('jwks').deleteMany({ _id: { $in: staleIds as any[] } });
      console.warn(
        `⚠️ Server cleared ${staleIds.length} stale Better Auth JWKS key(s) encrypted with a different secret.`
      );
    }
  } catch (err) {
    console.warn('Server JWKS check note:', err);
  }
}

export async function getServerAuth() {
  const conn = await connectMongo();
  if (
    globalForServerAuth.__uddomiServerBetterAuth &&
    globalForServerAuth.__uddomiServerBetterAuthDb === conn.db
  ) {
    return globalForServerAuth.__uddomiServerBetterAuth;
  }

  const baseURL = getServerAuthBaseUrl();
  const authSecret = resolveAuthSecret();
  const isCrossDomainProd =
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    baseURL.startsWith('https://');

  if (conn.connected && conn.db) {
    await pruneUndecryptableJwks(conn.db, authSecret);
  }

  const githubClientId = process.env.GITHUB_CLIENT_ID?.trim();
  const githubClientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  const hasGithub =
    Boolean(githubClientId && githubClientSecret) &&
    githubClientId !== 'your_github_client_id' &&
    githubClientId !== 'your_github_oauth_client_id' &&
    githubClientSecret !== 'your_github_client_secret' &&
    githubClientSecret !== 'your_github_oauth_client_secret';

  const socialProviders: Record<string, any> = {};
  if (hasGithub) {
    socialProviders.github = {
      clientId: githubClientId!,
      clientSecret: githubClientSecret!,
      scope: ['read:user', 'user:email'],
    };
  }

  const authInstance = betterAuth({
    appName: 'Uddomi',
    baseURL: {
      allowedHosts: resolveAllowedHosts(),
      fallback: baseURL,
      protocol: 'auto',
    },
    basePath: '/api/auth',
    secret: authSecret,
    ...(conn.connected && conn.db && conn.client
      ? { database: mongodbAdapter(conn.db, { client: conn.client }) }
      : {}),
    trustedOrigins: async (request) => {
      const list = new Set(resolveAllowedOrigins());
      const reqOrigin = request?.headers?.get('origin');
      if (reqOrigin && isProjectVercelOrigin(reqOrigin)) {
        list.add(reqOrigin);
      }
      return Array.from(list);
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      autoSignIn: true,
      password: {
        hash: async (password: string) => {
          const check = validatePasswordComplexity(password);
          if (!check.valid) {
            throw new APIError('BAD_REQUEST', {
              message: check.message || 'Password does not meet security requirements.',
            });
          }
          return bcrypt.hash(password, 10);
        },
        verify: async ({ hash, password }: { hash: string; password: string }) => {
          if (!hash || !password) return false;
          if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) {
            return bcrypt.compare(password, hash);
          }
          return hash === Buffer.from(password, 'utf-8').toString('base64');
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (
          ctx.path === '/sign-up/email' ||
          ctx.path === '/change-password' ||
          ctx.path === '/reset-password'
        ) {
          const body = (ctx.body || {}) as Record<string, unknown>;
          const rawPassword = ctx.path === '/sign-up/email' ? body.password : body.newPassword;
          const check = validatePasswordComplexity(
            typeof rawPassword === 'string' ? rawPassword : ''
          );
          if (!check.valid) {
            throw new APIError('BAD_REQUEST', {
              message: check.message || 'Password does not meet security requirements.',
            });
          }
        }
      }),
    },
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    account: {
      storeStateStrategy: 'database',
      skipStateCookieCheck: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ['github'],
        requireLocalEmailVerified: false,
      },
    },
    user: {
      additionalFields: {
        legacyId: { type: 'string', required: false, input: false },
        accountType: {
          type: 'string',
          required: false,
          defaultValue: 'Standard Volunteer',
        },
        memberSince: { type: 'string', required: false },
        lastSignedIn: { type: 'string', required: false },
        timeZone: { type: 'string', required: false, defaultValue: 'UTC' },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      trustedProxyHeaders: true,
      useSecureCookies: isCrossDomainProd,
      defaultCookieAttributes: {
        httpOnly: true,
        path: '/',
        secure: isCrossDomainProd,
        sameSite: isCrossDomainProd ? 'none' : 'lax',
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            if (!conn.connected || !conn.db) return;
            try {
              const db = conn.db;
              const cleanEmail = (user.email || '').trim().toLowerCase();
              if (!cleanEmail) return;
              const now = new Date();
              const memberSince =
                (user as any).memberSince ||
                now.toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                });
              const resolvedLegacyId = (user as any).legacyId || user.id;

              if (!(user as any).legacyId && ObjectId.isValid(user.id)) {
                await db.collection('user').updateOne(
                  { _id: new ObjectId(user.id) },
                  {
                    $set: {
                      legacyId: resolvedLegacyId,
                      memberSince,
                      accountType: (user as any).accountType || 'Standard Volunteer',
                    },
                  }
                );
              }

              const existingLegacy = await db.collection('users').findOne({ email: cleanEmail });
              if (!existingLegacy) {
                await db.collection('users').insertOne({
                  id: resolvedLegacyId,
                  name: user.name || cleanEmail.split('@')[0],
                  email: cleanEmail,
                  photoURL:
                    user.image ||
                    'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=400&q=80',
                  authProvider: 'credentials',
                  accountType: (user as any).accountType || 'Standard Volunteer',
                  memberSince,
                  timeZone: (user as any).timeZone || 'UTC',
                  createdAt: now.toISOString(),
                  updatedAt: now.toISOString(),
                });
              }
            } catch (err) {
              console.warn('Server Better Auth user mirror note:', err);
            }
          },
        },
      },
    },
    plugins: [
      jwt({
        jwks: {
          keyPairConfig: {
            alg: 'RS256',
          },
        },
        jwt: {
          issuer: baseURL,
          audience: AUTH_AUDIENCE,
          expirationTime: '7d',
          getSubject: ({ user }) => (user as any).legacyId || user.id,
          definePayload: ({ user }) => ({
            id: (user as any).legacyId || user.id,
            authUserId: user.id,
            email: user.email.toLowerCase(),
            name: user.name,
            role: (user as any).accountType || 'Standard Volunteer',
          }),
        },
      }),
      bearer(),
    ],
  });

  globalForServerAuth.__uddomiServerBetterAuth = authInstance;
  globalForServerAuth.__uddomiServerBetterAuthDb = conn.db;
  return authInstance;
}

export async function verifyBetterAuthJwt(token: string): Promise<{
  id: string;
  authUserId?: string;
  email: string;
  name: string;
  role: string;
} | null> {
  if (!token || token.split('.').length !== 3) return null;

  try {
    const auth = await getServerAuth();
    let jwksPayload: { keys?: any[] } | null = null;

    try {
      jwksPayload = (await auth.api.getJwks()) as { keys?: any[] };
    } catch {
      // Fallback to direct DB lookup if needed
    }

    if (!jwksPayload?.keys?.length) {
      const conn = await connectMongo();
      if (conn.connected && conn.db) {
        const docs = await conn.db.collection('jwks').find({}).toArray();
        const keys: any[] = [];
        for (const doc of docs) {
          if (doc?.publicKey) {
            try {
              const pub = typeof doc.publicKey === 'string' ? JSON.parse(doc.publicKey) : doc.publicKey;
              keys.push({ kid: doc.id, ...pub });
            } catch {
              // Ignore malformed key
            }
          }
        }
        if (keys.length > 0) {
          jwksPayload = { keys };
        }
      }
    }

    if (!jwksPayload?.keys?.length) {
      return null;
    }

    const jwks = createLocalJWKSet({ keys: jwksPayload.keys });
    const { payload } = await jwtVerify(token, jwks, {
      audience: AUTH_AUDIENCE,
    });

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const id = String(payload.id || payload.sub || '');
    if (!email || !id) return null;

    return {
      id,
      authUserId: typeof payload.authUserId === 'string' ? payload.authUserId : undefined,
      email,
      name: typeof payload.name === 'string' ? payload.name : email.split('@')[0],
      role: typeof payload.role === 'string' ? payload.role : 'Standard Volunteer',
    };
  } catch {
    return null;
  }
}
