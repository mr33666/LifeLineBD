import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/auth-token.ts';
import { getOrCreateUser, sanitizeUser, type SafeDbUser } from '../db/users.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = SafeDbUser;

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

async function resolveBearerUser(token: string): Promise<{ decoded?: DecodedIdToken; dbUser: DbUser } | null> {
  // 1. Check LifeLine BD server-signed role session token
  if (token.startsWith('llbd.')) {
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const rows = await db.select().from(users).where(eq(users.uid, payload.uid)).limit(1);
    if (!rows[0]) return null;
    return { dbUser: sanitizeUser(rows[0]) };
  }

  // 2. Fallback to Firebase ID Token
  const decodedToken = await adminAuth.verifyIdToken(token);
  const dbUser = await getOrCreateUser(
    decodedToken.uid,
    decodedToken.email || '',
    typeof decodedToken.name === 'string' ? decodedToken.name : undefined
  );
  return { decoded: decodedToken, dbUser };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Sign in required.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const resolved = await resolveBearerUser(token);
    if (!resolved) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
    }
    if (resolved.dbUser.accountStatus === 'SUSPENDED') {
      return res.status(403).json({ error: 'Account suspended. Contact LifeLine BD administration.' });
    }
    req.user = resolved.decoded;
    req.dbUser = resolved.dbUser;
    next();
  } catch (error) {
    console.error('Error verifying session token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const resolved = await resolveBearerUser(token);
    if (resolved && resolved.dbUser.accountStatus !== 'SUSPENDED') {
      req.user = resolved.decoded;
      req.dbUser = resolved.dbUser;
    }
  } catch {
    // Ignore optional auth errors on public discovery routes
  }
  next();
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.dbUser;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const hasRole =
      allowedRoles.includes(user.activeRole) || user.rolesJson.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      return res.status(403).json({
        error: `Forbidden: Requires one of roles [${allowedRoles.join(', ')}]`,
      });
    }
    next();
  };
};
