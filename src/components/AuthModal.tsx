import React, { useState, useEffect } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, X } from 'lucide-react';
import toast from 'react-hot-toast';

export type AuthMode = 'login' | 'signup' | 'reset';

interface AuthFormProps {
  initialMode?: 'login' | 'signup';
  onSuccess?: () => void;
  onClose?: () => void;
}

function getFriendlyAuthError(errorCode: string): string {
  switch (errorCode) {
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk menggunakan kata sandi Anda.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email atau kata sandi tidak sesuai. Silakan periksa kembali.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat sebelum mencoba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terhubung dengan metode login lain. Gunakan metode masuk sebelumnya.';
    case 'auth/operation-not-allowed':
      return 'Login Email & Password belum diaktifkan di Firebase Console (Authentication → Sign-in method).';
    default:
      return 'Terjadi kendala saat memproses autentikasi. Silakan coba lagi.';
  }
}

export function AuthForm({ initialMode = 'login', onSuccess, onClose }: AuthFormProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg('');
    setInfoMsg('');
  }, [initialMode]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleGoogleAuth = async () => {
    if (isSubmitting) return;
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      toast.success('Berhasil masuk dengan akun Google.');
      onSuccess?.();
    } catch (err: any) {
      const msg = getFriendlyAuthError(err?.code || '');
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email yang valid (contoh: nama@domain.com).');
      return;
    }

    if (mode === 'reset') {
      setIsSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg('Tautan pengaturan ulang kata sandi telah dikirim ke email Anda. Periksa kotak masuk atau folder spam.');
      } catch (err: any) {
        setErrorMsg(getFriendlyAuthError(err?.code || ''));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Kata sandi wajib memiliki minimal 6 karakter.');
      return;
    }
    if (password.length > 128) {
      setErrorMsg('Kata sandi maksimal 128 karakter.');
      return;
    }

    if (mode === 'signup') {
      const cleanName = displayName.trim();
      if (cleanName.length > 50) {
        setErrorMsg('Nama tampilan maksimal 50 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi kata sandi tidak cocok.');
        return;
      }

      setIsSubmitting(true);
      try {
        const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        if (cleanName) {
          await updateProfile(credential.user, { displayName: cleanName });
        }
        // Send verification email in background without blocking immediate access
        sendEmailVerification(credential.user).catch(() => {});
        toast.success('Akun berhasil dibuat. Selamat belajar!');
        onSuccess?.();
      } catch (err: any) {
        setErrorMsg(getFriendlyAuthError(err?.code || ''));
      } finally {
        setIsSubmitting(false);
      }
    } else {
      setIsSubmitting(true);
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
        toast.success('Selamat datang kembali!');
        onSuccess?.();
      } catch (err: any) {
        setErrorMsg(getFriendlyAuthError(err?.code || ''));
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <Link
            to="/"
            onClick={onClose}
            className="inline-block text-sm font-bold tracking-tight bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent mb-2 hover:opacity-90 transition-opacity"
          >
            Kotoji
          </Link>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            {mode === 'login' && 'Masuk ke Kotoji'}
            {mode === 'signup' && 'Buat Akun Baru'}
            {mode === 'reset' && 'Reset Kata Sandi'}
          </h2>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            {mode === 'login' && 'Lanjutkan progres belajar Kanji & Kosakata Anda.'}
            {mode === 'signup' && 'Daftar dengan akun Google atau alamat email apa saja.'}
            {mode === 'reset' && 'Masukkan email terdaftar untuk menerima tautan reset.'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Mode Switcher Tabs */}
      {mode !== 'reset' && (
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#090B10] border border-white/10 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'login'
                ? 'bg-[#191E2B] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'signup'
                ? 'bg-[#191E2B] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Daftar
          </button>
        </div>
      )}

      {/* Google Auth Button */}
      {mode !== 'reset' && (
        <>
          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={isSubmitting}
            className="w-full min-h-[44px] py-2.5 px-4 bg-white hover:bg-slate-100 active:bg-slate-200 disabled:opacity-60 text-slate-900 font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
            <span>{mode === 'signup' ? 'Daftar dengan Google' : 'Masuk dengan Google'}</span>
          </button>

          <div className="relative my-5 flex items-center">
            <div className="flex-grow border-t border-white/10"></div>
            <span className="mx-3 text-xs text-slate-500">atau gunakan email</span>
            <div className="flex-grow border-t border-white/10"></div>
          </div>
        </>
      )}

      {/* Error & Info Feedback */}
      {errorMsg && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs sm:text-sm text-red-200 leading-relaxed"
        >
          {errorMsg}
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-800/60 text-xs sm:text-sm text-emerald-200 leading-relaxed"
        >
          {infoMsg}
        </div>
      )}

      {/* Email / Password Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Nama Tampilan <span className="text-slate-500">(opsional)</span>
            </label>
            <input
              id="auth-name"
              type="text"
              maxLength={50}
              autoComplete="name"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#090B10] border border-white/15 focus:border-blue-500 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
            Alamat Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            maxLength={120}
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="nama@email.com"
            className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#090B10] border border-white/15 focus:border-blue-500 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                Kata Sandi
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                maxLength={128}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 bg-[#090B10] border border-white/15 focus:border-blue-500 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300 mb-1.5">
              Konfirmasi Kata Sandi
            </label>
            <input
              id="auth-confirm-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi"
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#090B10] border border-white/15 focus:border-blue-500 rounded-xl text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full min-h-[44px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
        >
          {isSubmitting
            ? 'Memproses...'
            : mode === 'login'
            ? 'Masuk dengan Email'
            : mode === 'signup'
            ? 'Buat Akun Sekarang'
            : 'Kirim Tautan Reset'}
        </button>

        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="w-full py-2 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            ← Kembali ke halaman Masuk
          </button>
        )}
      </form>
    </div>
  );
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onSuccess?: () => void;
}

export default function AuthModal({ isOpen, initialMode, onClose, onSuccess }: AuthModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSuccess = () => {
    onClose();
    onSuccess?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#111624] border border-white/15 rounded-2xl p-6 sm:p-7 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <AuthForm initialMode={initialMode} onSuccess={handleSuccess} onClose={onClose} />
      </div>
    </div>
  );
}
