import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ShieldCheck, X } from 'lucide-react';
import {
  MaintenanceConfig,
  formatCountdownLabel,
  formatMaintenanceDateTime
} from '../utils/maintenance';

interface MaintenanceBannerProps {
  config: MaintenanceConfig;
  isAdmin: boolean;
}

const DISMISS_KEY = 'kotoji_maintenance_alert_dismissed_at';

export default function MaintenanceBanner({ config, isAdmin }: MaintenanceBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedAt, setDismissedAt] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (config.mode !== 'scheduled' || !config.scheduledStart) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [config.mode, config.scheduledStart]);

  if (config.mode === 'normal') return null;

  // When maintenance is active, only verified admins see this bypass banner (public sees MaintenanceScreen)
  if (config.mode === 'active') {
    if (!isAdmin) return null;
    return (
      <div
        role="status"
        className="w-full bg-red-950/90 border-b border-red-800/80 text-red-100 px-4 py-2.5 text-xs sm:text-sm z-40 relative"
      >
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-red-300 shrink-0" />
            <span className="font-semibold text-red-200">Mode Maintenance Aktif (Bypass Admin):</span>
            <span className="text-red-100/90 truncate">
              Pengunjung publik saat ini melihat layar server maintenance.
            </span>
          </div>
          <Link
            to="/admin-seed"
            className="px-3 py-1 rounded-lg bg-red-800/70 hover:bg-red-700/80 text-white font-semibold text-xs transition-colors shrink-0"
          >
            Kelola Status →
          </Link>
        </div>
      </div>
    );
  }

  // Scheduled alert banner (dismissible per announcement version)
  const versionKey = config.updatedAt || `${config.scheduledStart}|${config.title}`;
  if (dismissedAt && dismissedAt === versionKey) {
    return null;
  }

  const handleDismiss = () => {
    setDismissedAt(versionKey);
    try {
      sessionStorage.setItem(DISMISS_KEY, versionKey);
    } catch {
      // ignore storage failure
    }
  };

  const formattedStart = formatMaintenanceDateTime(config.scheduledStart);
  const formattedEnd = formatMaintenanceDateTime(config.scheduledEnd);
  const countdown = formatCountdownLabel(config.scheduledStart, nowMs);

  return (
    <div
      role="alert"
      className="w-full bg-amber-950/90 border-b border-amber-700/70 text-amber-50 px-4 py-3 z-40 relative"
    >
      <div className="max-w-6xl mx-auto flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm leading-relaxed space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold text-amber-200">{config.title}</span>
              {countdown && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 bg-amber-900/60 border border-amber-700/60 px-2 py-0.5 rounded-md">
                  <CalendarClock className="w-3 h-3" />
                  {countdown}
                </span>
              )}
            </div>
            <p className="text-amber-100/90">{config.message}</p>
            {(formattedStart || formattedEnd) && (
              <p className="text-[11px] sm:text-xs text-amber-200/90 font-medium">
                Jadwal:{' '}
                {formattedStart || 'Segera'}
                {formattedEnd ? ` s/d ${formattedEnd}` : ''} (waktu lokal Anda)
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup pengumuman maintenance sementara"
          className="p-1.5 text-amber-300/80 hover:text-white hover:bg-amber-900/50 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
