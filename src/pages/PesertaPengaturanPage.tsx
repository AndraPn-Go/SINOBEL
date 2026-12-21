import { Camera, KeyRound, Save, Trash2, UserCircle2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { MAX_AVATAR_BYTES, STANDARD_AGENCIES } from '@shared/constants';
import type { PesertaProfileDTO } from '@shared/types';
import { Alert, Badge, Button, Card, GlassCard, Input } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTimeId } from '@/lib/format';

function getInitials(fullName: string, email: string): string {
  const source = (fullName || email || 'P').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function PesertaPengaturanPage() {
  const { refreshMe } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<PesertaProfileDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile fields (exact 5 agreed fields)
  const [fullName, setFullName] = useState('');
  const [nip, setNip] = useState('');
  const [noWa, setNoWa] = useState('');
  const [instansi, setInstansi] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Avatar state
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const hydrateForm = (data: PesertaProfileDTO) => {
    setProfile(data);
    setFullName(data.full_name ?? '');
    setNip(data.nip_petugas ?? '');
    setNoWa(data.no_wa ?? '');
    setInstansi(data.instansi ?? '');
  };

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<PesertaProfileDTO>('/api/peserta/profile');
      hydrateForm(data);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Gagal memuat profil dan pengaturan peserta.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleAvatarFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setAvatarError(null);
    setAvatarSuccess(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError('Format foto harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Ukuran foto profil maksimal 2 MB.');
      return;
    }

    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const updated = await apiFetch<PesertaProfileDTO>('/api/peserta/profile/avatar', {
        method: 'POST',
        body: formData,
      });
      setProfile(updated);
      setAvatarSuccess('Foto profil berhasil diperbarui.');
      await refreshMe();
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : 'Gagal mengunggah foto profil.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarError(null);
    setAvatarSuccess(null);
    setUploadingAvatar(true);
    try {
      const updated = await apiFetch<PesertaProfileDTO>('/api/peserta/profile/avatar', {
        method: 'DELETE',
      });
      setProfile(updated);
      setAvatarSuccess('Foto profil dihapus.');
      await refreshMe();
    } catch (err) {
      setAvatarError(
        err instanceof ApiError ? err.message : 'Gagal menghapus foto profil.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleProfileSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const trimmedName = fullName.trim();
    const trimmedNip = nip.trim();
    const compactWa = noWa.trim().replace(/[\s-]/g, '').replace(/^\+/, '');
    const trimmedInstansi = instansi.trim();

    if (!trimmedName) {
      setProfileError('Nama lengkap wajib diisi.');
      return;
    }
    if (trimmedNip && !/^[0-9]{18}$/.test(trimmedNip)) {
      setProfileError('NIP harus berupa tepat 18 digit angka.');
      return;
    }
    if (compactWa && !/^(08|628)[0-9]{7,13}$/.test(compactWa)) {
      setProfileError(
        'Nomor WhatsApp harus diawali 08 atau 628 dan terdiri dari 9 hingga 15 digit angka.',
      );
      return;
    }
    if (!trimmedInstansi) {
      setProfileError('Asal instansi wajib diisi.');
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await apiFetch<PesertaProfileDTO>('/api/peserta/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: trimmedName,
          nip_petugas: trimmedNip || null,
          no_wa: compactWa || null,
          instansi: trimmedInstansi,
        }),
      });
      hydrateForm(updated);
      setProfileSuccess('Data profil peserta berhasil disimpan.');
      await refreshMe();
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : 'Gagal menyimpan data profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError('Kata sandi saat ini wajib diisi.');
      return;
    }
    if (newPassword.replace(/\s+/g, '').length < 8) {
      setPasswordError('Kata sandi baru minimal 8 karakter non-spasi.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setSavingPassword(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/peserta/profile/password', {
        method: 'PUT',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Kata sandi akun berhasil diperbarui.');
    } catch (err) {
      setPasswordError(
        err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.',
      );
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading && !profile) {
    return (
      <Card className="p-6 text-sm text-slate-700">
        Memuat profil dan pengaturan peserta...
      </Card>
    );
  }

  if (loadError && !profile) {
    return (
      <Alert variant="error" title="Gagal Memuat Pengaturan" onRetry={() => void loadProfile()}>
        {loadError}
      </Alert>
    );
  }

  if (!profile) {
    return null;
  }

  const initials = getInitials(profile.full_name, profile.email);

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              Profil &amp; Pengaturan Peserta
            </h1>
            <p className="mt-1 text-sm text-slate-700">
              Kelola foto profil, data kepegawaian ASN, dan keamanan kata sandi akun Anda.
            </p>
          </div>
          <Badge tone="info">Diperbarui: {formatDateTimeId(profile.updated_at)}</Badge>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Card 1: Foto Profil */}
        <Card className="p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
            <h2 className="font-heading text-lg font-bold text-slate-900">Foto Profil</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Format JPG, PNG, atau WebP dengan ukuran maksimal 2 MB.
          </p>

          <div className="mt-5 flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-[#EEF3FD]/45 p-6 text-center">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={`Foto profil ${profile.full_name}`}
                className="h-28 w-28 rounded-full border-4 border-white object-cover shadow-md shadow-[#1F06AC]/15"
              />
            ) : (
              <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-white bg-[#0F42C0] text-2xl font-bold text-white shadow-md shadow-[#1F06AC]/20">
                {initials}
              </div>
            )}

            <div>
              <p className="font-heading text-base font-bold text-slate-900">
                {profile.full_name}
              </p>
              <p className="text-xs text-slate-600">{profile.email}</p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void handleAvatarFileChange(event)}
              className="sr-only"
              aria-label="Pilih berkas foto profil"
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={uploadingAvatar}
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full px-4"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{profile.has_avatar ? 'Ganti Foto' : 'Unggah Foto'}</span>
              </Button>

              {profile.has_avatar ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingAvatar}
                  onClick={() => void handleRemoveAvatar()}
                  className="rounded-full px-4"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Hapus Foto</span>
                </Button>
              ) : null}
            </div>
          </div>

          {avatarError ? (
            <div className="mt-4">
              <Alert variant="error" title="Gagal Memproses Foto">
                {avatarError}
              </Alert>
            </div>
          ) : null}
          {avatarSuccess ? (
            <div className="mt-4">
              <Alert variant="success" title="Berhasil">
                {avatarSuccess}
              </Alert>
            </div>
          ) : null}
        </Card>

        {/* Card 2: Data Profil & Kepegawaian ASN */}
        <Card className="p-6 lg:col-span-7">
          <div className="flex items-center gap-2">
            <UserCircle2 className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
            <h2 className="font-heading text-lg font-bold text-slate-900">
              Data Profil &amp; Kepegawaian ASN
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Lengkapi identitas kepegawaian agar selaras dengan data pengusulan K/L/Pemda.
          </p>

          {profileError ? (
            <div className="mt-4">
              <Alert variant="error" title="Validasi Profil Gagal">
                {profileError}
              </Alert>
            </div>
          ) : null}
          {profileSuccess ? (
            <div className="mt-4">
              <Alert variant="success" title="Profil Disimpan">
                {profileSuccess}
              </Alert>
            </div>
          ) : null}

          <form onSubmit={handleProfileSubmit} noValidate className="mt-5 space-y-4">
            <Input
              id="peserta-profile-email"
              name="email"
              label="Email Akun"
              value={profile.email}
              disabled
              hint="Email bersifat tetap sebagai identitas masuk akun."
            />

            <Input
              id="peserta-profile-fullname"
              name="full_name"
              label="Nama Lengkap"
              placeholder="Contoh: Siti Rahmawati"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="peserta-profile-nip"
                name="nip_petugas"
                label="NIP (18 Digit Angka)"
                placeholder="18 digit angka NIP"
                inputMode="numeric"
                maxLength={18}
                value={nip}
                onChange={(event) => setNip(event.target.value.replace(/\D/g, '').slice(0, 18))}
                hint="Kosongkan sementara jika belum melengkapi, atau isi tepat 18 digit."
              />

              <Input
                id="peserta-profile-wa"
                name="no_wa"
                label="Nomor WhatsApp"
                placeholder="081234567890"
                inputMode="tel"
                maxLength={18}
                value={noWa}
                onChange={(event) => setNoWa(event.target.value)}
                hint="Gunakan awalan 08 atau 628 (9 hingga 15 digit)."
              />
            </div>

            <div>
              <Input
                id="peserta-profile-instansi"
                name="instansi"
                label="Asal Instansi"
                placeholder="Contoh: Kementerian Keuangan"
                list="peserta-profile-agencies"
                value={instansi}
                onChange={(event) => setInstansi(event.target.value)}
                hint="Pilih saran K/L/Pemda atau ketik nama instansi Anda."
                required
              />
              <datalist id="peserta-profile-agencies">
                {STANDARD_AGENCIES.map((agency) => (
                  <option key={agency} value={agency} />
                ))}
              </datalist>
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-4">
              <Button type="submit" loading={savingProfile} className="rounded-full px-6">
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil'}</span>
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Card 3: Keamanan Akun (Ubah Kata Sandi) */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
          <h2 className="font-heading text-lg font-bold text-slate-900">
            Keamanan Akun (Ubah Kata Sandi)
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Gunakan kata sandi baru minimal 8 karakter untuk menjaga kerahasiaan akun Anda.
        </p>

        {passwordError ? (
          <div className="mt-4">
            <Alert variant="error" title="Gagal Mengubah Kata Sandi">
              {passwordError}
            </Alert>
          </div>
        ) : null}
        {passwordSuccess ? (
          <div className="mt-4">
            <Alert variant="success" title="Berhasil">
              {passwordSuccess}
            </Alert>
          </div>
        ) : null}

        <form
          onSubmit={handlePasswordSubmit}
          noValidate
          className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          <Input
            id="peserta-current-password"
            name="current_password"
            type="password"
            label="Kata Sandi Saat Ini"
            placeholder="Masukkan kata sandi lama"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            required
          />

          <Input
            id="peserta-new-password"
            name="new_password"
            type="password"
            label="Kata Sandi Baru"
            placeholder="Minimal 8 karakter"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            required
          />

          <Input
            id="peserta-confirm-password"
            name="confirm_password"
            type="password"
            label="Ulangi Kata Sandi Baru"
            placeholder="Ketik ulang kata sandi baru"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            required
          />

          <div className="flex justify-end md:col-span-3">
            <Button type="submit" variant="secondary" loading={savingPassword} className="rounded-full px-6">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{savingPassword ? 'Memperbarui...' : 'Perbarui Kata Sandi'}</span>
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
