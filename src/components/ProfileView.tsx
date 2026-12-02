import { useState, useRef, FormEvent, ChangeEvent } from 'react';
import { Camera, LogOut, RotateCcw, Save, Shield } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types/index';
import { UserAvatar } from './UserAvatar';

interface ProfileViewProps {
  profile: UserProfile;
  onUpdated: (profile: UserProfile) => void;
  onLogout: () => void;
  onOpenAdminPanel?: () => void;
  notify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

async function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Format foto profil harus JPG, PNG, atau WEBP.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran file gambar maksimal 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      image.src = objectUrl;
    });

    const size = 360;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.max(0, (img.naturalWidth - minSide) / 2);
    const sy = Math.max(0, (img.naturalHeight - minSide) / 2);

    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfileView({
  profile,
  onUpdated,
  onLogout,
  onOpenAdminPanel,
  notify,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      const data = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      onUpdated(data.profile);
      notify('success', 'Foto Profil Diperbarui', 'Foto profil Anda berhasil disimpan.');
    } catch (err: any) {
      notify('error', 'Gagal Mengubah Foto', err?.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleResetAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const data = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: '' }),
      });
      onUpdated(data.profile);
      notify('info', 'Foto Default Dipulihkan', 'Foto profil kembali menggunakan foto standar.');
    } catch (err: any) {
      notify('error', 'Gagal Memulihkan Foto', err?.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      onUpdated(data.profile);
      setCurrentPassword('');
      setNewPassword('');
      notify('success', 'Profil Diperbarui', 'Informasi akun Anda berhasil disimpan.');
    } catch (err: any) {
      notify('error', 'Gagal Menyimpan Profil', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Pengaturan Akun
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Profil Pengguna
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {profile.role === 'admin' && onOpenAdminPanel && (
            <button
              type="button"
              onClick={onOpenAdminPanel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-blue-800"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Buka Admin Panel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold hover:bg-rose-100"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <UserAvatar
                src={profile.avatarUrl}
                name={profile.fullName}
                className="w-16 h-16 ring-2 ring-slate-200"
              />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">{profile.fullName}</h2>
              <p className="text-sm text-slate-600">
                {profile.email} ·{' '}
                <span className="font-semibold text-blue-700 uppercase text-xs">{profile.role}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{uploadingAvatar ? 'Mengunggah...' : 'Ganti Foto'}</span>
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleResetAvatar}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-500 text-xs font-medium hover:bg-slate-50 disabled:opacity-60"
                title="Gunakan foto standar"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Default</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="pt-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                No. WhatsApp / Telepon
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none"
              />
            </div>
          </div>

          {profile.hasPassword && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Ubah Kata Sandi (Opsional)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kata Sandi Saat Ini
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Kosongkan jika tidak diubah"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kata Sandi Baru
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-blue-600 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
