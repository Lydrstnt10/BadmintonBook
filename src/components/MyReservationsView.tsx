import { useEffect, useState, FormEvent } from 'react';
import {
  Ban,
  Copy,
  Eye,
  Printer,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, fetchProtectedProofBlobUrl } from '../lib/api';
import {
  formatDateId,
  formatDateTimeId,
  formatHourRange,
  formatRemainingTime,
  formatRupiah,
} from '../lib/format';
import type { ReservationItem, VenueSettings } from '../types/index';
import { StatusBadge } from './StatusBadge';

interface MyReservationsViewProps {
  settings: VenueSettings;
  todayJakarta: string;
  onGoBooking: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function MyReservationsView({
  settings,
  todayJakarta,
  onGoBooking,
  notify,
}: MyReservationsViewProps) {
  const [reservations, setReservations] = useState<ReservationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [, setTick] = useState(0);

  // Payment upload modal state
  const [payingItem, setPayingItem] = useState<ReservationItem | null>(null);
  const [bankName, setBankName] = useState('BCA');
  const [senderName, setSenderName] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [transferDate, setTransferDate] = useState(todayJakarta);
  const [proofFile, setProofFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);

  // Cancel modal state
  const [cancellingItem, setCancellingItem] = useState<ReservationItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Proof image viewer state
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);

  // Printable ticket state
  const [ticketItem, setTicketItem] = useState<ReservationItem | null>(null);

  const loadReservations = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ reservations: ReservationItem[] }>('/api/reservations');
      setReservations(data.reservations);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Reservasi', err?.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReservations();
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const filtered = reservations.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        item.bookingCode.toLowerCase().includes(q) ||
        item.court.name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      notify('error', 'Format File Ditolak', 'Gunakan JPG, PNG, atau WEBP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      notify('error', 'File Terlalu Besar', 'Maksimal ukuran file adalah 3 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.split(',')[1] || '';
      setProofFile({
        name: file.name,
        mimeType: file.type,
        base64,
        previewUrl: result,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payingItem || !proofFile) return;
    setSubmittingPay(true);
    try {
      await apiFetch(`/api/reservations/${payingItem.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          bankName,
          senderName,
          senderAccount,
          transferDate,
          proofFileName: proofFile.name,
          proofMimeType: proofFile.mimeType,
          proofBase64: proofFile.base64,
        }),
      });
      notify('success', 'Bukti Transfer Terkirim', 'Menunggu verifikasi admin PandawaGor.');
      setPayingItem(null);
      setProofFile(null);
      loadReservations();
    } catch (err: any) {
      notify('error', 'Unggah Gagal', err?.message);
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancellingItem) return;
    setSubmittingCancel(true);
    try {
      await apiFetch(`/api/reservations/${cancellingItem.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      notify('success', 'Reservasi Dibatalkan', `Kode ${cancellingItem.bookingCode} telah dibatalkan.`);
      setCancellingItem(null);
      setCancelReason('');
      loadReservations();
    } catch (err: any) {
      notify('error', 'Pembatalan Ditolak', err?.message);
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleOpenProof = async (paymentId: number) => {
    try {
      const url = await fetchProtectedProofBlobUrl(paymentId);
      setViewingProofUrl(url);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Bukti', err?.message);
    }
  };

  const closeProofModal = () => {
    if (viewingProofUrl) URL.revokeObjectURL(viewingProofUrl);
    setViewingProofUrl(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Riwayat &amp; Status Pemesanan
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Reservasi Saya
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadReservations}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={onGoBooking}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            Buat Reservasi Baru
          </button>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'pending_payment', label: 'Belum Bayar' },
            { id: 'waiting_verification', label: 'Verifikasi' },
            { id: 'confirmed', label: 'Dikonfirmasi' },
            { id: 'cancelled', label: 'Dibatalkan' },
            { id: 'expired', label: 'Kedaluwarsa' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode booking / lapangan..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:border-blue-600 outline-none"
          />
        </div>
      </div>

      {/* Reservations List */}
      {loading ? (
        <div className="space-y-4 no-print">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-100 animate-pulse border border-slate-200" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3 no-print">
          <p className="font-display text-lg font-bold text-slate-900">
            Belum Ada Reservasi
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Anda belum memiliki data reservasi pada filter ini. Pilih lapangan dan jadwal bermain Anda sekarang.
          </p>
          <button
            type="button"
            onClick={onGoBooking}
            className="inline-flex px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
          >
            Pesan Lapangan Sekarang
          </button>
        </div>
      ) : (
        <div className="space-y-4 no-print">
          {filtered.map((item) => {
            const rem = formatRemainingTime(item.paymentDeadline);
            const canUpload =
              (item.status === 'pending_payment' && !rem.expired) ||
              item.status === 'rejected';
            const canCancel = ['pending_payment', 'waiting_verification', 'confirmed'].includes(
              item.status
            );

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {item.bookingCode}
                    </span>
                    <StatusBadge status={item.status} />
                    {item.status === 'pending_payment' && (
                      <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                        Batas bayar: {rem.label}
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-lg font-bold text-slate-900">
                    {item.court.name} · Unit {item.subCourt || 'A'}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                    <span>{formatDateId(item.reservationDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatHourRange(item.startHour, item.endHour)} ({item.durationHours} jam)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-display font-bold text-blue-700 tabular-nums">
                      {formatRupiah(item.totalPrice)}
                    </span>
                  </div>

                  {item.payment?.adminNote && (
                    <p className="text-xs text-slate-600 pt-1">
                      Catatan Admin: <strong className="text-slate-900">{item.payment.adminNote}</strong>
                    </p>
                  )}
                  {item.cancelReason && (
                    <p className="text-xs text-slate-600 pt-1">
                      Alasan Pembatalan: <strong className="text-slate-900">{item.cancelReason}</strong>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {canUpload && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayingItem(item);
                        setSenderName(item.payment?.senderName || '');
                        setBankName(item.payment?.bankName || 'BCA');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{item.status === 'rejected' ? 'Unggah Ulang Bukti' : 'Unggah Bukti Bayar'}</span>
                    </button>
                  )}

                  {item.payment && (
                    <button
                      type="button"
                      onClick={() => handleOpenProof(item.payment!.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Lihat Bukti</span>
                    </button>
                  )}

                  {item.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => setTicketItem(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Tiket</span>
                    </button>
                  )}

                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => setCancellingItem(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Batalkan</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Unggah Bukti Pembayaran */}
      {payingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">
                  Unggah Bukti Transfer · {payingItem.bookingCode}
                </h3>
                <p className="text-xs text-slate-300">
                  Total Tagihan: {formatRupiah(payingItem.totalPrice)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingItem(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-700 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-900">{settings.bank_name}</p>
                  <p className="font-mono text-sm font-bold text-blue-800 mt-0.5">
                    {settings.bank_account_number} ({settings.bank_account_holder})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(settings.bank_account_number || '');
                    notify('info', 'Nomor Rekening Disalin', settings.bank_account_number);
                  }}
                  className="inline-flex items-center gap-1 text-blue-700 font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bank Pengirim</label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Pengirim</label>
                  <input
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. Rekening (Opsional)</label>
                  <input
                    type="text"
                    value={senderAccount}
                    onChange={(e) => setSenderAccount(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Transfer</label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  File Bukti Transfer (JPG/PNG/WEBP, maks 3 MB)
                </label>
                <input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-blue-700"
                />
                {proofFile && (
                  <img
                    src={proofFile.previewUrl}
                    alt="Pratinjau"
                    className="mt-3 max-h-40 rounded-lg border border-slate-200 object-contain"
                  />
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingPay || !proofFile}
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {submittingPay ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Batalkan Reservasi */}
      {cancellingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Batalkan Reservasi {cancellingItem.bookingCode}
              </h3>
              <button
                type="button"
                onClick={() => setCancellingItem(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCancelSubmit} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Untuk reservasi yang sudah terkonfirmasi, pembatalan hanya dapat dilakukan minimal{' '}
                <strong>{settings.cancel_min_hours_before || 6} jam</strong> sebelum jadwal bermain.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Alasan Pembatalan
                </label>
                <textarea
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Tuliskan alasan pembatalan..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCancellingItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {submittingCancel ? 'Memproses...' : 'Ya, Batalkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lihat Bukti Transfer */}
      {viewingProofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 no-print">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">Bukti Pembayaran</h3>
              <button
                type="button"
                onClick={closeProofModal}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex justify-center">
              <img
                src={viewingProofUrl}
                alt="Bukti pembayaran"
                className="max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Printable Booking Ticket Modal */}
      {ticketItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden print-container">
            <div className="px-6 py-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <p className="text-xs text-blue-300 font-semibold">E-Tiket Resmi PandawaGor</p>
                <h3 className="font-mono text-lg font-bold mt-0.5">{ticketItem.bookingCode}</h3>
              </div>
              <button
                type="button"
                onClick={() => setTicketItem(null)}
                className="p-1 text-slate-300 hover:text-white no-print"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-bold text-emerald-700">TERKONFIRMASI</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Lapangan</span>
                <span className="font-semibold text-slate-900 text-right">
                  {ticketItem.court.name} · Unit {ticketItem.subCourt || 'A'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal</span>
                <span className="font-medium text-slate-900">
                  {formatDateId(ticketItem.reservationDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Jam Bermain</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {formatHourRange(ticketItem.startHour, ticketItem.endHour)} WIB
                </span>
              </div>
              <div className="flex justify-between pt-3 border-t border-slate-200">
                <span className="text-slate-500">Total Dibayar</span>
                <span className="font-display font-extrabold text-blue-700 tabular-nums">
                  {formatRupiah(ticketItem.totalPrice)}
                </span>
              </div>
              <p className="text-xs text-slate-500 pt-2">
                Dikonfirmasi pada: {formatDateTimeId(ticketItem.confirmedAt)}. Tunjukkan kode booking ini kepada petugas lapangan saat kedatangan.
              </p>
              <div className="pt-2 flex justify-end gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Tiket</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
