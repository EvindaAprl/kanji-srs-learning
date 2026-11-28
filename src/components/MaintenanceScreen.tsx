import { useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { Clock, LogOut, RefreshCw, Shield, Wrench } from 'lucide-react';
import { auth } from '../firebase';
import AuthModal from './AuthModal';
import { MaintenanceConfig, formatMaintenanceDateTime } from '../utils/maintenance';

interface MaintenanceScreenProps {
  config: MaintenanceConfig;
  user: User | null;
}

export default function MaintenanceScreen({ config, user }: MaintenanceScreenProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const formattedStart = formatMaintenanceDateTime(config.scheduledStart);
  const formattedEnd = formatMaintenanceDateTime(config.scheduledEnd);

  const handleRefresh = () => {
    window.location.reload();
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore sign-out error
    }
  };

  return (
    <div className="min-h-screen bg-[#090B10] text-slate-100 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg bg-[#111624] border border-white/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 shadow-2xl text-center">
        <div className="text-xs font-bold tracking-widest uppercase text-blue-400 mb-4">
          Kotoji — Kanji &amp; Kosakata SRS
        </div>

        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-5">
          <Wrench className="w-7 h-7 text-amber-400" />
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-2.5">
          Server Sedang Maintenance
        </h1>
        <p className="text-sm font-semibold text-amber-300 mb-3">
          {config.title || 'Pemeliharaan Sistem Sedang Berlangsung'}
        </p>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-6">
          {config.message ||
            'Kami sedang melakukan pembaruan aplikasi dan database. Layanan tidak dapat diakses sementara hingga pemeliharaan selesai.'}
        </p>

        {(formattedStart || formattedEnd) && (
          <div className="bg-[#090B10] border border-white/10 rounded-xl p-4 mb-6 text-left space-y-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Estimasi Waktu Pemeliharaan</span>
            </div>
            {formattedStart && (
              <div className="flex justify-between gap-2 text-slate-300">
                <span className="text-slate-400">Mulai:</span>
                <span className="font-medium text-right">{formattedStart}</span>
              </div>
            )}
            {formattedEnd && (
              <div className="flex justify-between gap-2 text-slate-300">
                <span className="text-slate-400">Perkiraan selesai:</span>
                <span className="font-semibold text-amber-300 text-right">{formattedEnd}</span>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleRefresh}
          className="w-full min-h-[44px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Cek Status / Muat Ulang</span>
        </button>

        <div className="mt-6 pt-5 border-t border-white/10 flex flex-col items-center gap-2.5 text-xs text-slate-400">
          {user ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span>
                Masuk sebagai <strong className="text-slate-200">{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                Keluar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Akses Administrator</span>
            </button>
          )}
        </div>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        initialMode="login"
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
}
