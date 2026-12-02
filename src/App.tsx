import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './lib/firebase';
import { apiFetch, getInMemoryToken, setInMemoryToken } from './lib/api';
import type { Court, OperatingHour, UserProfile, VenueSettings } from './types/index';
import { Navbar, type AppView } from './components/Navbar';
import { AuthView } from './components/AuthView';
import { HomeView } from './components/HomeView';
import { BookingView } from './components/BookingView';
import { MyReservationsView } from './components/MyReservationsView';
import { ProfileView } from './components/ProfileView';
import { AdminDashboard } from './components/AdminDashboard';
import { ToastContainer, type ToastMessage } from './components/Toast';

interface VenueInfoPayload {
  courts: Court[];
  operatingHours: OperatingHour[];
  settings: VenueSettings;
  todayJakarta: string;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [selectedCourtForBooking, setSelectedCourtForBooking] = useState<number | undefined>();

  const [venueInfo, setVenueInfo] = useState<VenueInfoPayload | null>(null);
  const [loadingVenue, setLoadingVenue] = useState(true);
  const [venueError, setVenueError] = useState('');

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [postAuthView, setPostAuthView] = useState<AppView>('home');

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadVenueInfo = useCallback(async () => {
    try {
      setVenueError('');
      const data = await apiFetch<VenueInfoPayload>('/api/venue-info');
      setVenueInfo(data);
    } catch (err: any) {
      setVenueError(err?.message || 'Gagal memuat informasi arena PandawaGor.');
    } finally {
      setLoadingVenue(false);
    }
  }, []);

  useEffect(() => {
    loadVenueInfo();
  }, [loadVenueInfo]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && !getInMemoryToken()) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/auth/session', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
          });
          if (res.ok) {
            const data = await res.json();
            setProfile(data.profile);
          }
        } catch (err) {
          console.error('Failed restoring Firebase session:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  const handleOpenAuth = (mode: 'login' | 'register' = 'login', nextView: AppView = 'home') => {
    setAuthTab(mode);
    setPostAuthView(nextView);
    setActiveView('auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (view: AppView) => {
    if ((view === 'reservations' || view === 'profile') && !profile) {
      notify('info', 'Masuk Diperlukan', 'Silakan masuk terlebih dahulu untuk mengakses halaman ini.');
      handleOpenAuth('login', view);
      return;
    }
    if (view === 'admin' && profile?.role !== 'admin') {
      handleOpenAuth('login', 'admin');
      return;
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartBooking = (courtId?: number) => {
    setSelectedCourtForBooking(courtId);
    setActiveView('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthenticated = (nextProfile: UserProfile) => {
    setProfile(nextProfile);
    notify('success', `Selamat Datang, ${nextProfile.fullName}`, `Masuk sebagai ${nextProfile.role}.`);
    if (nextProfile.role === 'admin') {
      setActiveView('admin');
    } else {
      setActiveView(postAuthView === 'auth' || postAuthView === 'admin' ? 'home' : postAuthView);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    setInMemoryToken(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setProfile(null);
    setActiveView('home');
    notify('info', 'Berhasil Keluar', 'Sesi Anda telah diakhiri.');
  };

  if (loadingVenue) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-slate-300 border-t-blue-700 rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Memuat data PandawaGor...</p>
        </div>
      </div>
    );
  }

  if (venueError || !venueInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-slate-900">
            Koneksi Database Belum Siap
          </h1>
          <p className="text-sm text-slate-600">{venueError || 'Tidak dapat terhubung ke server.'}</p>
          <button
            type="button"
            onClick={loadVenueInfo}
            className="px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  // Protected Admin Dashboard Viewport
  if (activeView === 'admin' && profile?.role === 'admin') {
    return (
      <>
        <AdminDashboard
          profile={profile}
          todayJakarta={venueInfo.todayJakarta}
          onExitToCustomer={() => setActiveView('home')}
          onLogout={handleLogout}
          onVenueDataUpdated={loadVenueInfo}
          notify={notify}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Dedicated Login / Register Page
  if (activeView === 'auth') {
    return (
      <>
        <AuthView
          initialTab={authTab}
          venueAddress={venueInfo.settings.venue_address}
          onBackHome={() => {
            setActiveView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onAuthenticated={handleAuthenticated}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        profile={profile}
        onOpenAuth={(mode) => handleOpenAuth(mode, 'home')}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {activeView === 'home' && (
          <HomeView
            courts={venueInfo.courts}
            operatingHours={venueInfo.operatingHours}
            settings={venueInfo.settings}
            onStartBooking={handleStartBooking}
          />
        )}

        {activeView === 'booking' && (
          <BookingView
            courts={venueInfo.courts}
            settings={venueInfo.settings}
            todayJakarta={venueInfo.todayJakarta}
            initialCourtId={selectedCourtForBooking}
            profile={profile}
            onRequireAuth={() => handleOpenAuth('login', 'booking')}
            onBackToCourts={() => {
              setActiveView('home');
              setTimeout(() => {
                document.getElementById('daftar-lapangan')?.scrollIntoView({ behavior: 'smooth' });
              }, 60);
            }}
            onBookingCompleted={() => setActiveView('reservations')}
            notify={notify}
          />
        )}

        {activeView === 'reservations' && profile && (
          <MyReservationsView
            settings={venueInfo.settings}
            todayJakarta={venueInfo.todayJakarta}
            onGoBooking={() => {
              setActiveView('home');
              setTimeout(() => {
                document.getElementById('daftar-lapangan')?.scrollIntoView({ behavior: 'smooth' });
              }, 60);
            }}
            notify={notify}
          />
        )}

        {activeView === 'profile' && profile && (
          <ProfileView
            profile={profile}
            onUpdated={setProfile}
            onLogout={handleLogout}
            onOpenAdminPanel={
              profile.role === 'admin' ? () => setActiveView('admin') : undefined
            }
            notify={notify}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="bg-slate-900 text-slate-400 border-t border-slate-800 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display font-bold text-white text-sm">PandawaGor</span>
            <span aria-hidden="true">·</span>
            <span>{venueInfo.settings.venue_address}</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <span>Telp / WA: {venueInfo.settings.venue_phone}</span>
            <span>Buka 07:00 – 23:00 WIB</span>
            <span>&copy; {new Date().getFullYear()} PandawaGor</span>
          </div>
        </div>
      </footer>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
