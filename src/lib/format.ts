import type { ReservationStatus } from '../types/index';

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatHourRange(startHour: number, endHour: number): string {
  return `${formatHour(startHour)} – ${formatHour(endHour)}`;
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatShortDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(iso));
}

export function addDaysDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getStatusMeta(status: ReservationStatus | string): {
  label: string;
  textColor: string;
  borderColor: string;
  bgColor: string;
} {
  switch (status) {
    case 'pending_payment':
      return {
        label: 'Menunggu Pembayaran',
        textColor: 'text-amber-800',
        borderColor: 'border-amber-200',
        bgColor: 'bg-amber-50',
      };
    case 'waiting_verification':
      return {
        label: 'Menunggu Verifikasi',
        textColor: 'text-blue-800',
        borderColor: 'border-blue-200',
        bgColor: 'bg-blue-50',
      };
    case 'confirmed':
      return {
        label: 'Dikonfirmasi',
        textColor: 'text-emerald-800',
        borderColor: 'border-emerald-200',
        bgColor: 'bg-emerald-50',
      };
    case 'rejected':
      return {
        label: 'Pembayaran Ditolak',
        textColor: 'text-rose-800',
        borderColor: 'border-rose-200',
        bgColor: 'bg-rose-50',
      };
    case 'cancelled':
      return {
        label: 'Dibatalkan',
        textColor: 'text-slate-700',
        borderColor: 'border-slate-200',
        bgColor: 'bg-slate-100',
      };
    case 'expired':
      return {
        label: 'Kedaluwarsa',
        textColor: 'text-slate-600',
        borderColor: 'border-slate-200',
        bgColor: 'bg-slate-100',
      };
    default:
      return {
        label: status,
        textColor: 'text-slate-700',
        borderColor: 'border-slate-200',
        bgColor: 'bg-slate-50',
      };
  }
}

export function formatRemainingTime(deadlineIso: string): {
  expired: boolean;
  label: string;
} {
  const diffMs = new Date(deadlineIso).getTime() - Date.now();
  if (diffMs <= 0) {
    return { expired: true, label: 'Waktu habis' };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    expired: false,
    label: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  };
}
