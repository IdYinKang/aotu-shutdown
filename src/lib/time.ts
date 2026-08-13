const pad = (value: number): string => String(value).padStart(2, '0');

export function clampMinutes(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(30 * 24 * 60, Math.max(1, Math.round(parsed)));
}

export function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatScheduledAt(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(Number(ms))) return '--';
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function secondsUntil(ms: number): number {
  return Math.max(0, Math.ceil((Number(ms) - Date.now()) / 1000));
}

export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
