import { Router } from 'express';
import { and, asc, desc, eq, gte, lte, or, ilike, sql } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from '../db/index.ts';
import {
  courtClosures,
  courts,
  operatingHours,
  payments,
  profiles,
  reservations,
  settings,
} from '../db/schema.ts';
import {
  AuthRequest,
  getAdminSetupState,
  hashPassword,
  requireAdmin,
  requireAuth,
  sanitizeProfile,
  signSessionToken,
  verifyAdminPasscode,
  verifyPassword,
} from './auth.ts';
import {
  BookingError,
  cancelReservationAtomic,
  createReservationAtomic,
  expireOverdueReservations,
  getDynamicAvailability,
  getJakartaNow,
  getSettingMap,
  isValidDateStr,
  submitPaymentProofAtomic,
  verifyPaymentAtomic,
} from './services/bookingService.ts';

export const apiRouter = Router();

function handleRouteError(res: any, error: unknown, fallbackMessage: string) {
  if (error instanceof BookingError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error(fallbackMessage, error);
  return res.status(500).json({ error: fallbackMessage });
}

// ============================================================================
// PUBLIC ENDPOINTS
// ============================================================================

apiRouter.get('/venue-info', async (_req, res) => {
  try {
    const [courtList, opHours, settingMap] = await Promise.all([
      db.select().from(courts).where(eq(courts.isActive, true)).orderBy(asc(courts.sortOrder), asc(courts.id)),
      db.select().from(operatingHours).orderBy(asc(operatingHours.dayOfWeek)),
      getSettingMap(),
    ]);
    return res.json({
      courts: courtList,
      operatingHours: opHours,
      settings: settingMap,
      todayJakarta: getJakartaNow().dateStr,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat informasi GOR PandawaGor.');
  }
});

apiRouter.get('/availability', async (req, res) => {
  try {
    const courtId = Number.parseInt(String(req.query.courtId || ''), 10);
    const dateStr = String(req.query.date || getJakartaNow().dateStr);
    const subCourt = String(req.query.subCourt || 'A');
    if (!Number.isInteger(courtId) || courtId <= 0) {
      return res.status(400).json({ error: 'Parameter courtId wajib diisi dengan benar.' });
    }
    const data = await getDynamicAvailability(courtId, dateStr, subCourt);
    return res.json(data);
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat ketersediaan jadwal.');
  }
});

// ============================================================================
// AUTH ENDPOINTS
// ============================================================================

apiRouter.get('/auth/admin-status', async (_req, res) => {
  try {
    const state = await getAdminSetupState();
    return res.json(state);
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memeriksa status admin.');
  }
});

apiRouter.post('/auth/session', requireAuth, async (req: AuthRequest, res) => {
  return res.json({ profile: sanitizeProfile(req.profile!) });
});

// In-memory store for 6-digit WhatsApp registration verification codes
interface PendingOtpRecord {
  codeHash: string;
  phoneNormalized: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

const pendingRegisterOtps = new Map<string, PendingOtpRecord>();

function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

function hashOtpCode(email: string, phoneNormalized: string, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${email}:${phoneNormalized}:${code}`)
    .digest('hex');
}

apiRouter.post('/auth/register/request-otp', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phoneRaw = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }
    const phoneNormalized = normalizeWhatsappNumber(phoneRaw);
    if (phoneNormalized.length < 10 || phoneNormalized.length > 15) {
      return res.status(400).json({ error: 'Nomor WhatsApp tidak valid (contoh: 0812xxxxxxxx).' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
    }

    const existing = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.email, email))
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk ke akun Anda.' });
    }

    const prev = pendingRegisterOtps.get(email);
    if (prev && Date.now() - prev.lastSentAt < 25 * 1000) {
      const waitSec = Math.ceil((25 * 1000 - (Date.now() - prev.lastSentAt)) / 1000);
      return res.status(429).json({ error: `Tunggu ${waitSec} detik sebelum mengirim ulang kode.` });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    pendingRegisterOtps.set(email, {
      codeHash: hashOtpCode(email, phoneNormalized, otpCode),
      phoneNormalized,
      expiresAt,
      lastSentAt: Date.now(),
      attempts: 0,
    });

    const maskedPhone =
      phoneNormalized.length >= 6
        ? `+${phoneNormalized.slice(0, 4)}••••${phoneNormalized.slice(-4)}`
        : `+${phoneNormalized}`;

    return res.json({
      sent: true,
      maskedPhone,
      expiresInSeconds: 300,
      // Dikirim untuk simulasi pesan WhatsApp masuk saat gateway WA eksternal belum dihubungkan
      previewOtp: otpCode,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal mengirim kode verifikasi WhatsApp.');
  }
});

apiRouter.post('/auth/register', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phoneRaw = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');
    const otpCode = String(req.body?.otpCode || '').trim();

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }
    const phoneNormalized = normalizeWhatsappNumber(phoneRaw);
    if (phoneNormalized.length < 10 || phoneNormalized.length > 15) {
      return res.status(400).json({ error: 'Nomor WhatsApp tidak valid.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
    }
    if (!/^\d{6}$/.test(otpCode)) {
      return res.status(400).json({ error: 'Kode verifikasi WhatsApp harus 6 digit angka.' });
    }

    const record = pendingRegisterOtps.get(email);
    if (!record) {
      return res.status(400).json({ error: 'Belum ada permintaan kode verifikasi. Silakan minta kode terlebih dahulu.' });
    }
    if (Date.now() > record.expiresAt) {
      pendingRegisterOtps.delete(email);
      return res.status(400).json({ error: 'Kode verifikasi sudah kedaluwarsa. Silakan kirim ulang kode.' });
    }
    if (record.phoneNormalized !== phoneNormalized) {
      return res.status(400).json({ error: 'Nomor WhatsApp berubah. Silakan minta kode verifikasi ulang.' });
    }
    if (record.attempts >= 5) {
      pendingRegisterOtps.delete(email);
      return res.status(429).json({ error: 'Terlalu banyak percobaan salah. Silakan minta kode verifikasi baru.' });
    }

    const submittedHash = hashOtpCode(email, phoneNormalized, otpCode);
    const a = Buffer.from(submittedHash, 'hex');
    const b = Buffer.from(record.codeHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      record.attempts += 1;
      return res.status(400).json({ error: 'Kode verifikasi WhatsApp tidak sesuai.' });
    }

    const existing = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, email)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk ke akun Anda.' });
    }

    const uid = `local_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);

    const inserted = await db
      .insert(profiles)
      .values({
        uid,
        email,
        passwordHash,
        fullName,
        phone: phoneRaw.slice(0, 30),
        role: 'customer',
        isActive: true,
      })
      .returning();

    pendingRegisterOtps.delete(email);

    const profile = inserted[0];
    const token = signSessionToken(profile);
    return res.status(201).json({ token, profile: sanitizeProfile(profile) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal mendaftarkan akun baru.');
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    }

    const rows = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Email atau kata sandi salah.' });
    }

    const profile = rows[0];
    if (!profile.isActive) {
      return res.status(403).json({ error: 'Akun Anda dinonaktifkan. Hubungi admin PandawaGor.' });
    }
    if (!profile.passwordHash || !verifyPassword(password, profile.passwordHash)) {
      return res.status(401).json({ error: 'Email atau kata sandi salah.' });
    }

    const token = signSessionToken(profile);
    return res.json({ token, profile: sanitizeProfile(profile) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal melakukan login.');
  }
});

// Klaim / setup password admin pertama kali (jika ADMIN_PASSCODE env belum diset & belum diklaim)
apiRouter.post('/auth/admin-claim', async (req, res) => {
  try {
    const state = await getAdminSetupState();
    if (state.envConfigured || state.claimed) {
      return res.status(403).json({ error: 'Akses admin sudah dikonfigurasi. Silakan masuk dengan passcode admin.' });
    }

    const fullName = String(req.body?.fullName || 'Admin PandawaGor').trim();
    const email = String(req.body?.email || 'admin@pandawagor.id').trim().toLowerCase();
    const passcode = String(req.body?.passcode || '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Format email admin tidak valid.' });
    }
    if (passcode.length < 8) {
      return res.status(400).json({ error: 'Kata sandi admin minimal 8 karakter.' });
    }

    const hashed = hashPassword(passcode);

    const profile = await db.transaction(async (tx) => {
      const insertedSetting = await tx
        .insert(settings)
        .values({
          key: 'admin_passcode_hash',
          value: hashed,
          description: 'Hash kata sandi admin utama',
        })
        .onConflictDoNothing({ target: settings.key })
        .returning();

      if (insertedSetting.length === 0) {
        throw new BookingError('Admin sudah diklaim sebelumnya.', 409);
      }

      const existing = await tx.select().from(profiles).where(eq(profiles.email, email)).limit(1);
      if (existing.length > 0) {
        const updated = await tx
          .update(profiles)
          .set({ role: 'admin', fullName, passwordHash: hashed, updatedAt: new Date() })
          .where(eq(profiles.id, existing[0].id))
          .returning();
        return updated[0];
      }

      const created = await tx
        .insert(profiles)
        .values({
          uid: `admin_${crypto.randomUUID()}`,
          email,
          passwordHash: hashed,
          fullName,
          phone: '',
          role: 'admin',
          isActive: true,
        })
        .returning();
      return created[0];
    });

    const token = signSessionToken(profile);
    return res.status(201).json({ token, profile: sanitizeProfile(profile) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal mengaktifkan akses admin.');
  }
});

apiRouter.post('/auth/admin-login', async (req, res) => {
  try {
    const email = String(req.body?.email || 'admin@pandawagor.id').trim().toLowerCase();
    const passcode = String(req.body?.passcode || '');

    if (!passcode) {
      return res.status(400).json({ error: 'Passcode admin wajib diisi.' });
    }

    const ok = await verifyAdminPasscode(passcode);
    if (!ok) {
      return res.status(401).json({ error: 'Passcode admin tidak sesuai.' });
    }

    const existing = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
    let profile;
    if (existing.length > 0) {
      if (existing[0].role !== 'admin') {
        const updated = await db
          .update(profiles)
          .set({ role: 'admin', updatedAt: new Date() })
          .where(eq(profiles.id, existing[0].id))
          .returning();
        profile = updated[0];
      } else {
        profile = existing[0];
      }
    } else {
      const created = await db
        .insert(profiles)
        .values({
          uid: `admin_${crypto.randomUUID()}`,
          email,
          fullName: 'Admin PandawaGor',
          phone: '',
          role: 'admin',
          isActive: true,
        })
        .returning();
      profile = created[0];
    }

    const token = signSessionToken(profile);
    return res.json({ token, profile: sanitizeProfile(profile) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal masuk sebagai admin.');
  }
});

// ============================================================================
// CUSTOMER PROTECTED ENDPOINTS
// ============================================================================

apiRouter.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  return res.json({ profile: sanitizeProfile(req.profile!) });
});

function validateAvatarDataUrl(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (value === '') return '';
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new BookingError('Format foto profil harus JPG, PNG, atau WEBP.', 400);
  }
  const [, mimeType, base64Body] = match;
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < 16) {
    throw new BookingError('File foto profil tidak valid atau rusak.', 400);
  }
  if (buffer.length > 1.5 * 1024 * 1024) {
    throw new BookingError('Ukuran foto profil maksimal 1,5 MB.', 400);
  }
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    throw new BookingError('Isi file foto profil tidak sesuai format gambar.', 400);
  }
  return value;
}

apiRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullName = String(req.body?.fullName ?? req.profile!.fullName).trim();
    const phone = String(req.body?.phone ?? req.profile!.phone).trim();
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const nextAvatarUrl =
      req.body?.avatarUrl !== undefined
        ? validateAvatarDataUrl(req.body.avatarUrl)
        : req.profile!.avatarUrl;

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
    }

    let nextPasswordHash = req.profile!.passwordHash;
    if (newPassword) {
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      }
      if (req.profile!.passwordHash && !verifyPassword(currentPassword, req.profile!.passwordHash)) {
        return res.status(400).json({ error: 'Kata sandi saat ini tidak cocok.' });
      }
      nextPasswordHash = hashPassword(newPassword);
    }

    const updated = await db
      .update(profiles)
      .set({
        fullName,
        phone: phone.slice(0, 30),
        avatarUrl: nextAvatarUrl,
        passwordHash: nextPasswordHash,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id))
      .returning();

    return res.json({ profile: sanitizeProfile(updated[0]) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memperbarui profil.');
  }
});

apiRouter.get('/reservations', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireOverdueReservations(db);

    const rows = await db
      .select({
        reservation: reservations,
        court: {
          id: courts.id,
          code: courts.code,
          name: courts.name,
          floorType: courts.floorType,
          imageUrl: courts.imageUrl,
        },
        payment: {
          id: payments.id,
          amount: payments.amount,
          bankName: payments.bankName,
          senderName: payments.senderName,
          senderAccount: payments.senderAccount,
          transferDate: payments.transferDate,
          proofFileName: payments.proofFileName,
          status: payments.status,
          adminNote: payments.adminNote,
          verifiedAt: payments.verifiedAt,
          createdAt: payments.createdAt,
        },
      })
      .from(reservations)
      .innerJoin(courts, eq(reservations.courtId, courts.id))
      .leftJoin(payments, eq(payments.reservationId, reservations.id))
      .where(eq(reservations.userId, req.profile!.id))
      .orderBy(desc(reservations.createdAt));

    return res.json({
      reservations: rows.map((r) => ({
        ...r.reservation,
        court: r.court,
        payment: r.payment?.id ? r.payment : null,
      })),
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat riwayat reservasi.');
  }
});

apiRouter.post('/reservations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const courtId = Number.parseInt(String(req.body?.courtId || ''), 10);
    const subCourt = String(req.body?.subCourt || 'A');
    const reservationDate = String(req.body?.reservationDate || '');
    const startHour = Number.parseInt(String(req.body?.startHour ?? ''), 10);
    const durationHours = Number.parseInt(String(req.body?.durationHours ?? ''), 10);
    const notes = String(req.body?.notes || '');

    const created = await createReservationAtomic({
      userId: req.profile!.id,
      courtId,
      subCourt,
      reservationDate,
      startHour,
      durationHours,
      notes,
    });

    return res.status(201).json({ reservation: created });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal membuat reservasi.');
  }
});

apiRouter.post('/reservations/:id/payment', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reservationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
      return res.status(400).json({ error: 'ID reservasi tidak valid.' });
    }

    const payment = await submitPaymentProofAtomic({
      reservationId,
      userId: req.profile!.id,
      bankName: String(req.body?.bankName || ''),
      senderName: String(req.body?.senderName || ''),
      senderAccount: String(req.body?.senderAccount || ''),
      transferDate: String(req.body?.transferDate || ''),
      proofFileName: String(req.body?.proofFileName || 'bukti.jpg'),
      proofMimeType: String(req.body?.proofMimeType || ''),
      proofBase64: String(req.body?.proofBase64 || ''),
    });

    return res.status(201).json({ payment });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal mengunggah bukti pembayaran.');
  }
});

apiRouter.post('/reservations/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reservationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
      return res.status(400).json({ error: 'ID reservasi tidak valid.' });
    }
    const reason = String(req.body?.reason || '');
    const updated = await cancelReservationAtomic({
      reservationId,
      actorId: req.profile!.id,
      isAdmin: req.profile!.role === 'admin',
      reason,
    });
    return res.json({ reservation: updated });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal membatalkan reservasi.');
  }
});

apiRouter.get('/payments/:id/proof', requireAuth, async (req: AuthRequest, res) => {
  try {
    const paymentId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'ID pembayaran tidak valid.' });
    }
    const rows = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Bukti pembayaran tidak ditemukan.' });
    }
    const payment = rows[0];
    if (req.profile!.role !== 'admin' && payment.userId !== req.profile!.id) {
      return res.status(403).json({ error: 'Anda tidak memiliki akses melihat bukti ini.' });
    }

    const buffer = Buffer.from(payment.proofBase64, 'base64');
    res.setHeader('Content-Type', payment.proofMimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat bukti pembayaran.');
  }
});

// ============================================================================
// ADMIN PROTECTED ENDPOINTS
// ============================================================================

apiRouter.get('/admin/stats', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await expireOverdueReservations(db);
    const jakarta = getJakartaNow();
    const monthPrefix = `${jakarta.dateStr.slice(0, 7)}%`;

    const [
      totalRevenueRes,
      monthRevenueRes,
      statusCountsRes,
      todayHoursRes,
      activeCourtsRes,
      revenueByCourtRes,
      recentRes,
      pendingPaymentsRes,
      totalCustomersRes,
    ] = await Promise.all([
      db
        .select({ total: sql<number>`COALESCE(SUM(${reservations.totalPrice}), 0)::int` })
        .from(reservations)
        .where(eq(reservations.status, 'confirmed')),
      db
        .select({ total: sql<number>`COALESCE(SUM(${reservations.totalPrice}), 0)::int` })
        .from(reservations)
        .where(
          and(
            eq(reservations.status, 'confirmed'),
            ilike(reservations.reservationDate, monthPrefix)
          )
        ),
      db
        .select({
          status: reservations.status,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(reservations)
        .groupBy(reservations.status),
      db
        .select({
          bookedHours: sql<number>`COALESCE(SUM(${reservations.durationHours}), 0)::int`,
        })
        .from(reservations)
        .where(
          and(
            eq(reservations.reservationDate, jakarta.dateStr),
            eq(reservations.status, 'confirmed')
          )
        ),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(courts).where(eq(courts.isActive, true)),
      db
        .select({
          courtId: courts.id,
          courtName: courts.name,
          courtCode: courts.code,
          revenue: sql<number>`COALESCE(SUM(CASE WHEN ${reservations.status} = 'confirmed' THEN ${reservations.totalPrice} ELSE 0 END), 0)::int`,
          bookingsCount: sql<number>`COUNT(${reservations.id})::int`,
        })
        .from(courts)
        .leftJoin(reservations, eq(reservations.courtId, courts.id))
        .groupBy(courts.id, courts.name, courts.code)
        .orderBy(asc(courts.sortOrder), asc(courts.id)),
      db
        .select({
          reservation: reservations,
          courtName: courts.name,
          customerName: profiles.fullName,
          customerEmail: profiles.email,
        })
        .from(reservations)
        .innerJoin(courts, eq(reservations.courtId, courts.id))
        .innerJoin(profiles, eq(reservations.userId, profiles.id))
        .orderBy(desc(reservations.createdAt))
        .limit(8),
      db
        .select({
          payment: {
            id: payments.id,
            reservationId: payments.reservationId,
            amount: payments.amount,
            bankName: payments.bankName,
            senderName: payments.senderName,
            senderAccount: payments.senderAccount,
            transferDate: payments.transferDate,
            proofFileName: payments.proofFileName,
            status: payments.status,
            createdAt: payments.createdAt,
          },
          bookingCode: reservations.bookingCode,
          reservationDate: reservations.reservationDate,
          startHour: reservations.startHour,
          endHour: reservations.endHour,
          subCourt: reservations.subCourt,
          courtName: courts.name,
          customerName: profiles.fullName,
          customerPhone: profiles.phone,
        })
        .from(payments)
        .innerJoin(reservations, eq(payments.reservationId, reservations.id))
        .innerJoin(courts, eq(reservations.courtId, courts.id))
        .innerJoin(profiles, eq(payments.userId, profiles.id))
        .where(eq(payments.status, 'pending'))
        .orderBy(asc(payments.createdAt)),
      db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(profiles)
        .where(eq(profiles.role, 'customer')),
    ]);

    const statusMap: Record<string, number> = {};
    let totalReservations = 0;
    for (const s of statusCountsRes) {
      statusMap[s.status] = s.count;
      totalReservations += s.count;
    }

    const activeCourtsCount = activeCourtsRes[0]?.count || 3;
    const maxDailyHours = activeCourtsCount * 3 * 16; // 3 unit (A/B/C) per lapangan × 16 jam (07:00-23:00)
    const todayBookedHours = todayHoursRes[0]?.bookedHours || 0;
    const occupancyPct = maxDailyHours > 0 ? Math.round((todayBookedHours / maxDailyHours) * 100) : 0;

    return res.json({
      stats: {
        totalRevenue: totalRevenueRes[0]?.total || 0,
        monthRevenue: monthRevenueRes[0]?.total || 0,
        totalReservations,
        waitingVerification: statusMap.waiting_verification || 0,
        confirmedCount: statusMap.confirmed || 0,
        pendingPaymentCount: statusMap.pending_payment || 0,
        cancelledCount: (statusMap.cancelled || 0) + (statusMap.expired || 0) + (statusMap.rejected || 0),
        todayBookedHours,
        occupancyPct,
        totalCustomers: totalCustomersRes[0]?.count || 0,
      },
      revenueByCourt: revenueByCourtRes,
      recentReservations: recentRes.map((r) => ({
        ...r.reservation,
        courtName: r.courtName,
        customerName: r.customerName,
        customerEmail: r.customerEmail,
      })),
      pendingVerifications: pendingPaymentsRes,
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat statistik dashboard admin.');
  }
});

// Admin Courts CRUD
apiRouter.get('/admin/courts', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(courts).orderBy(asc(courts.sortOrder), asc(courts.id));
    return res.json({ courts: rows });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat data lapangan.');
  }
});

apiRouter.post('/admin/courts', requireAuth, requireAdmin, async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const floorType = String(req.body?.floorType || '').trim();
    const hourlyRate = Number.parseInt(String(req.body?.hourlyRate || '0'), 10);
    const description = String(req.body?.description || '').trim();
    const imageUrl = String(
      req.body?.imageUrl || '/src/assets/images/court_championship_one_1795694810067.jpg'
    ).trim();
    const sortOrder = Number.parseInt(String(req.body?.sortOrder || '1'), 10);
    const isActive = req.body?.isActive !== false;

    if (!code || !name || !floorType || !Number.isInteger(hourlyRate) || hourlyRate < 10000) {
      return res.status(400).json({ error: 'Kode, nama, jenis lantai, dan tarif minimal Rp 10.000 wajib diisi.' });
    }

    const inserted = await db
      .insert(courts)
      .values({
        code,
        name,
        floorType,
        hourlyRate,
        description: description || 'Lapangan badminton indoor PandawaGor.',
        imageUrl,
        isActive,
        sortOrder: Number.isInteger(sortOrder) ? sortOrder : 1,
      })
      .returning();

    return res.status(201).json({ court: inserted[0] });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menambahkan lapangan baru.');
  }
});

apiRouter.patch('/admin/courts/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID lapangan tidak valid.' });
    }

    const existing = await db.select().from(courts).where(eq(courts.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Lapangan tidak ditemukan.' });
    }

    const current = existing[0];
    const hourlyRate =
      req.body?.hourlyRate !== undefined
        ? Number.parseInt(String(req.body.hourlyRate), 10)
        : current.hourlyRate;

    if (!Number.isInteger(hourlyRate) || hourlyRate < 10000) {
      return res.status(400).json({ error: 'Tarif sewa minimal Rp 10.000.' });
    }

    const updated = await db
      .update(courts)
      .set({
        name: req.body?.name !== undefined ? String(req.body.name).trim() : current.name,
        floorType: req.body?.floorType !== undefined ? String(req.body.floorType).trim() : current.floorType,
        hourlyRate,
        description: req.body?.description !== undefined ? String(req.body.description).trim() : current.description,
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : current.isActive,
        sortOrder:
          req.body?.sortOrder !== undefined
            ? Number.parseInt(String(req.body.sortOrder), 10)
            : current.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(courts.id, id))
      .returning();

    return res.json({ court: updated[0] });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memperbarui data lapangan.');
  }
});

apiRouter.delete('/admin/courts/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID lapangan tidak valid.' });
    }

    const linkedRes = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(reservations)
      .where(eq(reservations.courtId, id));

    if ((linkedRes[0]?.count || 0) > 0) {
      return res.status(409).json({
        error: 'Lapangan sudah memiliki riwayat reservasi. Nonaktifkan status lapangan alih-alih menghapus permanen.',
      });
    }

    await db.delete(courts).where(eq(courts.id, id));
    return res.json({ deleted: true });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menghapus lapangan.');
  }
});

// Admin Operating Hours
apiRouter.get('/admin/operating-hours', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(operatingHours).orderBy(asc(operatingHours.dayOfWeek));
    return res.json({ operatingHours: rows });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat jam operasional.');
  }
});

apiRouter.put('/admin/operating-hours', requireAuth, requireAdmin, async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'Data jam operasional tidak valid.' });
    }

    for (const item of items) {
      const dayOfWeek = Number.parseInt(String(item.dayOfWeek), 10);
      const openHour = Number.parseInt(String(item.openHour), 10);
      const closeHour = Number.parseInt(String(item.closeHour), 10);
      const isClosed = Boolean(item.isClosed);

      if (dayOfWeek < 0 || dayOfWeek > 6 || openHour < 0 || openHour > 23 || closeHour <= openHour || closeHour > 24) {
        return res.status(400).json({ error: 'Jam buka harus lebih kecil dari jam tutup (0-24).' });
      }

      await db
        .update(operatingHours)
        .set({ openHour, closeHour, isClosed, updatedAt: new Date() })
        .where(eq(operatingHours.dayOfWeek, dayOfWeek));
    }

    const updated = await db.select().from(operatingHours).orderBy(asc(operatingHours.dayOfWeek));
    return res.json({ operatingHours: updated });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menyimpan jam operasional.');
  }
});

// Admin Closures
apiRouter.get('/admin/closures', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        closure: courtClosures,
        courtName: courts.name,
      })
      .from(courtClosures)
      .leftJoin(courts, eq(courtClosures.courtId, courts.id))
      .orderBy(desc(courtClosures.closureDate));

    return res.json({
      closures: rows.map((r) => ({
        ...r.closure,
        courtName: r.courtName || 'Seluruh Arena PandawaGor',
      })),
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat jadwal tutup.');
  }
});

apiRouter.post('/admin/closures', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const courtIdRaw = req.body?.courtId;
    const courtId = courtIdRaw ? Number.parseInt(String(courtIdRaw), 10) : null;
    const closureDate = String(req.body?.closureDate || '');
    const fullDay = Boolean(req.body?.fullDay);
    const startHour = fullDay ? null : Number.parseInt(String(req.body?.startHour ?? ''), 10);
    const endHour = fullDay ? null : Number.parseInt(String(req.body?.endHour ?? ''), 10);
    const reason = String(req.body?.reason || '').trim();

    if (!isValidDateStr(closureDate)) {
      return res.status(400).json({ error: 'Tanggal tutup tidak valid.' });
    }
    if (!reason) {
      return res.status(400).json({ error: 'Alasan penutupan wajib diisi.' });
    }
    if (!fullDay && (startHour === null || endHour === null || !Number.isInteger(startHour) || !Number.isInteger(endHour) || endHour <= startHour)) {
      return res.status(400).json({ error: 'Rentang jam tutup tidak valid.' });
    }

    const inserted = await db
      .insert(courtClosures)
      .values({
        courtId,
        closureDate,
        startHour,
        endHour,
        reason: reason.slice(0, 200),
        createdBy: req.profile!.id,
      })
      .returning();

    return res.status(201).json({ closure: inserted[0] });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menambahkan jadwal tutup.');
  }
});

apiRouter.delete('/admin/closures/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID jadwal tutup tidak valid.' });
    }
    await db.delete(courtClosures).where(eq(courtClosures.id, id));
    return res.json({ deleted: true });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menghapus jadwal tutup.');
  }
});

// Admin Reservations & Verification
apiRouter.get('/admin/reservations', requireAuth, requireAdmin, async (req, res) => {
  try {
    await expireOverdueReservations(db);

    const status = String(req.query.status || 'all');
    const courtId = req.query.courtId ? Number.parseInt(String(req.query.courtId), 10) : null;
    const startDate = String(req.query.startDate || '');
    const endDate = String(req.query.endDate || '');
    const search = String(req.query.search || '').trim();

    const conditions = [];
    if (status !== 'all') conditions.push(eq(reservations.status, status));
    if (courtId) conditions.push(eq(reservations.courtId, courtId));
    if (isValidDateStr(startDate)) conditions.push(gte(reservations.reservationDate, startDate));
    if (isValidDateStr(endDate)) conditions.push(lte(reservations.reservationDate, endDate));
    if (search) {
      conditions.push(
        or(
          ilike(reservations.bookingCode, `%${search}%`),
          ilike(profiles.fullName, `%${search}%`),
          ilike(profiles.email, `%${search}%`)
        )
      );
    }

    const rows = await db
      .select({
        reservation: reservations,
        court: {
          id: courts.id,
          code: courts.code,
          name: courts.name,
        },
        customer: {
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          phone: profiles.phone,
        },
        payment: {
          id: payments.id,
          amount: payments.amount,
          bankName: payments.bankName,
          senderName: payments.senderName,
          senderAccount: payments.senderAccount,
          transferDate: payments.transferDate,
          proofFileName: payments.proofFileName,
          status: payments.status,
          adminNote: payments.adminNote,
          verifiedAt: payments.verifiedAt,
        },
      })
      .from(reservations)
      .innerJoin(courts, eq(reservations.courtId, courts.id))
      .innerJoin(profiles, eq(reservations.userId, profiles.id))
      .leftJoin(payments, eq(payments.reservationId, reservations.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(reservations.createdAt));

    return res.json({
      reservations: rows.map((r) => ({
        ...r.reservation,
        court: r.court,
        customer: r.customer,
        payment: r.payment?.id ? r.payment : null,
      })),
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat daftar reservasi.');
  }
});

apiRouter.post('/admin/reservations/:id/cancel', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const reservationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
      return res.status(400).json({ error: 'ID reservasi tidak valid.' });
    }
    const reason = String(req.body?.reason || 'Dibatalkan oleh Admin');
    const updated = await cancelReservationAtomic({
      reservationId,
      actorId: req.profile!.id,
      isAdmin: true,
      reason,
    });
    return res.json({ reservation: updated });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal membatalkan reservasi.');
  }
});

apiRouter.post('/admin/payments/:id/verify', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const paymentId = Number.parseInt(req.params.id, 10);
    const action = String(req.body?.action || '') as 'approve' | 'reject';
    const adminNote = String(req.body?.adminNote || '');

    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'ID pembayaran tidak valid.' });
    }
    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({ error: 'Aksi verifikasi harus approve atau reject.' });
    }

    const updated = await verifyPaymentAtomic({
      paymentId,
      adminId: req.profile!.id,
      action,
      adminNote,
    });

    return res.json({ reservation: updated });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memverifikasi pembayaran.');
  }
});

// Admin Customers Management
apiRouter.get('/admin/customers', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        fullName: profiles.fullName,
        phone: profiles.phone,
        role: profiles.role,
        isActive: profiles.isActive,
        createdAt: profiles.createdAt,
        totalBookings: sql<number>`COUNT(${reservations.id})::int`,
        confirmedSpend: sql<number>`COALESCE(SUM(CASE WHEN ${reservations.status} = 'confirmed' THEN ${reservations.totalPrice} ELSE 0 END), 0)::int`,
      })
      .from(profiles)
      .leftJoin(reservations, eq(reservations.userId, profiles.id))
      .groupBy(profiles.id)
      .orderBy(desc(profiles.createdAt));

    return res.json({ customers: rows });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat data pelanggan.');
  }
});

apiRouter.patch('/admin/customers/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID pelanggan tidak valid.' });
    }
    if (id === req.profile!.id && req.body?.isActive === false) {
      return res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
    }

    const existing = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    }

    const updated = await db
      .update(profiles)
      .set({
        isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing[0].isActive,
        fullName: req.body?.fullName !== undefined ? String(req.body.fullName).trim() : existing[0].fullName,
        phone: req.body?.phone !== undefined ? String(req.body.phone).trim() : existing[0].phone,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, id))
      .returning();

    return res.json({ customer: sanitizeProfile(updated[0]) });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memperbarui data pelanggan.');
  }
});

// Admin Settings
apiRouter.get('/admin/settings', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const settingMap = await getSettingMap();
    return res.json({ settings: settingMap });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal memuat pengaturan sistem.');
  }
});

apiRouter.put('/admin/settings', requireAuth, requireAdmin, async (req, res) => {
  try {
    const allowedKeys = [
      'venue_name',
      'venue_address',
      'venue_phone',
      'bank_name',
      'bank_account_number',
      'bank_account_holder',
      'payment_deadline_minutes',
      'cancel_min_hours_before',
      'max_booking_days_ahead',
    ];

    const payload = req.body?.settings || {};
    for (const key of allowedKeys) {
      if (payload[key] !== undefined) {
        const val = String(payload[key]).trim();
        await db
          .insert(settings)
          .values({ key, value: val, description: key })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: val, updatedAt: new Date() },
          });
      }
    }

    const updated = await getSettingMap();
    return res.json({ settings: updated });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menyimpan pengaturan.');
  }
});

// Admin Reports (Reservasi & Pendapatan + Filter Tanggal/Status)
apiRouter.get('/admin/reports', requireAuth, requireAdmin, async (req, res) => {
  try {
    await expireOverdueReservations(db);

    const startDate = String(req.query.startDate || '');
    const endDate = String(req.query.endDate || '');
    const status = String(req.query.status || 'all');
    const courtId = req.query.courtId ? Number.parseInt(String(req.query.courtId), 10) : null;

    const conditions = [];
    if (isValidDateStr(startDate)) conditions.push(gte(reservations.reservationDate, startDate));
    if (isValidDateStr(endDate)) conditions.push(lte(reservations.reservationDate, endDate));
    if (status !== 'all') conditions.push(eq(reservations.status, status));
    if (courtId) conditions.push(eq(reservations.courtId, courtId));

    const rows = await db
      .select({
        reservation: reservations,
        courtName: courts.name,
        courtCode: courts.code,
        customerName: profiles.fullName,
        customerEmail: profiles.email,
        paymentBank: payments.bankName,
        paymentStatus: payments.status,
      })
      .from(reservations)
      .innerJoin(courts, eq(reservations.courtId, courts.id))
      .innerJoin(profiles, eq(reservations.userId, profiles.id))
      .leftJoin(payments, eq(payments.reservationId, reservations.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(reservations.reservationDate), asc(reservations.startHour));

    let totalRevenue = 0;
    let confirmedBookings = 0;
    let totalHours = 0;
    const courtSummary: Record<string, { courtName: string; bookings: number; hours: number; revenue: number }> = {};

    for (const r of rows) {
      if (!courtSummary[r.courtCode]) {
        courtSummary[r.courtCode] = { courtName: r.courtName, bookings: 0, hours: 0, revenue: 0 };
      }
      courtSummary[r.courtCode].bookings += 1;
      if (r.reservation.status === 'confirmed') {
        totalRevenue += r.reservation.totalPrice;
        confirmedBookings += 1;
        totalHours += r.reservation.durationHours;
        courtSummary[r.courtCode].hours += r.reservation.durationHours;
        courtSummary[r.courtCode].revenue += r.reservation.totalPrice;
      }
    }

    return res.json({
      summary: {
        totalRecords: rows.length,
        confirmedBookings,
        totalHours,
        totalRevenue,
      },
      courtSummary: Object.values(courtSummary),
      records: rows.map((r) => ({
        ...r.reservation,
        courtName: r.courtName,
        courtCode: r.courtCode,
        customerName: r.customerName,
        customerEmail: r.customerEmail,
        paymentBank: r.paymentBank || '-',
        paymentStatus: r.paymentStatus || '-',
      })),
    });
  } catch (error) {
    return handleRouteError(res, error, 'Gagal menyusun laporan.');
  }
});
