import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { profiles, settings } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export type ProfileRow = typeof profiles.$inferSelect;

export interface AuthRequest extends Request {
  profile?: ProfileRow;
}

const INITIAL_ADMIN_EMAIL = 'lydiarostanti1@gmail.com';

// Ephemeral fallback key per process if SESSION_SECRET is not provided in env
const runtimeSessionSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derivedBuffer = crypto.scryptSync(password, salt, 64);
  const originalBuffer = Buffer.from(originalHex, 'hex');
  if (derivedBuffer.length !== originalBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, originalBuffer);
}

interface SessionPayload {
  profileId: number;
  uid: string;
  role: string;
  exp: number;
}

export function signSessionToken(profile: ProfileRow): string {
  const payload: SessionPayload = {
    profileId: profile.id,
    uid: profile.uid,
    role: profile.role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 hari
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', runtimeSessionSecret)
    .update(encoded)
    .digest('base64url');
  return `pg1.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('pg1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', runtimeSessionSecret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getOrCreateFirebaseProfile(
  uid: string,
  email: string,
  fullName: string,
  photoUrl = ''
): Promise<ProfileRow> {
  const normalizedEmail = email.trim().toLowerCase();
  const isInitialAdmin = normalizedEmail === INITIAL_ADMIN_EMAIL.toLowerCase();
  const safeName = fullName.trim() || normalizedEmail.split('@')[0] || 'Pengguna PandawaGor';
  const safePhoto = photoUrl.trim().slice(0, 1024);

  try {
    const existingByEmail = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const existing = existingByEmail[0];
      const nextRole = isInitialAdmin ? 'admin' : existing.role;
      const updated = await db
        .update(profiles)
        .set({
          uid,
          role: nextRole,
          fullName: existing.fullName || safeName,
          avatarUrl: existing.avatarUrl || safePhoto,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existing.id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(profiles)
      .values({
        uid,
        email: normalizedEmail,
        fullName: safeName,
        phone: '',
        avatarUrl: safePhoto,
        role: isInitialAdmin ? 'admin' : 'customer',
        isActive: true,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email: normalizedEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database error syncing profile:', error);
    throw new Error('Gagal menyinkronkan profil pengguna.', { cause: error });
  }
}

export async function getAdminSetupState(): Promise<{
  envConfigured: boolean;
  claimed: boolean;
}> {
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  try {
    const row = await db
      .select()
      .from(settings)
      .where(eq(settings.key, 'admin_passcode_hash'))
      .limit(1);
    return {
      envConfigured,
      claimed: row.length > 0 && row[0].value.length > 0,
    };
  } catch (error) {
    console.error('Error checking admin setup state:', error);
    throw new Error('Gagal memeriksa status konfigurasi admin.', { cause: error });
  }
}

export async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const row = await db
    .select()
    .from(settings)
    .where(eq(settings.key, 'admin_passcode_hash'))
    .limit(1);
  if (row.length === 0 || !row[0].value) return false;
  return verifyPassword(passcode, row[0].value);
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token autentikasi tidak valid.' });
  }

  try {
    // 1. Check custom HMAC session token
    if (token.startsWith('pg1.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk kembali.' });
      }
      const rows = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, payload.profileId))
        .limit(1);
      if (rows.length === 0) {
        return res.status(401).json({ error: 'Akun tidak ditemukan.' });
      }
      if (!rows[0].isActive) {
        return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh admin.' });
      }
      req.profile = rows[0];
      return next();
    }

    // 2. Otherwise verify Firebase ID Token
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@pandawagor.local`;
    const name = decoded.name || email.split('@')[0];
    const picture = typeof decoded.picture === 'string' ? decoded.picture : '';
    const profile = await getOrCreateFirebaseProfile(decoded.uid, email, name, picture);
    if (!profile.isActive) {
      return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh admin.' });
    }
    req.profile = profile;
    return next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Token autentikasi tidak valid atau kedaluwarsa.' });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.profile) {
    return res.status(401).json({ error: 'Autentikasi diperlukan.' });
  }
  if (req.profile.role !== 'admin') {
    return res.status(403).json({ error: 'Akses ditolak. Halaman ini khusus untuk Admin PandawaGor.' });
  }
  return next();
}

export function sanitizeProfile(profile: ProfileRow) {
  return {
    id: profile.id,
    uid: profile.uid,
    email: profile.email,
    fullName: profile.fullName,
    phone: profile.phone,
    avatarUrl: profile.avatarUrl || '',
    role: profile.role as 'customer' | 'admin',
    isActive: profile.isActive,
    hasPassword: Boolean(profile.passwordHash),
    createdAt: profile.createdAt,
  };
}
