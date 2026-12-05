import type { Election, ElectionStatus } from './types';

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export const formatDateTime = (unix: number) =>
  new Date(unix * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}

export const percent = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : 0);

/** Status recomputed against the viewer's clock, so it flips the second a window opens or closes. */
export function statusAt(e: Pick<Election, 'startTime' | 'endTime'>, nowSeconds: number): ElectionStatus {
  if (nowSeconds < e.startTime) return 'upcoming';
  if (nowSeconds < e.endTime) return 'active';
  return 'ended';
}

export const STATUS_LABEL: Record<ElectionStatus, string> = {
  active: 'Open',
  upcoming: 'Upcoming',
  ended: 'Closed',
};

/** Value for an <input type="datetime-local"> in the viewer's time zone. */
export function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
