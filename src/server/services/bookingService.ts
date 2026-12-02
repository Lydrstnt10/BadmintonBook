import crypto from 'crypto';
import { and, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  courtClosures,
  courts,
  operatingHours,
  payments,
  reservations,
  settings,
} from '../../db/schema.ts';

export class BookingError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Helper waktu Jakarta (WIB / UTC+7) agar validasi jam operasional & jadwal akurat
export function getJakartaNow(): { dateStr: string; hour: number; now: Date } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hour = Number.parseInt(hourStr, 10) % 24;
  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    now,
  };
}

export function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export async function getSettingMap(): Promise<Record<string, string>> {
  try {
    const rows = await db.select().from(settings);
    const map: Record<string, string> = {};
    for (const r of rows) {
      if (r.key !== 'admin_passcode_hash') {
        map[r.key] = r.value;
      }
    }
    return map;
  } catch (error) {
    console.error('Failed loading settings:', error);
    throw new Error('Gagal memuat pengaturan sistem.', { cause: error });
  }
}

export async function expireOverdueReservations(executor: typeof db = db): Promise<number> {
  try {
    const updated = await executor
      .update(reservations)
      .set({
        status: 'expired',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(reservations.status, 'pending_payment'),
          lt(reservations.paymentDeadline, new Date())
        )
      )
      .returning({ id: reservations.id });
    return updated.length;
  } catch (error) {
    console.error('Failed expiring overdue reservations:', error);
    throw new Error('Gagal memperbarui status reservasi kedaluwarsa.', { cause: error });
  }
}

export const VALID_SUB_COURTS = ['A', 'B', 'C'] as const;
export type SubCourtCode = (typeof VALID_SUB_COURTS)[number];

export function normalizeSubCourt(raw: unknown): SubCourtCode {
  const val = String(raw ?? 'A').trim().toUpperCase();
  if (val === 'A' || val === 'B' || val === 'C') {
    return val;
  }
  throw new BookingError('Unit lapangan harus A, B, atau C.', 400);
}

export interface SlotAvailabilityItem {
  hour: number;
  label: string;
  status: 'available' | 'booked' | 'pending' | 'closed' | 'past';
  reason?: string;
}

export async function getDynamicAvailability(
  courtId: number,
  dateStr: string,
  subCourtRaw: unknown = 'A'
) {
  const subCourt = normalizeSubCourt(subCourtRaw);
  if (!isValidDateStr(dateStr)) {
    throw new BookingError('Format tanggal tidak valid (gunakan YYYY-MM-DD).', 400);
  }

  await expireOverdueReservations(db);

  const settingMap = await getSettingMap();
  const maxDaysAhead = Number.parseInt(settingMap.max_booking_days_ahead || '30', 10);
  const jakarta = getJakartaNow();
  const maxDateStr = addDaysToDateStr(jakarta.dateStr, maxDaysAhead);

  if (dateStr < jakarta.dateStr) {
    throw new BookingError('Tanggal pemesanan tidak boleh di masa lalu.', 400);
  }
  if (dateStr > maxDateStr) {
    throw new BookingError(`Pemesanan maksimal ${maxDaysAhead} hari ke depan.`, 400);
  }

  const courtRows = await db.select().from(courts).where(eq(courts.id, courtId)).limit(1);
  if (courtRows.length === 0) {
    throw new BookingError('Lapangan tidak ditemukan.', 404);
  }
  const court = courtRows[0];

  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const opRows = await db
    .select()
    .from(operatingHours)
    .where(eq(operatingHours.dayOfWeek, dayOfWeek))
    .limit(1);

  const opHour = opRows[0] ?? {
    dayOfWeek,
    dayName: 'Hari',
    openHour: 7,
    closeHour: 23,
    isClosed: false,
  };

  const closures = await db
    .select()
    .from(courtClosures)
    .where(
      and(
        eq(courtClosures.closureDate, dateStr),
        or(eq(courtClosures.courtId, courtId), isNull(courtClosures.courtId))
      )
    );

  const activeBookings = await db
    .select({
      subCourt: reservations.subCourt,
      startHour: reservations.startHour,
      endHour: reservations.endHour,
      status: reservations.status,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.courtId, courtId),
        eq(reservations.reservationDate, dateStr),
        inArray(reservations.status, ['pending_payment', 'waiting_verification', 'confirmed'])
      )
    );

  const buildSlotsForUnit = (unit: SubCourtCode): SlotAvailabilityItem[] => {
    const unitBookings = activeBookings.filter((b) => (b.subCourt || 'A') === unit);
    const list: SlotAvailabilityItem[] = [];

    for (let h = opHour.openHour; h < opHour.closeHour; h++) {
      const label = `${String(h).padStart(2, '0')}:00 - ${String(h + 1).padStart(2, '0')}:00`;

      if (!court.isActive) {
        list.push({ hour: h, label, status: 'closed', reason: 'Lapangan sedang nonaktif' });
        continue;
      }

      if (opHour.isClosed) {
        list.push({ hour: h, label, status: 'closed', reason: 'GOR tutup sesuai jam operasional' });
        continue;
      }

      const closureMatch = closures.find((c) => {
        if (c.startHour === null || c.endHour === null) return true;
        return h >= c.startHour && h < c.endHour;
      });
      if (closureMatch) {
        list.push({
          hour: h,
          label,
          status: 'closed',
          reason: closureMatch.reason || 'Lapangan ditutup sementara',
        });
        continue;
      }

      if (dateStr === jakarta.dateStr && h <= jakarta.hour) {
        list.push({ hour: h, label, status: 'past', reason: 'Waktu sudah berlalu' });
        continue;
      }

      const bookingMatch = unitBookings.find((b) => h >= b.startHour && h < b.endHour);
      if (bookingMatch) {
        if (bookingMatch.status === 'confirmed') {
          list.push({ hour: h, label, status: 'booked', reason: `Unit ${unit} sudah dikonfirmasi` });
        } else {
          list.push({
            hour: h,
            label,
            status: 'pending',
            reason: `Unit ${unit} sedang dalam proses pembayaran`,
          });
        }
        continue;
      }

      list.push({ hour: h, label, status: 'available' });
    }
    return list;
  };

  const slots = buildSlotsForUnit(subCourt);
  const unitSummary = VALID_SUB_COURTS.map((unit) => {
    const unitSlots = unit === subCourt ? slots : buildSlotsForUnit(unit);
    return {
      subCourt: unit,
      availableCount: unitSlots.filter((s) => s.status === 'available').length,
      totalCount: unitSlots.length,
    };
  });

  return {
    court,
    subCourt,
    date: dateStr,
    dayName: opHour.dayName,
    openHour: opHour.openHour,
    closeHour: opHour.closeHour,
    isOperatingDayClosed: opHour.isClosed,
    slots,
    unitSummary,
  };
}

export async function createReservationAtomic(params: {
  userId: number;
  courtId: number;
  subCourt?: string;
  reservationDate: string;
  startHour: number;
  durationHours: number;
  notes?: string;
}) {
  const { userId, courtId, reservationDate, startHour, durationHours, notes = '' } = params;
  const subCourt = normalizeSubCourt(params.subCourt);

  if (!isValidDateStr(reservationDate)) {
    throw new BookingError('Format tanggal tidak valid.', 400);
  }
  if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) {
    throw new BookingError('Jam mulai tidak valid.', 400);
  }
  if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 6) {
    throw new BookingError('Durasi pemesanan harus antara 1 hingga 6 jam.', 400);
  }

  const endHour = startHour + durationHours;
  if (endHour > 24) {
    throw new BookingError('Durasi melebihi batas jam harian.', 400);
  }

  const settingMap = await getSettingMap();
  const paymentDeadlineMinutes = Number.parseInt(
    settingMap.payment_deadline_minutes || '30',
    10
  );
  const maxDaysAhead = Number.parseInt(settingMap.max_booking_days_ahead || '30', 10);
  const jakarta = getJakartaNow();
  const maxDateStr = addDaysToDateStr(jakarta.dateStr, maxDaysAhead);

  if (reservationDate < jakarta.dateStr) {
    throw new BookingError('Tidak dapat memesan tanggal yang sudah berlalu.', 400);
  }
  if (reservationDate > maxDateStr) {
    throw new BookingError(`Pemesanan maksimal ${maxDaysAhead} hari ke depan.`, 400);
  }
  if (reservationDate === jakarta.dateStr && startHour <= jakarta.hour) {
    throw new BookingError('Jam mulai sudah terlewati untuk hari ini.', 400);
  }

  try {
    return await db.transaction(async (tx) => {
      // 1. Bebaskan slot kedaluwarsa terlebih dahulu
      await tx
        .update(reservations)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(
          and(
            eq(reservations.status, 'pending_payment'),
            lt(reservations.paymentDeadline, new Date())
          )
        );

      // 2. Kunci baris lapangan dengan FOR UPDATE untuk mencegah race condition / double booking
      const lockedCourtRes = await tx.execute(
        sql`SELECT id, name, hourly_rate, is_active FROM courts WHERE id = ${courtId} FOR UPDATE`
      );
      const lockedCourt = lockedCourtRes.rows[0] as
        | { id: number; name: string; hourly_rate: number; is_active: boolean }
        | undefined;

      if (!lockedCourt) {
        throw new BookingError('Lapangan tidak ditemukan.', 404);
      }
      if (!lockedCourt.is_active) {
        throw new BookingError('Lapangan ini sedang tidak tersedia untuk pemesanan.', 400);
      }

      // 3. Validasi jam operasional
      const dayOfWeek = getDayOfWeekFromDateStr(reservationDate);
      const opRows = await tx
        .select()
        .from(operatingHours)
        .where(eq(operatingHours.dayOfWeek, dayOfWeek))
        .limit(1);

      const opHour = opRows[0];
      if (!opHour || opHour.isClosed) {
        throw new BookingError('GOR tutup pada hari yang dipilih.', 400);
      }
      if (startHour < opHour.openHour || endHour > opHour.closeHour) {
        throw new BookingError(
          `Jam bermain harus berada dalam jam operasional (${String(opHour.openHour).padStart(2, '0')}:00 - ${String(opHour.closeHour).padStart(2, '0')}:00).`,
          400
        );
      }

      // 4. Validasi jadwal tutup khusus (court_closures)
      const closures = await tx
        .select()
        .from(courtClosures)
        .where(
          and(
            eq(courtClosures.closureDate, reservationDate),
            or(eq(courtClosures.courtId, courtId), isNull(courtClosures.courtId))
          )
        );

      for (const c of closures) {
        if (c.startHour === null || c.endHour === null) {
          throw new BookingError(`Lapangan tutup pada tanggal tersebut: ${c.reason}`, 409);
        }
        if (startHour < c.endHour && endHour > c.startHour) {
          throw new BookingError(
            `Jadwal bertabrakan dengan jadwal tutup (${String(c.startHour).padStart(2, '0')}:00-${String(c.endHour).padStart(2, '0')}:00): ${c.reason}`,
            409
          );
        }
      }

      // 5. Validasi tumpang tindih reservasi aktif khusus pada unit sub_court (A/B/C)
      const overlapping = await tx
        .select({ id: reservations.id, startHour: reservations.startHour, endHour: reservations.endHour })
        .from(reservations)
        .where(
          and(
            eq(reservations.courtId, courtId),
            eq(reservations.subCourt, subCourt),
            eq(reservations.reservationDate, reservationDate),
            inArray(reservations.status, ['pending_payment', 'waiting_verification', 'confirmed']),
            lt(reservations.startHour, endHour),
            gt(reservations.endHour, startHour)
          )
        );

      if (overlapping.length > 0) {
        throw new BookingError(
          `${lockedCourt.name} (Unit ${subCourt}) pada jam tersebut sudah dipesan atau sedang menunggu pembayaran pengguna lain.`,
          409
        );
      }

      // 6. Hitung harga mutlak di server dari tarif DB
      const hourlyRateSnapshot = lockedCourt.hourly_rate;
      const totalPrice = hourlyRateSnapshot * durationHours;
      const dateCompact = reservationDate.replace(/-/g, '');
      const randCode = crypto.randomBytes(2).toString('hex').toUpperCase();
      const bookingCode = `PG-${dateCompact}-${randCode}`;
      const paymentDeadline = new Date(Date.now() + paymentDeadlineMinutes * 60 * 1000);

      const inserted = await tx
        .insert(reservations)
        .values({
          bookingCode,
          userId,
          courtId,
          subCourt,
          reservationDate,
          startHour,
          durationHours,
          endHour,
          hourlyRateSnapshot,
          totalPrice,
          status: 'pending_payment',
          notes: notes.trim().slice(0, 300),
          paymentDeadline,
        })
        .returning();

      return inserted[0];
    });
  } catch (error) {
    if (error instanceof BookingError) throw error;
    console.error('Error creating reservation:', error);
    throw new Error('Gagal membuat reservasi. Silakan coba lagi.', { cause: error });
  }
}

export function validatePaymentImageBuffer(mimeType: string, base64Data: string) {
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedMimes.includes(mimeType)) {
    throw new BookingError('Format file bukti transfer harus JPG, PNG, atau WEBP.', 400);
  }

  const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length < 16) {
    throw new BookingError('File bukti transfer tidak valid atau rusak.', 400);
  }
  if (buffer.length > 3 * 1024 * 1024) {
    throw new BookingError('Ukuran file bukti transfer maksimal 3 MB.', 400);
  }

  // Cek magic bytes agar tidak ada file palsu/executable
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (mimeType === 'image/png' && !isPng) {
    throw new BookingError('Isi file tidak sesuai format PNG.', 400);
  }
  if (mimeType === 'image/jpeg' && !isJpeg) {
    throw new BookingError('Isi file tidak sesuai format JPG/JPEG.', 400);
  }
  if (mimeType === 'image/webp' && !isWebp) {
    throw new BookingError('Isi file tidak sesuai format WEBP.', 400);
  }

  return cleanBase64;
}

export async function submitPaymentProofAtomic(params: {
  reservationId: number;
  userId: number;
  bankName: string;
  senderName: string;
  senderAccount: string;
  transferDate: string;
  proofFileName: string;
  proofMimeType: string;
  proofBase64: string;
}) {
  const cleanBase64 = validatePaymentImageBuffer(params.proofMimeType, params.proofBase64);
  const safeBankName = params.bankName.trim().slice(0, 80) || 'Transfer Bank';
  const safeSenderName = params.senderName.trim().slice(0, 120) || 'Pelanggan';

  try {
    return await db.transaction(async (tx) => {
      await expireOverdueReservations(tx as unknown as typeof db);

      const resRows = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.id, params.reservationId))
        .limit(1);

      if (resRows.length === 0) {
        throw new BookingError('Reservasi tidak ditemukan.', 404);
      }
      const resv = resRows[0];
      if (resv.userId !== params.userId) {
        throw new BookingError('Anda tidak memiliki akses ke reservasi ini.', 403);
      }
      if (resv.status === 'expired') {
        throw new BookingError('Batas waktu pembayaran sudah habis. Silakan buat reservasi baru.', 400);
      }
      if (resv.status === 'cancelled' || resv.status === 'confirmed') {
        throw new BookingError('Status reservasi ini tidak memungkinkan unggah bukti pembayaran.', 400);
      }
      if (resv.status === 'pending_payment' && new Date(resv.paymentDeadline) < new Date()) {
        await tx
          .update(reservations)
          .set({ status: 'expired', updatedAt: new Date() })
          .where(eq(reservations.id, resv.id));
        throw new BookingError('Batas waktu pembayaran telah kedaluwarsa.', 400);
      }

      const safeFileName = params.proofFileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'bukti.jpg';

      const paymentRows = await tx
        .insert(payments)
        .values({
          reservationId: resv.id,
          userId: params.userId,
          amount: resv.totalPrice, // Selalu gunakan totalPrice dari server
          bankName: safeBankName,
          senderName: safeSenderName,
          senderAccount: params.senderAccount.trim().slice(0, 50),
          transferDate: params.transferDate.trim().slice(0, 30) || getJakartaNow().dateStr,
          proofFileName: safeFileName,
          proofMimeType: params.proofMimeType,
          proofBase64: cleanBase64,
          status: 'pending',
          adminNote: '',
        })
        .onConflictDoUpdate({
          target: payments.reservationId,
          set: {
            amount: resv.totalPrice,
            bankName: safeBankName,
            senderName: safeSenderName,
            senderAccount: params.senderAccount.trim().slice(0, 50),
            transferDate: params.transferDate.trim().slice(0, 30) || getJakartaNow().dateStr,
            proofFileName: safeFileName,
            proofMimeType: params.proofMimeType,
            proofBase64: cleanBase64,
            status: 'pending',
            adminNote: '',
            verifiedBy: null,
            verifiedAt: null,
            updatedAt: new Date(),
          },
        })
        .returning({
          id: payments.id,
          reservationId: payments.reservationId,
          amount: payments.amount,
          bankName: payments.bankName,
          senderName: payments.senderName,
          status: payments.status,
          createdAt: payments.createdAt,
        });

      await tx
        .update(reservations)
        .set({ status: 'waiting_verification', updatedAt: new Date() })
        .where(eq(reservations.id, resv.id));

      return paymentRows[0];
    });
  } catch (error) {
    if (error instanceof BookingError) throw error;
    console.error('Error submitting payment proof:', error);
    throw new Error('Gagal menyimpan bukti pembayaran.', { cause: error });
  }
}

export async function cancelReservationAtomic(params: {
  reservationId: number;
  actorId: number;
  isAdmin: boolean;
  reason: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.id, params.reservationId))
        .limit(1);

      if (rows.length === 0) {
        throw new BookingError('Reservasi tidak ditemukan.', 404);
      }
      const resv = rows[0];

      if (!params.isAdmin && resv.userId !== params.actorId) {
        throw new BookingError('Anda tidak berhak membatalkan reservasi ini.', 403);
      }
      if (['cancelled', 'expired', 'rejected'].includes(resv.status)) {
        throw new BookingError('Reservasi sudah tidak aktif.', 400);
      }

      if (!params.isAdmin && resv.status === 'confirmed') {
        const settingMap = await getSettingMap();
        const minHours = Number.parseInt(settingMap.cancel_min_hours_before || '6', 10);
        const startIso = `${resv.reservationDate}T${String(resv.startHour).padStart(2, '0')}:00:00+07:00`;
        const startMs = new Date(startIso).getTime();
        const diffHours = (startMs - Date.now()) / (1000 * 60 * 60);
        if (diffHours < minHours) {
          throw new BookingError(
            `Pembatalan reservasi yang sudah dikonfirmasi minimal dilakukan ${minHours} jam sebelum jadwal bermain.`,
            400
          );
        }
      }

      const updated = await tx
        .update(reservations)
        .set({
          status: 'cancelled',
          cancelReason: params.reason.trim().slice(0, 250) || (params.isAdmin ? 'Dibatalkan oleh Admin' : 'Dibatalkan oleh Pelanggan'),
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(reservations.id, resv.id))
        .returning();

      return updated[0];
    });
  } catch (error) {
    if (error instanceof BookingError) throw error;
    console.error('Error cancelling reservation:', error);
    throw new Error('Gagal membatalkan reservasi.', { cause: error });
  }
}

export async function verifyPaymentAtomic(params: {
  paymentId: number;
  adminId: number;
  action: 'approve' | 'reject';
  adminNote?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const pRows = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, params.paymentId))
        .limit(1);

      if (pRows.length === 0) {
        throw new BookingError('Data pembayaran tidak ditemukan.', 404);
      }
      const payment = pRows[0];

      const resRows = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.id, payment.reservationId))
        .limit(1);

      if (resRows.length === 0) {
        throw new BookingError('Reservasi terkait tidak ditemukan.', 404);
      }
      const resv = resRows[0];

      if (resv.status === 'cancelled' || resv.status === 'expired') {
        throw new BookingError('Reservasi sudah dibatalkan atau kedaluwarsa.', 400);
      }

      if (params.action === 'approve') {
        // Pastikan tidak ada jadwal confirmed lain yang bertabrakan pada unit sub_court yang sama
        const conflict = await tx
          .select({ id: reservations.id })
          .from(reservations)
          .where(
            and(
              eq(reservations.courtId, resv.courtId),
              eq(reservations.subCourt, resv.subCourt),
              eq(reservations.reservationDate, resv.reservationDate),
              eq(reservations.status, 'confirmed'),
              lt(reservations.startHour, resv.endHour),
              gt(reservations.endHour, resv.startHour)
            )
          );
        if (conflict.some((c) => c.id !== resv.id)) {
          throw new BookingError('Slot waktu pada unit lapangan ini sudah memiliki reservasi terkonfirmasi lain.', 409);
        }

        await tx
          .update(payments)
          .set({
            status: 'verified',
            adminNote: (params.adminNote || 'Pembayaran terverifikasi').trim().slice(0, 250),
            verifiedBy: params.adminId,
            verifiedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id));

        const updatedRes = await tx
          .update(reservations)
          .set({
            status: 'confirmed',
            confirmedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(reservations.id, resv.id))
          .returning();

        return updatedRes[0];
      } else {
        await tx
          .update(payments)
          .set({
            status: 'rejected',
            adminNote: (params.adminNote || 'Bukti transfer ditolak').trim().slice(0, 250),
            verifiedBy: params.adminId,
            verifiedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id));

        const updatedRes = await tx
          .update(reservations)
          .set({
            status: 'rejected',
            updatedAt: new Date(),
          })
          .where(eq(reservations.id, resv.id))
          .returning();

        return updatedRes[0];
      }
    });
  } catch (error) {
    if (error instanceof BookingError) throw error;
    console.error('Error verifying payment:', error);
    throw new Error('Gagal memproses verifikasi pembayaran.', { cause: error });
  }
}
