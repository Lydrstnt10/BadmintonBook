import { useEffect, useState } from 'react';
import { ArrowRight, Clock, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { formatHour, formatRupiah } from '../lib/format';
import type { Court, OperatingHour, VenueSettings } from '../types/index';
import { CourtImage } from './CourtImage';

const HERO_SLIDES = [
  {
    src: '/src/assets/images/hero_badminton_arena_1795694810141.jpg',
    alt: 'Arena Indoor PandawaGor dengan tiga lapangan badminton standar turnamen',
    code: 'PANDAWAGOR ARENA',
  },
  {
    src: '/src/assets/images/hero_arena_match_1796228390361.jpg',
    alt: 'Pertandingan ganda di lapangan PVC biru PandawaGor',
    code: 'COURT ACTION',
  },
  {
    src: '/src/assets/images/hero_arena_facility_1796228389447.jpg',
    alt: 'Interior fasilitas dan tribun penonton PandawaGor Badminton Arena',
    code: 'ARENA FACILITY',
  },
];

interface HomeViewProps {
  courts: Court[];
  operatingHours: OperatingHour[];
  settings: VenueSettings;
  onStartBooking: (courtId?: number) => void;
}

export function HomeView({
  courts,
  operatingHours,
  settings,
  onStartBooking,
}: HomeViewProps) {
  const venueName = settings.venue_name || 'PandawaGor Badminton Arena';
  const venueAddress =
    settings.venue_address || 'Jl. Sutaryo, Kalinyamat Kulon, Kec. Margadana, Kota Tegal, Jawa Tengah';
  const venuePhone = settings.venue_phone || '0812-8899-7700';
  const deadlineMins = settings.payment_deadline_minutes || '30';
  const cancelMinHours = settings.cancel_min_hours_before || '6';
  const [activeSlide, setActiveSlide] = useState(0);
  const [focusedCourtId, setFocusedCourtId] = useState<number | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
              <div className="space-y-5">
                <p className="text-xs font-semibold tracking-wider uppercase text-blue-400">
                  PANDAWAGOR BADMINTON ARENA
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1] text-balance">
                  Pesan Lapangan Badminton Standar Turnamen dalam Hitungan Detik
                </h1>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Pantau jadwal tiga lapangan PVC PandawaGor secara real-time, kunci jam bermain tanpa tumpang tindih, dan selesaikan konfirmasi pembayaran dalam satu sistem terpadu.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href="#daftar-lapangan"
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Cek Jadwal &amp; Pesan Lapangan</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#daftar-lapangan"
                  className="inline-flex items-center px-5 py-3.5 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Lihat Tarif Lapangan
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-800">
                {HERO_SLIDES.map((slide, idx) => (
                  <div
                    key={slide.src}
                    aria-hidden={idx !== activeSlide}
                    className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                      idx === activeSlide ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                    }`}
                  >
                    <CourtImage
                      src={slide.src}
                      alt={slide.alt}
                      code={slide.code}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                  {HERO_SLIDES.map((slide, idx) => (
                    <button
                      key={slide.src}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Tampilkan foto ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeSlide
                          ? 'w-6 bg-white'
                          : 'w-2 bg-white/50 hover:bg-white/80'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 3-Column Arena Summary Strip below hero split */}
          <div className="mt-12 pt-8 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <p className="text-xs text-slate-400">Kapasitas Arena</p>
              <p className="mt-1 font-display text-lg font-bold text-white tabular-nums">
                {courts.length} Tipe Lapangan (9 Unit A/B/C)
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Jam Operasional Harian</p>
              <p className="mt-1 font-display text-lg font-bold text-white tabular-nums">
                07:00 – 23:00 WIB
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Lokasi &amp; Kontak</p>
              <p className="mt-1 text-sm font-medium text-slate-200 truncate" title={venueAddress}>
                {venueAddress}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Courts Showcase */}
      <section id="daftar-lapangan" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Fasilitas Lapangan
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              Pilihan Lapangan PandawaGor
            </h2>
          </div>
          <p className="text-sm text-slate-600 max-w-md">
            Seluruh lapangan dilengkapi matras berperedam kejut dan garis standar BWF. Tarif dihitung per jam sesuai pilihan lapangan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          {courts.map((court) => {
            const isFocused = focusedCourtId === court.id;
            const hasOtherFocus = focusedCourtId !== null && !isFocused;
            return (
              <article
                key={court.id}
                onClick={() =>
                  setFocusedCourtId((prev) => (prev === court.id ? null : court.id))
                }
                className={`relative bg-white rounded-2xl border overflow-hidden flex flex-col justify-between cursor-pointer select-none transition-all duration-300 ease-out motion-reduce:transition-none ${
                  isFocused
                    ? '-translate-y-4 scale-[1.04] border-blue-600 ring-2 ring-blue-600/20 shadow-2xl z-10'
                    : hasOtherFocus
                    ? 'border-slate-200 opacity-85 hover:opacity-100 hover:-translate-y-1.5 hover:border-blue-300'
                    : 'border-slate-200 hover:-translate-y-2 hover:shadow-xl hover:border-blue-300 active:scale-[0.98]'
                }`}
              >
                <div>
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                    <CourtImage
                      src={court.imageUrl}
                      alt={court.name}
                      code={court.code}
                      className={`w-full h-full object-cover transition-transform duration-300 ease-out ${
                        isFocused ? 'scale-105' : ''
                      }`}
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                      <span className="font-mono text-blue-700 font-semibold">{court.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{court.floorType}</span>
                      <span aria-hidden="true">·</span>
                      <span>Unit A, B, C</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {court.name}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {court.description}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <span className="block text-xs text-slate-500">Tarif Sewa</span>
                    <span className="font-display text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatRupiah(court.hourlyRate)}
                    </span>
                    <span className="text-xs text-slate-500"> / jam</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartBooking(court.id);
                    }}
                    className="px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    Pilih Jadwal
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* How Booking Works + Operating Hours & Venue Contact */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* 4-Step Editorial Process */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Alur Reservasi Online
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                Empat Langkah Menuju Lapangan
              </h2>
            </div>

            <div className="divide-y divide-slate-100">
              <div className="py-4 first:pt-0">
                <h3 className="font-display text-base font-bold text-slate-900">
                  01. Pilih Lapangan, Tanggal &amp; Jam Bermain
                </h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Periksa slot kosong secara dinamis pada jadwal harian. Sistem otomatis mengunci slot agar tidak terjadi pemesanan ganda.
                </p>
              </div>
              <div className="py-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  02. Transfer Manual ke Rekening Resmi GOR
                </h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Setelah reservasi dibuat, lakukan transfer sesuai nominal tagihan dalam batas waktu {deadlineMins} menit agar slot tetap terkunci.
                </p>
              </div>
              <div className="py-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  03. Unggah Bukti Pembayaran
                </h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Unggah foto atau tangkapan layar struk transfer pada menu Reservasi Saya untuk diperiksa oleh admin.
                </p>
              </div>
              <div className="py-4 last:pb-0">
                <h3 className="font-display text-base font-bold text-slate-900">
                  04. Verifikasi Admin &amp; Tiket Terkonfirmasi
                </h3>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Setelah pembayaran terverifikasi, status berubah menjadi Dikonfirmasi. Pembatalan mandiri berlaku maksimal {cancelMinHours} jam sebelum jadwal bermain.
                </p>
              </div>
            </div>
          </div>

          {/* Operating Hours & Info */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                  Jadwal Operasional
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                  Jam Buka PandawaGor
                </h2>
              </div>

              <div className="divide-y divide-slate-100 border-y border-slate-100">
                {operatingHours.map((op) => (
                  <div
                    key={op.dayOfWeek}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium text-slate-700">{op.dayName}</span>
                    {op.isClosed ? (
                      <span className="text-rose-700 font-medium">Tutup</span>
                    ) : (
                      <span className="font-mono tabular-nums text-slate-900 font-semibold">
                        {formatHour(op.openHour)} – {formatHour(op.closeHour)} WIB
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2 text-sm text-slate-600">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <span>{venueAddress}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="font-mono tabular-nums">{venuePhone}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  Pembayaran via {settings.bank_name} (No. rekening tampil setelah reservasi)
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Batas unggah bukti transfer: {deadlineMins} menit</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
