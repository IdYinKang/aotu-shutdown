/// <reference types="vite/client" />

declare module '*.less';
declare module '*.module.less';

type ShutdownAction = 'shutdown' | 'restart';
type ShutdownMode = 'countdown' | 'time';

interface ShutdownState {
  active: boolean;
  action: ShutdownAction | null;
  endsAt: number | null;
  triggerAt: number | null;
  durationMs: number;
  graceSeconds: number;
  remainingMs: number;
  waiting: boolean;
  sourceLabel: string;
  lastError: string;
}

interface ShutdownPlan {
  action: ShutdownAction;
  mode: ShutdownMode;
  minutes?: number;
  targetTime?: number;
}

interface ShutdownApi {
  getState: () => Promise<ShutdownState>;
  schedule: (payload: ShutdownPlan) => Promise<{ ok: boolean; error?: string }>;
  cancel: () => Promise<{ ok: boolean; error?: string }>;
  quit: () => Promise<void>;
  onState: (callback: (state: ShutdownState) => void) => () => void;
}

interface Window {
  shutdownApi: ShutdownApi;
}
