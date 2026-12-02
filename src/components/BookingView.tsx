import { useEffect, useMemo, useState, FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  addDaysDateStr,
  formatDateId,
  formatHour,
  formatHourRange,
  formatRemainingTime,
  formatRupiah,
} from '../lib/format';
import type {
  AvailabilityResponse,
  Court,
  ReservationItem,
  SubCourtCode,
  UserProfile,
  VenueSettings,
} from '../types/index';
import { CourtImage } from './CourtImage';

interface BookingViewProps {
  courts: Court[];
  settings: VenueSettings;
  todayJakarta: string;
  initialCourtId?: number;
  profile: UserProfile | null;
  onRequireAuth: () => void;
  onBackToCourts: () => void;
  onBookingCompleted: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const SUB_COURTS: SubCourtCode[] = ['A', 'B', 'C'];

export function BookingView({
  courts,
  settings,
  todayJakarta,
  initialCourtId,
  profile,
  onRequireAuth,
  onBackToCourts,
  onBookingCompleted,
  notify,
}: BookingViewProps) {
  const selectedCourt = useMemo(
    () => courts.find((c) => c.id === initialCourtId) || courts[0],
    [courts, initialCourtId]
  );
  const selectedCourtId = selectedCourt?.id || 1;

  const [selectedSubCourt, setSelectedSubCourt] = useState<SubCourtCode>('A');
  const [selectedDate, setSelectedDate] = useState<string>(todayJakarta);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [slotError, setSlotError] = useState<string>('');

  const [startHour, setStartHour] = useState<number | null>(null);
  const [durationHours, setDurationHours] = useState<number>(1);
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // State pasca-reservasi untuk langsung unggah bukti bayar
  const [createdReservation, setCreatedReservation] = useState<ReservationItem | null>(null);
  const [countdownText, setCountdownText] = useState<string>('');

  // Form pembayaran
  const [proofFile, setProofFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [uploadingPayment, setUploadingPayment] = useState(false);

  useEffect(() => {
    setSelectedSubCourt('A');
    setStartHour(null);
    setDurationHours(1);
    setCreatedReservation(null);
  }, [selectedCourtId]);

  const maxDaysAhead = Number.parseInt(settings.max_booking_days_ahead || '30', 10);
  const maxDateStr = addDaysDateStr(todayJakarta, maxDaysAhead);

  const loadAvailability = async () => {
    if (!selectedCourtId || !selectedDate) return;
    setLoadingSlots(true);
    setSlotError('');
    setStartHour(null);
    setDurationHours(1);
    try {
      const data = await apiFetch<AvailabilityResponse>(
        `/api/availability?courtId=${selectedCourtId}&subCourt=${selectedSubCourt}&date=${selectedDate}`
      );
      setAvailability(data);
    } catch (err: any) {
      setSlotError(err?.message || 'Gagal memuat ketersediaan jadwal.');
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => {
    loadAvailability();
  }, [selectedCourtId, selectedSubCourt, selectedDate]);

  useEffect(() => {
    if (!createdReservation) return;
    const updateTimer = () => {
      const rem = formatRemainingTime(createdReservation.paymentDeadline);
      setCountdownText(rem.label);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [createdReservation]);

  // Hitung maksimal durasi berurutan yang tersedia mulai dari startHour
  const maxAvailableDuration = useMemo(() => {
    if (startHour === null || !availability) return 0;
    let count = 0;
    for (let offset = 0; offset < 6; offset++) {
      const slot = availability.slots.find((s) => s.hour === startHour + offset);
      if (!slot || slot.status !== 'available') break;
      count += 1;
    }
    return count;
  }, [startHour, availability]);

  useEffect(() => {
    if (maxAvailableDuration > 0 && durationHours > maxAvailableDuration) {
      setDurationHours(maxAvailableDuration);
    }
  }, [maxAvailableDuration, durationHours]);

  const estimatedTotal = selectedCourt ? selectedCourt.hourlyRate * durationHours : 0;

  const handleCreateReservation = async () => {
    if (!profile) {
      notify('info', 'Masuk Diperlukan', 'Silakan masuk atau daftar akun untuk melanjutkan pemesanan.');
      onRequireAuth();
      return;
    }
    if (startHour === null) {
      notify('error', 'Pilih Jam Mulai', 'Silakan pilih slot jam yang masih tersedia.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ reservation: ReservationItem }>('/api/reservations', {
        method: 'POST',
        body: JSON.stringify({
          courtId: selectedCourtId,
          subCourt: selectedSubCourt,
          reservationDate: selectedDate,
          startHour,
          durationHours,
          notes,
        }),
      });
      setCreatedReservation(res.reservation);
      notify(
        'success',
        'Reservasi Berhasil Dibuat',
        `Kode booking ${res.reservation.bookingCode} (${selectedCourt?.name} · Unit ${selectedSubCourt}). Segera selesaikan transfer sebelum batas waktu.`
      );
      loadAvailability();
    } catch (err: any) {
      notify('error', 'Pemesanan Gagal', err?.message || 'Slot tidak tersedia.');
      loadAvailability();
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      notify('error', 'Format File Ditolak', 'Gunakan gambar JPG, PNG, atau WEBP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      notify('error', 'Ukuran File Terlalu Besar', 'Maksimal ukuran bukti transfer adalah 3 MB.');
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

  const handleSubmitPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!createdReservation || !proofFile) {
      notify('error', 'Bukti Transfer Kosong', 'Silakan pilih file bukti transfer terlebih dahulu.');
      return;
    }

    setUploadingPayment(true);
    try {
      await apiFetch(`/api/reservations/${createdReservation.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          bankName: settings.bank_name || 'Transfer Bank',
          senderName: profile?.fullName || 'Pelanggan',
          senderAccount: '',
          transferDate: todayJakarta,
          proofFileName: proofFile.name,
          proofMimeType: proofFile.mimeType,
          proofBase64: proofFile.base64,
        }),
      });
      notify(
        'success',
        'Bukti Pembayaran Terkirim',
        'Admin PandawaGor akan segera memverifikasi pembayaran Anda.'
      );
      setCreatedReservation(null);
      setProofFile(null);
      onBookingCompleted();
    } catch (err: any) {
      notify('error', 'Unggah Bukti Gagal', err?.message || 'Terjadi kesalahan saat mengunggah.');
    } finally {
      setUploadingPayment(false);
    }
  };

  const copyAccountNumber = () => {
    navigator.clipboard?.writeText(settings.bank_account_number || '');
    notify('info', 'Nomor Rekening Disalin', settings.bank_account_number);
  };

  // Tampilan Pembayaran Langsung Setelah Membuat Reservasi
  if (createdReservation) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-blue-300 font-medium">Pembayaran Transfer Manual</p>
              <h2 className="font-display text-xl font-bold mt-0.5">
                Kode Booking: <span className="font-mono">{createdReservation.bookingCode}</span>
              </h2>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-300">Batas Waktu Pembayaran</p>
              <p className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                {countdownText}
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-5">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-sm">
                <p className="font-semibold text-slate-900">Ringkasan Jadwal</p>
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>Lapangan</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {selectedCourt?.name} · Unit {createdReservation.subCourt || selectedSubCourt}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tanggal</span>
                  <span className="font-medium text-slate-900">
                    {formatDateId(createdReservation.reservationDate)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Waktu</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatHourRange(createdReservation.startHour, createdReservation.endHour)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                  <span className="font-semibold text-slate-900">Total Transfer</span>
                  <span className="font-display text-lg font-extrabold text-blue-700 tabular-nums">
                    {formatRupiah(createdReservation.totalPrice)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2 text-sm">
                <p className="font-semibold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-700" />
                  <span>Rekening Tujuan Resmi</span>
                </p>
                <p className="text-slate-700">{settings.bank_name}</p>
                <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-blue-100">
                  <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    {settings.bank_account_number}
                  </span>
                  <button
                    type="button"
                    onClick={copyAccountNumber}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin</span>
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  Atas Nama: <strong className="text-slate-900">{settings.bank_account_holder}</strong>
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitPayment} className="lg:col-span-7 space-y-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Unggah Bukti Transfer
              </h3>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Foto / Screenshot Bukti Transfer (JPG, PNG, WEBP · Maks 3 MB)
                </label>
                <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl cursor-pointer bg-slate-50 transition-colors">
                  <Upload className="w-6 h-6 text-blue-700 mb-1.5" />
                  <span className="text-xs font-semibold text-slate-800">
                    {proofFile ? proofFile.name : 'Klik untuk memilih gambar bukti transfer'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                  />
                </label>
                {proofFile && (
                  <div className="mt-3 flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 bg-white">
                    <img
                      src={proofFile.previewUrl}
                      alt="Pratinjau bukti transfer"
                      className="w-16 h-16 object-cover rounded-md border border-slate-200"
                    />
                    <div className="text-xs text-slate-600">
                      <p className="font-semibold text-slate-900">{proofFile.name}</p>
                      <p>Siap dikirim untuk verifikasi admin.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={uploadingPayment || !proofFile}
                  className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {uploadingPayment ? 'Mengunggah...' : 'Kirim Bukti Pembayaran'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatedReservation(null);
                    onBookingCompleted();
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  Bayar Nanti di Reservasi Saya
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToCourts}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Pilihan Lapangan</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Pemesanan {selectedCourt?.name}
          </h1>
        </div>
        <p className="text-sm text-slate-600">
          Pilih unit lapangan (A, B, atau C), tanggal, dan jam bermain yang tersedia.
        </p>
      </div>

      {/* Info Lapangan Terpilih (Khusus 1 Lapangan Saja) */}
      {selectedCourt && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-4 aspect-[16/10] md:aspect-auto bg-slate-100 overflow-hidden">
            <CourtImage
              src={selectedCourt.imageUrl}
              alt={selectedCourt.name}
              code={selectedCourt.code}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="md:col-span-8 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
                <span className="font-mono text-blue-700 font-semibold">{selectedCourt.code}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedCourt.floorType}</span>
                <span aria-hidden="true">·</span>
                <span>Tersedia 3 Unit (A, B, C)</span>
              </div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {selectedCourt.name}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">{selectedCourt.description}</p>
            </div>
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs text-slate-500 mr-2">Tarif Sewa:</span>
                <span className="font-display text-xl font-extrabold text-blue-700 tabular-nums">
                  {formatRupiah(selectedCourt.hourlyRate)}
                </span>
                <span className="text-xs text-slate-500"> / jam</span>
              </div>
              <span className="text-xs font-medium text-slate-600">
                Setiap unit (A, B, C) memiliki jadwal terpisah
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Unit (A/B/C) + Date + Slot Grid */}
        <div className="lg:col-span-8 space-y-6">
          {/* Step 1: Pilih Unit Lapangan (A, B, C) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                1. Pilih Unit Lapangan ({selectedCourt?.code})
              </h2>
              <span className="text-xs text-slate-500">
                Unit yang sudah terisi tidak dapat disewa di jam yang sama
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {SUB_COURTS.map((unit) => {
                const active = selectedSubCourt === unit;
                const summary = availability?.unitSummary?.find((u) => u.subCourt === unit);
                const availText = summary
                  ? summary.availableCount > 0
                    ? `${summary.availableCount} slot tersedia`
                    : 'Penuh'
                  : 'Cek ketersediaan';

                return (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setSelectedSubCourt(unit)}
                    className={`p-4 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-blue-700 ring-2 ring-blue-600/20 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-blue-700">
                        {selectedCourt?.code}-{unit}
                      </span>
                      {active && <CheckCircle2 className="w-4 h-4 text-blue-700" />}
                    </div>
                    <p className="font-display text-base font-bold text-slate-900 mt-1">
                      Lapangan {unit}
                    </p>
                    <p
                      className={`text-xs font-medium mt-0.5 tabular-nums ${
                        summary && summary.availableCount === 0
                          ? 'text-rose-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {availText}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Pilih Tanggal */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                2. Pilih Tanggal Bermain
              </h2>
              <span className="text-xs text-slate-500">
                {formatDateId(selectedDate)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  min={todayJakarta}
                  max={maxDateStr}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none font-medium"
                />
              </div>

              {[
                { label: 'Hari Ini', val: todayJakarta },
                { label: 'Besok', val: addDaysDateStr(todayJakarta, 1) },
                { label: 'Lusa', val: addDaysDateStr(todayJakarta, 2) },
              ].map((d) => (
                <button
                  key={d.val}
                  type="button"
                  onClick={() => setSelectedDate(d.val)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    selectedDate === d.val
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Step 3: Jadwal Dinamis */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                3. Ketersediaan Jam · Unit {selectedSubCourt}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-white border border-blue-600 inline-block" />
                  Tersedia
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-blue-700 inline-block" />
                  Dipilih
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300 inline-block" />
                  Proses Bayar
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-slate-200 inline-block" />
                  Terisi / Tutup
                </span>
              </div>
            </div>

            {slotError && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{slotError}</span>
              </div>
            )}

            {loadingSlots ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-slate-100 animate-pulse border border-slate-200"
                  />
                ))}
              </div>
            ) : availability?.isOperatingDayClosed ? (
              <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1">
                <p className="font-semibold text-slate-900">GOR Tutup Pada Hari {availability.dayName}</p>
                <p className="text-xs text-slate-600">Silakan pilih tanggal lain yang tersedia.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {availability?.slots.map((slot) => {
                  const isInSelectedRange =
                    startHour !== null &&
                    slot.hour >= startHour &&
                    slot.hour < startHour + durationHours;
                  const isAvailable = slot.status === 'available';

                  let btnClass =
                    'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed';
                  let statusLabel = 'Terisi';

                  if (slot.status === 'past') {
                    statusLabel = 'Sudah Lewat';
                  } else if (slot.status === 'closed') {
                    btnClass = 'border-rose-200 bg-rose-50/70 text-rose-700 cursor-not-allowed';
                    statusLabel = 'Tutup';
                  } else if (slot.status === 'pending') {
                    btnClass = 'border-amber-200 bg-amber-50 text-amber-800 cursor-not-allowed';
                    statusLabel = 'Menunggu Bayar';
                  } else if (slot.status === 'booked') {
                    btnClass = 'border-slate-300 bg-slate-200 text-slate-600 cursor-not-allowed';
                    statusLabel = 'Dipesan';
                  } else if (isInSelectedRange) {
                    btnClass =
                      'border-blue-700 bg-blue-700 text-white shadow-xs cursor-pointer';
                    statusLabel = slot.hour === startHour ? 'Jam Mulai' : 'Dipilih';
                  } else if (isAvailable) {
                    btnClass =
                      'border-slate-300 bg-white text-slate-900 hover:border-blue-600 hover:bg-blue-50/40 cursor-pointer';
                    statusLabel = 'Tersedia';
                  }

                  return (
                    <button
                      key={slot.hour}
                      type="button"
                      disabled={!isAvailable}
                      title={slot.reason || slot.label}
                      onClick={() => {
                        setStartHour(slot.hour);
                        setDurationHours(1);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${btnClass}`}
                    >
                      <div className="font-mono text-sm font-bold tabular-nums">
                        {formatHour(slot.hour)}
                      </div>
                      <div className="text-[11px] font-medium mt-0.5 truncate">
                        {statusLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Summary & Submit */}
        <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Ringkasan Pemesanan
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {selectedCourt?.name}
            </h2>
          </div>

          <div className="space-y-3 text-sm border-y border-slate-100 py-4">
            <div className="flex justify-between">
              <span className="text-slate-600">Unit Lapangan</span>
              <span className="font-semibold text-slate-900">
                Lapangan {selectedSubCourt} ({selectedCourt?.code}-{selectedSubCourt})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Tanggal</span>
              <span className="font-medium text-slate-900 text-right">
                {formatDateId(selectedDate)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Tarif per Jam</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {selectedCourt ? formatRupiah(selectedCourt.hourlyRate) : '-'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-600">Jam Bermain</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {startHour !== null
                  ? formatHourRange(startHour, startHour + durationHours)
                  : 'Belum dipilih'}
              </span>
            </div>
          </div>

          {/* Durasi Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Durasi Bermain
            </label>
            {startHour === null ? (
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Pilih jam mulai pada jadwal di samping terlebih dahulu.</span>
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((dur) => {
                  const allowed = dur <= maxAvailableDuration;
                  return (
                    <button
                      key={dur}
                      type="button"
                      disabled={!allowed}
                      onClick={() => setDurationHours(dur)}
                      className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        durationHours === dur
                          ? 'bg-slate-900 text-white border-slate-900'
                          : allowed
                          ? 'bg-white text-slate-800 border-slate-300 hover:border-blue-600'
                          : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {dur} Jam
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Catatan Tambahan (Opsional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Pertandingan ganda putra / latihan rutin"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none resize-none"
            />
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div>
              <span className="block text-xs text-slate-500">Total Pembayaran</span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {selectedCourt ? `${formatRupiah(selectedCourt.hourlyRate)} × ${durationHours} jam` : ''}
              </span>
            </div>
            <span className="font-display text-xl font-extrabold text-blue-700 tabular-nums">
              {startHour !== null ? formatRupiah(estimatedTotal) : 'Rp 0'}
            </span>
          </div>

          <button
            type="button"
            disabled={submitting || startHour === null}
            onClick={handleCreateReservation}
            className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting
              ? 'Memvalidasi Jadwal...'
              : profile
              ? 'Konfirmasi & Buat Reservasi'
              : 'Masuk untuk Melakukan Reservasi'}
          </button>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Harga dihitung otomatis oleh server berdasarkan tarif resmi lapangan. Slot Unit {selectedSubCourt} akan dikunci selama {settings.payment_deadline_minutes || '30'} menit untuk penyelesaian transfer.
          </p>
        </aside>
      </div>
    </div>
  );
}
