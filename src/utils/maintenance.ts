import { doc, onSnapshot, setDoc, Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../firebase';

export type MaintenanceMode = 'normal' | 'scheduled' | 'active';

export interface MaintenanceConfig {
  mode: MaintenanceMode;
  title: string;
  message: string;
  scheduledStart: string;
  scheduledEnd: string;
  updatedAt: string;
  updatedBy: string;
}

export const MAINTENANCE_LIMITS = {
  TITLE_MAX: 120,
  MESSAGE_MAX: 500,
  DATETIME_MAX: 64,
  EMAIL_MAX: 120
} as const;

export const DEFAULT_MAINTENANCE_CONFIG: MaintenanceConfig = {
  mode: 'normal',
  title: 'Pemeliharaan Sistem Terjadwal',
  message:
    'Kami akan melakukan pembaruan aplikasi dan sinkronisasi database. Mohon selesaikan sesi belajar Anda sebelum waktu pemeliharaan dimulai.',
  scheduledStart: '',
  scheduledEnd: '',
  updatedAt: '',
  updatedBy: ''
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const MAINTENANCE_DOC_PATH = 'app_config/maintenance';

function normalizeMode(raw: unknown): MaintenanceMode {
  if (raw === 'scheduled' || raw === 'active' || raw === 'normal') {
    return raw;
  }
  return 'normal';
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function subscribeMaintenanceConfig(
  onUpdate: (config: MaintenanceConfig) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'app_config', 'maintenance');
  return onSnapshot(
    ref,
    snapshot => {
      if (!snapshot.exists()) {
        onUpdate(DEFAULT_MAINTENANCE_CONFIG);
        return;
      }
      const data = snapshot.data();
      onUpdate({
        mode: normalizeMode(data.mode),
        title: clampString(data.title, MAINTENANCE_LIMITS.TITLE_MAX) || DEFAULT_MAINTENANCE_CONFIG.title,
        message: clampString(data.message, MAINTENANCE_LIMITS.MESSAGE_MAX) || DEFAULT_MAINTENANCE_CONFIG.message,
        scheduledStart: clampString(data.scheduledStart, MAINTENANCE_LIMITS.DATETIME_MAX),
        scheduledEnd: clampString(data.scheduledEnd, MAINTENANCE_LIMITS.DATETIME_MAX),
        updatedAt: clampString(data.updatedAt, MAINTENANCE_LIMITS.DATETIME_MAX),
        updatedBy: clampString(data.updatedBy, MAINTENANCE_LIMITS.EMAIL_MAX)
      });
    },
    error => {
      if (onError) {
        onError(error);
      } else {
        console.warn('Gagal memantau status maintenance:', error);
      }
    }
  );
}

export async function saveMaintenanceConfig(input: {
  mode: MaintenanceMode;
  title: string;
  message: string;
  scheduledStart: string;
  scheduledEnd: string;
}): Promise<MaintenanceConfig> {
  const payload: MaintenanceConfig = {
    mode: normalizeMode(input.mode),
    title: clampString(input.title, MAINTENANCE_LIMITS.TITLE_MAX) || DEFAULT_MAINTENANCE_CONFIG.title,
    message: clampString(input.message, MAINTENANCE_LIMITS.MESSAGE_MAX) || DEFAULT_MAINTENANCE_CONFIG.message,
    scheduledStart: clampString(input.scheduledStart, MAINTENANCE_LIMITS.DATETIME_MAX),
    scheduledEnd: clampString(input.scheduledEnd, MAINTENANCE_LIMITS.DATETIME_MAX),
    updatedAt: new Date().toISOString().slice(0, MAINTENANCE_LIMITS.DATETIME_MAX),
    updatedBy: clampString(auth.currentUser?.email || '', MAINTENANCE_LIMITS.EMAIL_MAX)
  };

  try {
    await setDoc(doc(db, 'app_config', 'maintenance'), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MAINTENANCE_DOC_PATH);
  }
}

export function formatMaintenanceDateTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(ts));
}

export function formatCountdownLabel(targetIso: string, nowMs: number): string {
  if (!targetIso) return '';
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Dimulai sebentar lagi';

  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} hari`);
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} menit`);
  return `Dimulai dalam ${parts.join(' ')}`;
}

export function isoToDateTimeLocalInput(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function dateTimeLocalInputToIso(localVal: string): string {
  if (!localVal) return '';
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}
