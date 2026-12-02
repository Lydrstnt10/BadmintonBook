import { useEffect, useState, FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  User,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, setInMemoryToken } from '../lib/api';
import type { UserProfile } from '../types/index';
import { CourtImage } from './CourtImage';

interface AuthViewProps {
  initialTab?: 'login' | 'register';
  venueAddress: string;
  onBackHome: () => void;
  onAuthenticated: (profile: UserProfile) => void;
}

export function AuthView({
  initialTab = 'login',
  venueAddress,
  onBackHome,
  onAuthenticated,
}: AuthViewProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login / Register fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // WhatsApp OTP verification state for registration
  const [registerStep, setRegisterStep] = useState<'form' | 'otp'>('form');
  const [otpCode, setOtpCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    setTab(initialTab);
    setError('');
    setRegisterStep('form');
    setOtpCode('');
    setPreviewOtp(null);
  }, [initialTab]);

  useEffect(() => {
    if (registerStep !== 'otp' || otpSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [registerStep, otpSecondsLeft]);

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      setInMemoryToken(null);
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Gagal masuk dengan Google.');
      }
      onAuthenticated(data.profile);
    } catch (err: any) {
      setError(err?.message || 'Autentikasi Google dibatalkan atau gagal.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; profile: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setInMemoryToken(data.token);
      onAuthenticated(data.profile);
    } catch (err: any) {
      setError(err?.message || 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  const requestWhatsappOtp = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{
        sent: boolean;
        maskedPhone: string;
        expiresInSeconds: number;
        previewOtp?: string;
      }>('/api/auth/register/request-otp', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, phone, password }),
      });
      setMaskedPhone(data.maskedPhone);
      setOtpSecondsLeft(data.expiresInSeconds);
      setResendCooldown(25);
      setPreviewOtp(data.previewOtp || null);
      setOtpCode('');
      setRegisterStep('otp');
    } catch (err: any) {
      setError(err?.message || 'Gagal mengirim kode verifikasi WhatsApp.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await requestWhatsappOtp();
  };

  const handleVerifyAndRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; profile: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, phone, password, otpCode }),
      });
      setInMemoryToken(data.token);
      onAuthenticated(data.profile);
    } catch (err: any) {
      setError(err?.message || 'Kode verifikasi salah atau gagal mendaftar.');
    } finally {
      setLoading(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Showcase Column */}
      <aside className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 bg-slate-900 text-white flex-col justify-between p-10 xl:p-14 overflow-hidden">
        <div className="absolute inset-0">
          <CourtImage
            src="/src/assets/images/hero_badminton_arena_1795694810141.jpg"
            alt="PandawaGor Badminton Arena"
            code="PANDAWAGOR"
            className="w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/80 to-slate-900/70" />
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="font-display text-2xl font-extrabold tracking-tight text-white"
          >
            PandawaGor
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Beranda</span>
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-6 my-auto py-12">
          <p className="text-xs font-semibold tracking-wider uppercase text-blue-400">
            PANDAWAGOR BADMINTON ARENA
          </p>
          <h1 className="font-display text-3xl xl:text-4xl font-extrabold leading-tight text-balance">
            Atur Jadwal Main Badminton Anda Lebih Mudah dan Terjadwal
          </h1>
          <p className="text-sm xl:text-base text-slate-300 leading-relaxed">
            Masuk atau daftar untuk memesan tiga lapangan standar turnamen, memantau status pembayaran transfer, dan mencetak e-tiket lapangan secara langsung.
          </p>

          <ul className="space-y-3 pt-2 text-sm text-slate-200">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Cek ketersediaan slot jam bermain secara real-time</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Verifikasi akun pelanggan dengan kode 6 digit WhatsApp</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>Riwayat reservasi dan pembatalan terkelola dalam satu akun</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 pt-6 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>{venueAddress}</span>
          <span>Buka 07:00 – 23:00 WIB</span>
        </div>
      </aside>

      {/* Right Authentication Form Column */}
      <main className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-md mx-auto space-y-6">
          {/* Mobile Top Bar */}
          <div className="flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={onBackHome}
              className="font-display text-xl font-extrabold tracking-tight text-slate-900"
            >
              PandawaGor
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Beranda</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 sm:px-8 pt-7 pb-4">
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {tab === 'register'
                  ? registerStep === 'otp'
                    ? 'Verifikasi Nomor WhatsApp'
                    : 'Buat Akun Pelanggan'
                  : 'Masuk ke Akun Anda'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {tab === 'register'
                  ? registerStep === 'otp'
                    ? 'Masukkan 6 digit angka yang dikirimkan ke nomor WhatsApp Anda.'
                    : 'Lengkapi data diri dan nomor WhatsApp aktif untuk mendaftar.'
                  : 'Masuk untuk memesan lapangan atau memantau reservasi aktif Anda.'}
              </p>

              {/* Tab Switcher (2 tabs: Masuk & Daftar Baru) */}
              <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError('');
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    tab === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setError('');
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    tab === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Baru
                </button>
              </div>
            </div>

            <div className="px-6 sm:px-8 pb-8 pt-2 space-y-5">
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                  {error}
                </div>
              )}

              {!(tab === 'register' && registerStep === 'otp') && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleSignIn}
                    className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Lanjutkan dengan Google</span>
                  </button>

                  <div className="relative flex items-center">
                    <div className="grow border-t border-slate-200" />
                    <span className="shrink mx-3 text-xs text-slate-400">atau gunakan email</span>
                    <div className="grow border-t border-slate-200" />
                  </div>
                </>
              )}

              {tab === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Kata Sandi</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Memproses...' : 'Masuk'}
                  </button>
                </form>
              )}

              {tab === 'register' && registerStep === 'form' && (
                <form onSubmit={handleRequestOtpSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Lengkap
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      No. WhatsApp
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Mengirim Kode WA...' : 'Kirim Kode Verifikasi WA'}
                  </button>
                </form>
              )}

              {tab === 'register' && registerStep === 'otp' && (
                <form onSubmit={handleVerifyAndRegisterSubmit} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-emerald-600" />
                      <span>Kode 6 angka dikirim ke WhatsApp {maskedPhone}</span>
                    </p>
                    <p className="text-slate-600">
                      Berlaku selama{' '}
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatTimer(otpSecondsLeft)}
                      </span>
                    </p>
                  </div>

                  {previewOtp && (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                      <p className="font-semibold">Simulasi Pesan WhatsApp Masuk</p>
                      <p className="leading-relaxed">
                        Kode verifikasi pendaftaran PandawaGor Anda:{' '}
                        <span className="font-mono text-sm font-extrabold tracking-widest bg-white px-2 py-0.5 rounded border border-emerald-300">
                          {previewOtp}
                        </span>
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Masukkan 6 Digit Kode Verifikasi
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full px-4 py-3 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none font-mono text-xl font-bold tracking-[0.4em] text-center tabular-nums"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otpCode.length !== 6 || otpSecondsLeft === 0}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Memverifikasi...' : 'Verifikasi & Buat Akun'}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRegisterStep('form');
                        setError('');
                      }}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Ubah Data</span>
                    </button>
                    <button
                      type="button"
                      disabled={loading || resendCooldown > 0}
                      onClick={requestWhatsappOtp}
                      className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-semibold disabled:text-slate-400"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {resendCooldown > 0
                          ? `Kirim Ulang (${resendCooldown}d)`
                          : 'Kirim Ulang Kode'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
