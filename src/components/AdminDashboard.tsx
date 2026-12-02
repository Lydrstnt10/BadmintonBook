import { useEffect, useState, FormEvent } from 'react';
import {
  Ban,
  BarChart3,
  CalendarOff,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { apiFetch, fetchProtectedProofBlobUrl } from '../lib/api';
import {
  formatDateTimeId,
  formatHour,
  formatHourRange,
  formatRupiah,
  formatShortDateId,
  getStatusMeta,
} from '../lib/format';
import type {
  AdminStatsResponse,
  Court,
  CourtClosure,
  CustomerAdminRow,
  OperatingHour,
  ReportResponse,
  ReservationItem,
  UserProfile,
  VenueSettings,
} from '../types/index';
import { StatusBadge } from './StatusBadge';

type AdminTab =
  | 'overview'
  | 'payments'
  | 'reservations'
  | 'courts'
  | 'schedule'
  | 'customers'
  | 'reports'
  | 'settings';

interface AdminDashboardProps {
  profile: UserProfile;
  todayJakarta: string;
  onExitToCustomer: () => void;
  onLogout: () => void;
  onVenueDataUpdated: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function AdminDashboard({
  profile,
  todayJakarta,
  onExitToCustomer,
  onLogout,
  onVenueDataUpdated,
  notify,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Overview
  const [statsData, setStatsData] = useState<AdminStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // Reservations & Payments
  const [reservations, setReservations] = useState<ReservationItem[]>([]);
  const [loadingRes, setLoadingRes] = useState(false);
  const [resStatusFilter, setResStatusFilter] = useState('all');
  const [resSearch, setResSearch] = useState('');
  const [resStartDate, setResStartDate] = useState('');
  const [resEndDate, setResEndDate] = useState('');

  // Proof & Verification Modal
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [verifyingTarget, setVerifyingTarget] = useState<{
    paymentId: number;
    bookingCode: string;
    amount: number;
    senderName: string;
    bankName: string;
  } | null>(null);
  const [verifyNote, setVerifyNote] = useState('');
  const [processingVerify, setProcessingVerify] = useState(false);

  // Admin Cancel Modal
  const [cancelTarget, setCancelTarget] = useState<ReservationItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Courts CRUD
  const [courtsList, setCourtsList] = useState<Court[]>([]);
  const [editingCourt, setEditingCourt] = useState<Partial<Court> | null>(null);
  const [isNewCourt, setIsNewCourt] = useState(false);
  const [savingCourt, setSavingCourt] = useState(false);

  // Operating Hours & Closures
  const [opHours, setOpHours] = useState<OperatingHour[]>([]);
  const [closures, setClosures] = useState<CourtClosure[]>([]);
  const [savingOpHours, setSavingOpHours] = useState(false);
  const [newClosure, setNewClosure] = useState({
    courtId: '',
    closureDate: todayJakarta,
    fullDay: true,
    startHour: '08',
    endHour: '12',
    reason: '',
  });

  // Customers
  const [customers, setCustomers] = useState<CustomerAdminRow[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');

  // Reports
  const [reportFilter, setReportFilter] = useState({
    startDate: `${todayJakarta.slice(0, 7)}-01`,
    endDate: todayJakarta,
    status: 'all',
    courtId: '',
  });
  const [reportData, setReportData] = useState<ReportResponse | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // Settings
  const [settingsForm, setSettingsForm] = useState<VenueSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const data = await apiFetch<AdminStatsResponse>('/api/admin/stats');
      setStatsData(data);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Statistik', err?.message);
    } finally {
      setLoadingStats(false);
    }
  };

  const loadReservations = async (overrideStatus?: string) => {
    setLoadingRes(true);
    try {
      const params = new URLSearchParams();
      const st = overrideStatus ?? resStatusFilter;
      if (st !== 'all') params.set('status', st);
      if (resStartDate) params.set('startDate', resStartDate);
      if (resEndDate) params.set('endDate', resEndDate);
      if (resSearch.trim()) params.set('search', resSearch.trim());
      const data = await apiFetch<{ reservations: ReservationItem[] }>(
        `/api/admin/reservations?${params.toString()}`
      );
      setReservations(data.reservations);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Reservasi', err?.message);
    } finally {
      setLoadingRes(false);
    }
  };

  const loadCourts = async () => {
    try {
      const data = await apiFetch<{ courts: Court[] }>('/api/admin/courts');
      setCourtsList(data.courts);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Lapangan', err?.message);
    }
  };

  const loadSchedule = async () => {
    try {
      const [oh, cl, ct] = await Promise.all([
        apiFetch<{ operatingHours: OperatingHour[] }>('/api/admin/operating-hours'),
        apiFetch<{ closures: CourtClosure[] }>('/api/admin/closures'),
        apiFetch<{ courts: Court[] }>('/api/admin/courts'),
      ]);
      setOpHours(oh.operatingHours);
      setClosures(cl.closures);
      setCourtsList(ct.courts);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Jadwal Operasional', err?.message);
    }
  };

  const loadCustomers = async () => {
    try {
      const data = await apiFetch<{ customers: CustomerAdminRow[] }>('/api/admin/customers');
      setCustomers(data.customers);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Pelanggan', err?.message);
    }
  };

  const loadReports = async () => {
    setLoadingReport(true);
    try {
      const params = new URLSearchParams();
      if (reportFilter.startDate) params.set('startDate', reportFilter.startDate);
      if (reportFilter.endDate) params.set('endDate', reportFilter.endDate);
      if (reportFilter.status !== 'all') params.set('status', reportFilter.status);
      if (reportFilter.courtId) params.set('courtId', reportFilter.courtId);
      const data = await apiFetch<ReportResponse>(`/api/admin/reports?${params.toString()}`);
      setReportData(data);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Laporan', err?.message);
    } finally {
      setLoadingReport(false);
    }
  };

  const loadSettings = async () => {
    try {
      const data = await apiFetch<{ settings: VenueSettings }>('/api/admin/settings');
      setSettingsForm(data.settings);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Pengaturan', err?.message);
    }
  };

  useEffect(() => {
    if (activeTab === 'overview') loadStats();
    else if (activeTab === 'payments') loadReservations('waiting_verification');
    else if (activeTab === 'reservations') loadReservations();
    else if (activeTab === 'courts') loadCourts();
    else if (activeTab === 'schedule') loadSchedule();
    else if (activeTab === 'customers') loadCustomers();
    else if (activeTab === 'reports') {
      loadCourts();
      loadReports();
    } else if (activeTab === 'settings') loadSettings();
  }, [activeTab]);

  const openProofViewer = async (paymentId: number) => {
    try {
      const url = await fetchProtectedProofBlobUrl(paymentId);
      setProofUrl(url);
    } catch (err: any) {
      notify('error', 'Gagal Memuat Bukti Transfer', err?.message);
    }
  };

  const closeProofViewer = () => {
    if (proofUrl) URL.revokeObjectURL(proofUrl);
    setProofUrl(null);
  };

  const handleVerifyAction = async (action: 'approve' | 'reject') => {
    if (!verifyingTarget) return;
    setProcessingVerify(true);
    try {
      await apiFetch(`/api/admin/payments/${verifyingTarget.paymentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ action, adminNote: verifyNote }),
      });
      notify(
        'success',
        action === 'approve' ? 'Pembayaran Dikonfirmasi' : 'Pembayaran Ditolak',
        `Reservasi ${verifyingTarget.bookingCode} telah diperbarui.`
      );
      setVerifyingTarget(null);
      setVerifyNote('');
      if (activeTab === 'overview') loadStats();
      else loadReservations(activeTab === 'payments' ? 'waiting_verification' : undefined);
    } catch (err: any) {
      notify('error', 'Verifikasi Gagal', err?.message);
    } finally {
      setProcessingVerify(false);
    }
  };

  const handleAdminCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await apiFetch(`/api/admin/reservations/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      notify('success', 'Reservasi Dibatalkan', `Kode ${cancelTarget.bookingCode} dibatalkan.`);
      setCancelTarget(null);
      setCancelReason('');
      loadReservations();
    } catch (err: any) {
      notify('error', 'Pembatalan Gagal', err?.message);
    }
  };

  const handleSaveCourt = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCourt) return;
    setSavingCourt(true);
    try {
      if (isNewCourt) {
        await apiFetch('/api/admin/courts', {
          method: 'POST',
          body: JSON.stringify(editingCourt),
        });
        notify('success', 'Lapangan Ditambahkan');
      } else {
        await apiFetch(`/api/admin/courts/${editingCourt.id}`, {
          method: 'PATCH',
          body: JSON.stringify(editingCourt),
        });
        notify('success', 'Data Lapangan Diperbarui');
      }
      setEditingCourt(null);
      loadCourts();
      onVenueDataUpdated();
    } catch (err: any) {
      notify('error', 'Gagal Menyimpan Lapangan', err?.message);
    } finally {
      setSavingCourt(false);
    }
  };

  const handleDeleteCourt = async (court: Court) => {
    try {
      await apiFetch(`/api/admin/courts/${court.id}`, { method: 'DELETE' });
      notify('success', 'Lapangan Dihapus', court.name);
      loadCourts();
      onVenueDataUpdated();
    } catch (err: any) {
      notify('error', 'Tidak Dapat Menghapus', err?.message);
    }
  };

  const handleSaveOperatingHours = async () => {
    setSavingOpHours(true);
    try {
      await apiFetch('/api/admin/operating-hours', {
        method: 'PUT',
        body: JSON.stringify({ items: opHours }),
      });
      notify('success', 'Jam Operasional Disimpan');
      onVenueDataUpdated();
    } catch (err: any) {
      notify('error', 'Gagal Menyimpan Jam Operasional', err?.message);
    } finally {
      setSavingOpHours(false);
    }
  };

  const handleAddClosure = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/closures', {
        method: 'POST',
        body: JSON.stringify({
          courtId: newClosure.courtId ? Number(newClosure.courtId) : null,
          closureDate: newClosure.closureDate,
          fullDay: newClosure.fullDay,
          startHour: newClosure.fullDay ? null : Number(newClosure.startHour),
          endHour: newClosure.fullDay ? null : Number(newClosure.endHour),
          reason: newClosure.reason,
        }),
      });
      notify('success', 'Jadwal Tutup Ditambahkan');
      setNewClosure({ ...newClosure, reason: '' });
      loadSchedule();
    } catch (err: any) {
      notify('error', 'Gagal Menambah Jadwal Tutup', err?.message);
    }
  };

  const handleDeleteClosure = async (id: number) => {
    try {
      await apiFetch(`/api/admin/closures/${id}`, { method: 'DELETE' });
      notify('success', 'Jadwal Tutup Dihapus');
      loadSchedule();
    } catch (err: any) {
      notify('error', 'Gagal Menghapus Jadwal Tutup', err?.message);
    }
  };

  const handleToggleCustomerActive = async (cust: CustomerAdminRow) => {
    try {
      await apiFetch(`/api/admin/customers/${cust.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cust.isActive }),
      });
      notify(
        'success',
        cust.isActive ? 'Akun Dinonaktifkan' : 'Akun Diaktifkan',
        cust.fullName
      );
      loadCustomers();
    } catch (err: any) {
      notify('error', 'Gagal Mengubah Status Akun', err?.message);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    setSavingSettings(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: settingsForm }),
      });
      notify('success', 'Pengaturan Sistem Disimpan');
      onVenueDataUpdated();
    } catch (err: any) {
      notify('error', 'Gagal Menyimpan Pengaturan', err?.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const exportReportCsv = () => {
    if (!reportData) return;
    const header = [
      'Kode Booking',
      'Tanggal',
      'Jam',
      'Lapangan',
      'Pelanggan',
      'Email',
      'Durasi (Jam)',
      'Total Harga',
      'Status',
      'Bank Pembayaran',
    ];
    const rows = reportData.records.map((r) => [
      r.bookingCode,
      r.reservationDate,
      formatHourRange(r.startHour, r.endHour),
      `${r.courtName} (Unit ${r.subCourt || 'A'})`,
      r.customerName,
      r.customerEmail,
      String(r.durationHours),
      String(r.totalPrice),
      getStatusMeta(r.status).label,
      r.paymentBank,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-pandawagor-${reportFilter.startDate}-sd-${reportFilter.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: any; badge?: number }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'payments',
      label: 'Verifikasi Bayar',
      icon: ShieldCheck,
      badge: statsData?.stats.waitingVerification,
    },
    { id: 'reservations', label: 'Semua Reservasi', icon: Clock },
    { id: 'courts', label: 'Lapangan & Tarif', icon: Edit3 },
    { id: 'schedule', label: 'Jam & Jadwal Tutup', icon: CalendarOff },
    { id: 'customers', label: 'Pelanggan', icon: Users },
    { id: 'reports', label: 'Laporan & Cetak', icon: BarChart3 },
    { id: 'settings', label: 'Pengaturan Arena', icon: Settings },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop & Mobile Sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-900 text-slate-200 flex flex-col justify-between shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800">
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              PandawaGor Admin
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-blue-700 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="px-3 py-2">
            <p className="text-xs font-semibold text-white truncate">{profile.fullName}</p>
            <p className="text-[11px] text-slate-400 truncate">{profile.email}</p>
          </div>
          <button
            type="button"
            onClick={onExitToCustomer}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Halaman Pelanggan</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-950/60 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Buka menu admin"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-slate-400 hidden sm:inline">Admin PandawaGor</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-bold text-slate-900">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitToCustomer}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Lihat Website
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-8 flex-1 space-y-8 max-w-7xl w-full mx-auto">
          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Ringkasan Operasional Arena
                </h1>
                <button
                  type="button"
                  onClick={loadStats}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
                  <span>Segarkan</span>
                </button>
              </div>

              {statsData && (
                <>
                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-1">
                      <p className="text-xs font-medium text-slate-500">Pendapatan Terkonfirmasi</p>
                      <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                        {formatRupiah(statsData.stats.totalRevenue)}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Bulan ini: {formatRupiah(statsData.stats.monthRevenue)}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-1">
                      <p className="text-xs font-medium text-slate-500">Menunggu Verifikasi Bayar</p>
                      <p className="font-display text-2xl font-extrabold text-blue-700 tabular-nums">
                        {statsData.stats.waitingVerification}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Belum unggah bukti: {statsData.stats.pendingPaymentCount}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-1">
                      <p className="text-xs font-medium text-slate-500">Total Reservasi</p>
                      <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                        {statsData.stats.totalReservations}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Terkonfirmasi: {statsData.stats.confirmedCount}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-1">
                      <p className="text-xs font-medium text-slate-500">Okupansi Hari Ini</p>
                      <p className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                        {statsData.stats.occupancyPct}%
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {statsData.stats.todayBookedHours} jam terisi · {statsData.stats.totalCustomers} pelanggan
                      </p>
                    </div>
                  </div>

                  {/* Antrean Verifikasi + Pendapatan per Lapangan */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Antrean Verifikasi Pembayaran
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('payments')}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Lihat Semua
                        </button>
                      </div>
                      {statsData.pendingVerifications.length === 0 ? (
                        <div className="p-8 text-center text-sm text-slate-500">
                          Tidak ada pembayaran yang menunggu verifikasi saat ini.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {statsData.pendingVerifications.map((item) => (
                            <div
                              key={item.payment.id}
                              className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                            >
                              <div className="space-y-0.5">
                                <p className="text-sm font-bold text-slate-900">
                                  <span className="font-mono">{item.bookingCode}</span> · {item.customerName}
                                </p>
                                <p className="text-xs text-slate-600">
                                  {item.courtName} · Unit {item.subCourt || 'A'} ·{' '}
                                  {formatShortDateId(item.reservationDate)} (
                                  {formatHourRange(item.startHour, item.endHour)})
                                </p>
                                <p className="text-xs text-slate-500">
                                  Transfer {item.payment.bankName} a.n. {item.payment.senderName} ·{' '}
                                  <strong className="text-slate-900 tabular-nums">
                                    {formatRupiah(item.payment.amount)}
                                  </strong>
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openProofViewer(item.payment.id)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
                                >
                                  Bukti
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVerifyingTarget({
                                      paymentId: item.payment.id,
                                      bookingCode: item.bookingCode,
                                      amount: item.payment.amount,
                                      senderName: item.payment.senderName,
                                      bankName: item.payment.bankName,
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                                >
                                  Verifikasi
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200">
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Pendapatan per Lapangan
                        </h2>
                      </div>
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-3 font-semibold">Lapangan</th>
                            <th className="text-right px-4 py-3 font-semibold">Booking</th>
                            <th className="text-right px-4 py-3 font-semibold">Pendapatan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {statsData.revenueByCourt.map((c) => (
                            <tr key={c.courtId} className="hover:bg-slate-50">
                              <td className="px-4 py-3 font-medium text-slate-900">
                                <span className="font-mono text-xs text-blue-700 mr-1.5">{c.courtCode}</span>
                                {c.courtName}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                                {c.bookingsCount}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                {formatRupiah(c.revenue)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 2 & 3. PAYMENTS VERIFICATION & ALL RESERVATIONS */}
          {(activeTab === 'payments' || activeTab === 'reservations') && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  {activeTab === 'payments'
                    ? 'Verifikasi Pembayaran Pelanggan'
                    : 'Pengelolaan Seluruh Reservasi'}
                </h1>
                <button
                  type="button"
                  onClick={() =>
                    loadReservations(activeTab === 'payments' ? 'waiting_verification' : undefined)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRes ? 'animate-spin' : ''}`} />
                  <span>Segarkan</span>
                </button>
              </div>

              {activeTab === 'reservations' && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Cari Kode / Nama / Email
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={resSearch}
                        onChange={(e) => setResSearch(e.target.value)}
                        placeholder="PG-2026..."
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                    <select
                      value={resStatusFilter}
                      onChange={(e) => setResStatusFilter(e.target.value)}
                      className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white outline-none"
                    >
                      <option value="all">Semua Status</option>
                      <option value="pending_payment">Menunggu Pembayaran</option>
                      <option value="waiting_verification">Menunggu Verifikasi</option>
                      <option value="confirmed">Dikonfirmasi</option>
                      <option value="rejected">Ditolak</option>
                      <option value="cancelled">Dibatalkan</option>
                      <option value="expired">Kedaluwarsa</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Dari Tanggal</label>
                    <input
                      type="date"
                      value={resStartDate}
                      onChange={(e) => setResStartDate(e.target.value)}
                      className="px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Sampai</label>
                    <input
                      type="date"
                      value={resEndDate}
                      onChange={(e) => setResEndDate(e.target.value)}
                      className="px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => loadReservations()}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-blue-700"
                  >
                    Terapkan Filter
                  </button>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm min-w-[820px]">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Kode</th>
                      <th className="text-left px-4 py-3 font-semibold">Pelanggan</th>
                      <th className="text-left px-4 py-3 font-semibold">Lapangan &amp; Jadwal</th>
                      <th className="text-right px-4 py-3 font-semibold">Total</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                      <th className="text-right px-4 py-3 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reservations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          Tidak ada data reservasi untuk ditampilkan.
                        </td>
                      </tr>
                    ) : (
                      reservations.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-900">
                            {r.bookingCode}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900">{r.customer?.fullName}</p>
                            <p className="text-xs text-slate-500">{r.customer?.email}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-slate-900">
                              {r.court.name} · Unit {r.subCourt || 'A'}
                            </p>
                            <p className="text-xs text-slate-600 font-mono tabular-nums">
                              {formatShortDateId(r.reservationDate)} ·{' '}
                              {formatHourRange(r.startHour, r.endHour)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatRupiah(r.totalPrice)}
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              {r.payment && (
                                <button
                                  type="button"
                                  onClick={() => openProofViewer(r.payment!.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Bukti</span>
                                </button>
                              )}
                              {r.payment && r.status === 'waiting_verification' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVerifyingTarget({
                                      paymentId: r.payment!.id,
                                      bookingCode: r.bookingCode,
                                      amount: r.payment!.amount,
                                      senderName: r.payment!.senderName,
                                      bankName: r.payment!.bankName,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                                >
                                  Verifikasi
                                </button>
                              )}
                              {['pending_payment', 'waiting_verification', 'confirmed'].includes(
                                r.status
                              ) && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(r)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold hover:bg-rose-100"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Batalkan</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. COURTS & PRICING CRUD */}
          {activeTab === 'courts' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Data Lapangan &amp; Pengaturan Tarif Sewa
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Kelola daftar lapangan, jenis lantai, status aktif, dan harga sewa per jam.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewCourt(true);
                    setEditingCourt({
                      code: `CRT-0${courtsList.length + 1}`,
                      name: '',
                      floorType: 'Matras PVC Premium',
                      hourlyRate: 65000,
                      description: '',
                      imageUrl: '/src/assets/images/court_arena_two_1795694809821.jpg',
                      isActive: true,
                      sortOrder: courtsList.length + 1,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Lapangan</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {courtsList.map((court) => (
                  <div
                    key={court.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-blue-700">{court.code}</span>
                        <span
                          className={`font-semibold ${
                            court.isActive ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {court.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {court.name}
                      </h3>
                      <p className="text-xs text-slate-500">{court.floorType}</p>
                      <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums pt-1">
                        {formatRupiah(court.hourlyRate)}{' '}
                        <span className="text-xs font-normal text-slate-500">/ jam</span>
                      </p>
                      <p className="text-xs text-slate-600 line-clamp-3">{court.description}</p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsNewCourt(false);
                          setEditingCourt({ ...court });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Ubah Data / Tarif</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCourt(court)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        title="Hapus lapangan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. OPERATING HOURS & CLOSURES */}
          {activeTab === 'schedule' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Jam Operasional Mingguan
                  </h2>
                  <button
                    type="button"
                    disabled={savingOpHours}
                    onClick={handleSaveOperatingHours}
                    className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingOpHours ? 'Menyimpan...' : 'Simpan Jam Operasional'}
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {opHours.map((op, idx) => (
                    <div key={op.dayOfWeek} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <span className="w-20 text-sm font-semibold text-slate-900">{op.dayName}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={23}
                          disabled={op.isClosed}
                          value={op.openHour}
                          onChange={(e) => {
                            const next = [...opHours];
                            next[idx] = { ...op, openHour: Number(e.target.value) };
                            setOpHours(next);
                          }}
                          className="w-16 px-2 py-1.5 text-sm font-mono tabular-nums rounded border border-slate-300 disabled:bg-slate-100"
                        />
                        <span className="text-xs text-slate-500">s.d.</span>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          disabled={op.isClosed}
                          value={op.closeHour}
                          onChange={(e) => {
                            const next = [...opHours];
                            next[idx] = { ...op, closeHour: Number(e.target.value) };
                            setOpHours(next);
                          }}
                          className="w-16 px-2 py-1.5 text-sm font-mono tabular-nums rounded border border-slate-300 disabled:bg-slate-100"
                        />
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={op.isClosed}
                          onChange={(e) => {
                            const next = [...opHours];
                            next[idx] = { ...op, isClosed: e.target.checked };
                            setOpHours(next);
                          }}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <span>Tutup</span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-6">
                <form
                  onSubmit={handleAddClosure}
                  className="bg-white rounded-xl border border-slate-200 p-6 space-y-4"
                >
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Tambah Jadwal Tutup / Perawatan
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Target Lapangan
                      </label>
                      <select
                        value={newClosure.courtId}
                        onChange={(e) => setNewClosure({ ...newClosure, courtId: e.target.value })}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">Seluruh Arena PandawaGor</option>
                        {courtsList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tanggal Tutup
                      </label>
                      <input
                        type="date"
                        required
                        value={newClosure.closureDate}
                        onChange={(e) =>
                          setNewClosure({ ...newClosure, closureDate: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newClosure.fullDay}
                      onChange={(e) => setNewClosure({ ...newClosure, fullDay: e.target.checked })}
                    />
                    <span>Tutup Seharian Penuh</span>
                  </label>

                  {!newClosure.fullDay && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jam Mulai Tutup
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={newClosure.startHour}
                          onChange={(e) =>
                            setNewClosure({ ...newClosure, startHour: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jam Selesai Tutup
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={newClosure.endHour}
                          onChange={(e) =>
                            setNewClosure({ ...newClosure, endHour: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Alasan Penutupan
                    </label>
                    <input
                      type="text"
                      required
                      value={newClosure.reason}
                      onChange={(e) => setNewClosure({ ...newClosure, reason: e.target.value })}
                      placeholder="Contoh: Pembersihan karpet / Turnamen internal"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                    />
                  </div>

                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    Simpan Jadwal Tutup
                  </button>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 font-display text-sm font-bold text-slate-900">
                    Daftar Jadwal Tutup Aktif
                  </div>
                  {closures.length === 0 ? (
                    <p className="p-6 text-center text-xs text-slate-500">
                      Belum ada jadwal tutup khusus.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {closures.map((c) => (
                        <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="text-xs space-y-0.5">
                            <p className="font-bold text-slate-900">
                              {formatShortDateId(c.closureDate)} · {c.courtName}
                            </p>
                            <p className="text-slate-600">
                              {c.startHour === null
                                ? 'Seharian'
                                : formatHourRange(c.startHour, c.endHour!)}{' '}
                              — {c.reason}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteClosure(c.id)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 6. CUSTOMERS MANAGEMENT */}
          {activeTab === 'customers' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Pengelolaan Pelanggan
                </h1>
                <div className="relative w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Cari nama atau email..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 bg-white outline-none"
                  />
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm min-w-[760px]">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Nama &amp; Email</th>
                      <th className="text-left px-4 py-3 font-semibold">No. Telepon</th>
                      <th className="text-left px-4 py-3 font-semibold">Role</th>
                      <th className="text-right px-4 py-3 font-semibold">Reservasi</th>
                      <th className="text-right px-4 py-3 font-semibold">Total Belanja</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                      <th className="text-right px-4 py-3 font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customers
                      .filter((c) => {
                        if (!customerSearch.trim()) return true;
                        const q = customerSearch.toLowerCase();
                        return (
                          c.fullName.toLowerCase().includes(q) ||
                          c.email.toLowerCase().includes(q)
                        );
                      })
                      .map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{c.fullName}</p>
                            <p className="text-xs text-slate-500">{c.email}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700">
                            {c.phone || '-'}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold uppercase text-slate-700">
                            {c.role}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {c.totalBookings}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatRupiah(c.confirmedSpend)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            <span className={c.isActive ? 'text-emerald-700' : 'text-rose-700'}>
                              {c.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {c.id !== profile.id && (
                              <button
                                type="button"
                                onClick={() => handleToggleCustomerActive(c)}
                                className="px-3 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                {c.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. REPORTS & PRINT */}
          {activeTab === 'reports' && (
            <div className="space-y-6 print-container">
              {/* Header khusus cetak */}
              <div className="hidden print-only border-b-2 border-slate-900 pb-4 mb-6">
                <h1 className="font-display text-2xl font-extrabold text-slate-900">
                  LAPORAN RESERVASI &amp; PENDAPATAN PANDAWAGOR
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Periode: {formatShortDateId(reportFilter.startDate)} s.d.{' '}
                  {formatShortDateId(reportFilter.endDate)} · Dicetak pada{' '}
                  {formatDateTimeId(new Date().toISOString())}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 no-print">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Laporan Reservasi &amp; Pendapatan
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Filter transaksi berdasarkan rentang tanggal, lapangan, dan status.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={exportReportCsv}
                    disabled={!reportData}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>Ekspor CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak Laporan</span>
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3 no-print">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    value={reportFilter.startDate}
                    onChange={(e) =>
                      setReportFilter({ ...reportFilter, startDate: e.target.value })
                    }
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tanggal Akhir
                  </label>
                  <input
                    type="date"
                    value={reportFilter.endDate}
                    onChange={(e) =>
                      setReportFilter({ ...reportFilter, endDate: e.target.value })
                    }
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                  <select
                    value={reportFilter.status}
                    onChange={(e) => setReportFilter({ ...reportFilter, status: e.target.value })}
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="all">Semua Status</option>
                    <option value="confirmed">Dikonfirmasi</option>
                    <option value="waiting_verification">Menunggu Verifikasi</option>
                    <option value="pending_payment">Menunggu Pembayaran</option>
                    <option value="cancelled">Dibatalkan</option>
                    <option value="expired">Kedaluwarsa</option>
                    <option value="rejected">Ditolak</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Lapangan</label>
                  <select
                    value={reportFilter.courtId}
                    onChange={(e) => setReportFilter({ ...reportFilter, courtId: e.target.value })}
                    className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">Semua Lapangan</option>
                    {courtsList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={loadReports}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
                >
                  {loadingReport ? 'Memuat...' : 'Tampilkan Laporan'}
                </button>
              </div>

              {reportData && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <p className="text-xs text-slate-500">Total Transaksi</p>
                      <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                        {reportData.summary.totalRecords}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <p className="text-xs text-slate-500">Reservasi Terkonfirmasi</p>
                      <p className="font-display text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                        {reportData.summary.confirmedBookings}
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <p className="text-xs text-slate-500">Total Jam Terjual</p>
                      <p className="font-display text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                        {reportData.summary.totalHours} Jam
                      </p>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <p className="text-xs text-slate-500">Total Pendapatan</p>
                      <p className="font-display text-xl font-extrabold text-blue-700 tabular-nums mt-1">
                        {formatRupiah(reportData.summary.totalRevenue)}
                      </p>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-sm min-w-[780px]">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-4 py-3 font-semibold">Kode</th>
                          <th className="text-left px-4 py-3 font-semibold">Tanggal &amp; Jam</th>
                          <th className="text-left px-4 py-3 font-semibold">Lapangan</th>
                          <th className="text-left px-4 py-3 font-semibold">Pelanggan</th>
                          <th className="text-left px-4 py-3 font-semibold">Status</th>
                          <th className="text-right px-4 py-3 font-semibold">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reportData.records.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                              Tidak ada transaksi pada periode filter yang dipilih.
                            </td>
                          </tr>
                        ) : (
                          reportData.records.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                                {r.bookingCode}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700 font-mono tabular-nums">
                                {formatShortDateId(r.reservationDate)} ·{' '}
                                {formatHourRange(r.startHour, r.endHour)}
                              </td>
                              <td className="px-4 py-3 text-slate-900">
                                {r.courtName} · Unit {r.subCourt || 'A'}
                              </td>
                              <td className="px-4 py-3 text-slate-700">{r.customerName}</td>
                              <td className="px-4 py-3">
                                <StatusBadge status={r.status} />
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                {formatRupiah(r.totalPrice)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 8. VENUE & PAYMENT SETTINGS */}
          {activeTab === 'settings' && settingsForm && (
            <form
              onSubmit={handleSaveSettings}
              className="max-w-3xl bg-white rounded-xl border border-slate-200 p-6 sm:p-8 space-y-6"
            >
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Pengaturan Arena &amp; Rekening Pembayaran
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Perubahan pada pengaturan ini langsung berlaku di seluruh halaman pelanggan.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama GOR</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.venue_name || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, venue_name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.venue_address || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, venue_address: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.venue_phone || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, venue_phone: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Tujuan Transfer
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.bank_name || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Rekening
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.bank_account_number || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_account_number: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Atas Nama Rekening
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.bank_account_holder || ''}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_account_holder: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Batas Waktu Bayar (Menit)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    required
                    value={settingsForm.payment_deadline_minutes || '30'}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        payment_deadline_minutes: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Min. Jam Pembatalan Mandiri
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    required
                    value={settingsForm.cancel_min_hours_before || '6'}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        cancel_min_hours_before: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>

      {/* Modal Verifikasi Pembayaran */}
      {verifyingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                Verifikasi Pembayaran · {verifyingTarget.bookingCode}
              </h3>
              <button
                type="button"
                onClick={() => setVerifyingTarget(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <p>
                  Pengirim: <strong className="text-slate-900">{verifyingTarget.senderName}</strong> ({verifyingTarget.bankName})
                </p>
                <p>
                  Nominal Tagihan:{' '}
                  <strong className="font-mono text-sm text-blue-700">
                    {formatRupiah(verifyingTarget.amount)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => openProofViewer(verifyingTarget.paymentId)}
                className="w-full py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
              >
                <Eye className="w-4 h-4" />
                <span>Periksa Gambar Bukti Transfer</span>
              </button>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Admin (Opsional / Alasan Penolakan)
                </label>
                <textarea
                  rows={2}
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Misal: Mutasi BCA sesuai / Nominal kurang..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={processingVerify}
                  onClick={() => handleVerifyAction('reject')}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 text-xs font-semibold hover:bg-rose-100"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Tolak</span>
                </button>
                <button
                  type="button"
                  disabled={processingVerify}
                  onClick={() => handleVerifyAction('approve')}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Konfirmasi Sah</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit / Tambah Lapangan */}
      {editingCourt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                {isNewCourt ? 'Tambah Lapangan Baru' : `Ubah ${editingCourt.code}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCourt(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCourt} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kode</label>
                  <input
                    type="text"
                    required
                    disabled={!isNewCourt}
                    value={editingCourt.code || ''}
                    onChange={(e) => setEditingCourt({ ...editingCourt, code: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tarif per Jam (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={10000}
                    step={1000}
                    value={editingCourt.hourlyRate || 0}
                    onChange={(e) =>
                      setEditingCourt({ ...editingCourt, hourlyRate: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lapangan
                </label>
                <input
                  type="text"
                  required
                  value={editingCourt.name || ''}
                  onChange={(e) => setEditingCourt({ ...editingCourt, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jenis Lantai / Karpet
                </label>
                <input
                  type="text"
                  required
                  value={editingCourt.floorType || ''}
                  onChange={(e) => setEditingCourt({ ...editingCourt, floorType: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  value={editingCourt.description || ''}
                  onChange={(e) =>
                    setEditingCourt({ ...editingCourt, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={editingCourt.isActive !== false}
                  onChange={(e) =>
                    setEditingCourt({ ...editingCourt, isActive: e.target.checked })
                  }
                />
                <span>Lapangan Aktif untuk Pemesanan</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCourt(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCourt}
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  {savingCourt ? 'Menyimpan...' : 'Simpan Lapangan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Admin Batalkan Reservasi */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Batalkan Reservasi {cancelTarget.bookingCode}
              </h3>
              <button type="button" onClick={() => setCancelTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleAdminCancel} className="p-6 space-y-4">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Alasan pembatalan oleh admin..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                >
                  Konfirmasi Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lihat Bukti Transfer */}
      {proofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 no-print">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Bukti Transfer Pelanggan
              </h3>
              <button
                type="button"
                onClick={closeProofViewer}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex justify-center">
              <img
                src={proofUrl}
                alt="Bukti pembayaran pelanggan"
                className="max-h-[75vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
