import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { UserProfile } from '../types/index';
import { UserAvatar } from './UserAvatar';

export type AppView = 'home' | 'booking' | 'reservations' | 'profile' | 'admin' | 'auth';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  profile: UserProfile | null;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onLogout: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  profile,
  onOpenAuth,
  onLogout,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
        >
          PandawaGor
        </button>

        {/* Zone 2: Admin Link (when applicable) */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          {profile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'admin'
                  ? 'border-blue-700 text-blue-700 font-semibold'
                  : 'border-transparent text-blue-700 hover:text-blue-900'
              }`}
            >
              Admin Panel
            </button>
          )}
        </nav>

        {/* Zone 3: Reservasi Saya beside Top-Right Avatar Photo Button or Auth CTA */}
        <div className="hidden md:flex items-center gap-5 shrink-0">
          {profile ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('reservations')}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeView === 'reservations'
                    ? 'border-blue-700 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                Reservasi Saya
              </button>
              <button
                type="button"
                onClick={() => handleNav('profile')}
                aria-label="Profil"
                title={profile.fullName}
                className={`rounded-full p-0.5 transition-all focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  activeView === 'profile'
                    ? 'ring-2 ring-blue-700 ring-offset-2'
                    : 'ring-1 ring-slate-200 hover:ring-blue-600'
                }`}
              >
                <UserAvatar src={profile.avatarUrl} name={profile.fullName} className="w-9 h-9" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Masuk / Daftar
            </button>
          )}
        </div>

        {/* Mobile Right Controls */}
        <div className="md:hidden flex items-center gap-2 shrink-0">
          {profile && (
            <button
              type="button"
              onClick={() => handleNav('profile')}
              aria-label="Profil"
              title={profile.fullName}
              className={`rounded-full p-0.5 transition-all ${
                activeView === 'profile'
                  ? 'ring-2 ring-blue-700 ring-offset-1'
                  : 'ring-1 ring-slate-200'
              }`}
            >
              <UserAvatar src={profile.avatarUrl} name={profile.fullName} className="w-8 h-8" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Toggle menu navigasi"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          {profile ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('reservations')}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Reservasi Saya
              </button>
              {profile.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => handleNav('admin')}
                  className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-blue-700 hover:bg-blue-50"
                >
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-rose-700 hover:bg-rose-50"
              >
                Keluar
              </button>
            </>
          ) : (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth('login');
                }}
                className="w-full py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold"
              >
                Masuk / Daftar
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
