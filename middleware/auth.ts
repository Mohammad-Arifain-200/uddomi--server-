/// <reference path="../types/express.d.ts" />
import { NextFunction, Request, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { getServerAuth, verifyBetterAuthJwt } from '../config/auth.js';

export const authenticateToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

    // 1. Verify Better Auth RS256 JWT when provided
    if (bearerToken && bearerToken.split('.').length === 3) {
      const verified = await verifyBetterAuthJwt(bearerToken);
      if (verified) {
        req.user = verified;
        next();
        return;
      }
      res.status(401).json({ error: 'Unauthorized: Invalid or expired authentication token.' });
      return;
    }

    // 2. Verify Better Auth HttpOnly cookie session or opaque session bearer
    const hasCookie = Boolean(req.headers.cookie && req.headers.cookie.includes('better-auth'));
    if (hasCookie || bearerToken) {
      const auth = await getServerAuth();
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });

      if (session?.user?.email) {
        req.user = {
          id: String((session.user as any).legacyId || session.user.id),
          authUserId: String(session.user.id),
          email: String(session.user.email).toLowerCase(),
          name: String(session.user.name || session.user.email.split('@')[0]),
          role: String((session.user as any).accountType || 'Standard Volunteer'),
        };
        next();
        return;
      }
    }

    res.status(401).json({ error: 'Unauthorized: Please log in to continue.' });
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(401).json({ error: 'Unauthorized: Authentication verification failed.' });
  }
};

export const requireAuth = authenticateToken;
