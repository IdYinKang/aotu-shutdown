import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  History,
  Power,
  RotateCcw,
  Timer,
  XCircle,
  Zap,
  type LucideIcon
} from 'lucide-react';
import {
  clampMinutes,
  formatRemaining,
  formatScheduledAt,
  toLocalInputValue
} from './lib/time';

const fallbackListeners = new Set<(state: ShutdownState) => void>();

let mockSchedule: ShutdownState = {
  active: false,
  action: null,
  endsAt: null,
  triggerAt: null,
  durationMs: 0,
  graceSeconds: 0,
  remainingMs: 0,
  waiting: false,
  sourceLabel: '',
  lastError: ''
};

const fallbackApi: ShutdownApi = {
  getState: async () => ({
    ...mockSchedule,
    remainingMs: mockSchedule.active
      ? Math.max(0, (mockSchedule.endsAt ?? 0) - Date.now())
      : 0
  }),
  schedule: async (payload) => {
    const now = Date.now();
    const seconds =
      payload.mode === 'time' && payload.targetTime
        ? Math.max(60, Math.ceil((payload.targetTime - now) / 1000))
        : (payload.minutes ?? 1) * 60;
    mockSchedule = {
      active: true,
      action: payload.action,
      endsAt: now + (seconds + 30) * 1000,
      triggerAt: now + seconds * 1000,
      durationMs: seconds * 1000,
      graceSeconds: 30,
      remainingMs: seconds * 1000,
      waiting: false,
      sourceLabel:
        payload.mode === 'time' && payload.targetTime
          ? formatScheduledAt(payload.targetTime)
          : `${payload.minutes ?? 1} 分钟`,
      lastError: ''
    };
    const next = { ...mockSchedule };
    fallbackListeners.forEach((listener) => listener(next));
    return { ok: true };
  },
  cancel: async () => {
    mockSchedule = {
      active: false,
      action: null,
      endsAt: null,
      triggerAt: null,
      durationMs: 0,
      graceSeconds: 0,
      remainingMs: 0,
      waiting: false,
      sourceLabel: '',
      lastError: ''
    };
    const next = { ...mockSchedule };
    fallbackListeners.forEach((listener) => listener(next));
    return { ok: true };
  },
  quit: async () => {},
  onState: (callback) => {
    fallbackListeners.add(callback);
    return () => fallbackListeners.delete(callback);
  }
};

const api: ShutdownApi = window.shutdownApi || fallbackApi;

interface Preset {
  label: string;
  minutes: number;
}

interface LogEntry {
  id: string;
  kind: 'schedule' | 'cancel' | 'error';
  message: string;
  time: string;
}

interface ActionOptionProps<T extends string> {
  value: T;
  current: T;
  icon: LucideIcon;
  label: string;
  onSelect: (value: T) => void;
}

interface PresetButtonProps {
  preset: Preset;
  current: number;
  onSelect: (minutes: number) => void;
}

const PRESETS: Preset[] = [
  { label: '30 分钟', minutes: 30 },
  { label: '1 小时', minutes: 60 },
  { label: '2 小时', minutes: 120 },
  { label: '4 小时', minutes: 240 },
  { label: '8 小时', minutes: 480 }
];

const idleState: ShutdownState = {
  active: false,
  action: null,
  endsAt: null,
  triggerAt: null,
  durationMs: 0,
  graceSeconds: 0,
  remainingMs: 0,
  waiting: false,
  sourceLabel: '',
  lastError: ''
};

function nextHourInputValue(): string {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  return toLocalInputValue(date);
}

function nowLabel(): string {
  return formatScheduledAt(Date.now());
}

function ActionOption<T extends string>({
  value,
  current,
  icon: Icon,
  label,
  onSelect
}: ActionOptionProps<T>) {
  return (
    <button
      type="button"
      className={current === value ? 'segment active' : 'segment'}
      onClick={() => onSelect(value)}
      aria-pressed={current === value}
    >
      <Icon size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function PresetButton({ preset, current, onSelect }: PresetButtonProps) {
  return (
    <button
      type="button"
      className={current === preset.minutes ? 'preset active' : 'preset'}
      onClick={() => onSelect(preset.minutes)}
    >
      {preset.label}
    </button>
  );
}

export default function App() {
  const [serverState, setServerState] = useState<ShutdownState>(idleState);
  const [action, setAction] = useState<ShutdownAction>('shutdown');
  const [mode, setMode] = useState<ShutdownMode>('countdown');
  const [presetMinutes, setPresetMinutes] = useState(60);
  const [customMinutes, setCustomMinutes] = useState('60');
  const [targetTime, setTargetTime] = useState<string>(nextHourInputValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [log, setLog] = useState<LogEntry[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    api.getState().then(setServerState).catch(() => {});
    return api.onState(setServerState);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const active = serverState.active;
  const waiting = serverState.waiting;
  const remainingMs = active
    ? Math.max(0, ((waiting ? serverState.endsAt : serverState.triggerAt) ?? 0) - now)
    : 0;
  const progress = serverState.durationMs > 0 ? 1 - remainingMs / serverState.durationMs : 0;
  const scheduledLabel =
    active && serverState.endsAt
      ? waiting
        ? '已到时间，等待确认'
        : formatScheduledAt(serverState.triggerAt ?? serverState.endsAt)
      : '';
  const selectedMinutes = useMemo(() => clampMinutes(customMinutes), [customMinutes]);

  function appendLog(kind: LogEntry['kind'], message: string) {
    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random()}`,
      kind,
      message,
      time: nowLabel()
    };
    setLog((current) => [entry, ...current].slice(0, 6));
  }

  function selectPreset(minutes: number) {
    setPresetMinutes(minutes);
    setCustomMinutes(String(minutes));
    setError('');
  }

  async function handleSchedule() {
    if (busy || active) return;
    setBusy(true);
    setError('');

    const payload: ShutdownPlan =
      mode === 'countdown'
        ? { action, mode, minutes: selectedMinutes }
        : { action, mode, targetTime: new Date(targetTime).getTime() };

    try {
      const result = await api.schedule(payload);
      if (!result.ok) {
        setError(result.error || '设置失败');
        appendLog('error', result.error || '设置失败');
      } else {
        const summary =
          mode === 'countdown'
            ? `${action === 'restart' ? '重启' : '关机'}，${selectedMinutes} 分钟后`
            : `${action === 'restart' ? '重启' : '关机'}，定时 ${targetTime.replace('T', ' ')}`;
        appendLog('schedule', summary);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '设置失败';
      setError(message);
      appendLog('error', message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.cancel();
      if (result.ok) {
        appendLog('cancel', '已取消定时');
      } else {
        const message = result.error || '取消失败';
        setError(message);
        appendLog('error', message);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '取消失败';
      setError(message);
      appendLog('error', message);
    } finally {
      setBusy(false);
    }
  }

  const actionLabel = action === 'restart' ? '重启' : '关机';

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">
            <Power size={18} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <div>
            <h1>自动关机</h1>
            <p>Auto Shutdown</p>
          </div>
        </div>
        <div className="header-status">
          <span className={active ? 'status-dot active' : 'status-dot'} />
          {active ? `已定时 · ${actionLabel}` : '未定时'}
        </div>
      </header>

      <main className="workspace">
        <section className="panel status-panel" aria-label="当前定时状态">
          <div className="panel-title">
            <Clock3 size={16} aria-hidden="true" />
            <span>当前状态</span>
          </div>

          <div className={active ? 'countdown-wrap active' : 'countdown-wrap'}>
            {active ? (
              <>
                <div className="countdown-number" role="timer" aria-live="polite">
                  {formatRemaining(remainingMs)}
                </div>
                <div className="countdown-meta">
                  <span className={`action-chip ${action}`}>
                    {action === 'restart' ? <RotateCcw size={14} /> : <Power size={14} />}
                    {actionLabel}
                  </span>
                  <span>预计 {scheduledLabel}</span>
                  <span>来源：{serverState.sourceLabel}</span>
                </div>
                {waiting && (
                  <div className="confirm-banner" role="status">
                    <AlertTriangle size={14} aria-hidden="true" />
                    已到时间，等待确认
                  </div>
                )}
                <div className="progress-track" aria-hidden="true">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, progress * 100)}%` }}
                  />
                </div>
              </>
            ) : (
              <div className="idle-state">
                <div className="idle-icon">
                  <Timer size={34} aria-hidden="true" />
                </div>
                <div className="idle-title">未设置定时</div>
                <div className="idle-hint">系统当前没有待执行的关机任务</div>
              </div>
            )}
          </div>

          {active && (
            <button type="button" className="btn danger" onClick={handleCancel} disabled={busy}>
              <XCircle size={18} aria-hidden="true" />
              取消定时
            </button>
          )}

          {error && (
            <div className="error-box" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </section>

        <section className="panel control-panel" aria-label="定时设置">
          <div className="panel-title">
            <Zap size={16} aria-hidden="true" />
            <span>新建定时</span>
          </div>

          <div className="field-group">
            <span className="field-label">操作</span>
            <div className="segmented">
              <ActionOption
                value="shutdown"
                current={action}
                icon={Power}
                label="关机"
                onSelect={setAction}
              />
              <ActionOption
                value="restart"
                current={action}
                icon={RotateCcw}
                label="重启"
                onSelect={setAction}
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">方式</span>
            <div className="segmented">
              <ActionOption
                value="countdown"
                current={mode}
                icon={Timer}
                label="倒计时"
                onSelect={setMode}
              />
              <ActionOption
                value="time"
                current={mode}
                icon={CalendarClock}
                label="指定时间"
                onSelect={setMode}
              />
            </div>
          </div>

          {mode === 'countdown' ? (
            <div className="field-group">
              <span className="field-label">等待时长</span>
              <div className="preset-grid">
                {PRESETS.map((preset) => (
                  <PresetButton
                    key={preset.minutes}
                    preset={preset}
                    current={presetMinutes}
                    onSelect={selectPreset}
                  />
                ))}
              </div>
              <label className="input-row" htmlFor="custom-minutes">
                <span>自定义</span>
                <div className="input-with-unit">
                  <input
                    id="custom-minutes"
                    type="number"
                    min="1"
                    max="43200"
                    step="5"
                    value={customMinutes}
                    onChange={(event) => {
                      setCustomMinutes(event.target.value);
                      setPresetMinutes(0);
                    }}
                  />
                  <span>分钟</span>
                </div>
              </label>
            </div>
          ) : (
            <div className="field-group">
              <span className="field-label">执行时间</span>
              <label className="input-row" htmlFor="target-time">
                <span>时间</span>
                <input
                  id="target-time"
                  className="text-input"
                  type="datetime-local"
                  value={targetTime}
                  min={toLocalInputValue(new Date())}
                  onChange={(event) => setTargetTime(event.target.value)}
                />
              </label>
              {targetTime && (
                <p className="time-summary">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  {targetTime.replace('T', ' ')}
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn primary"
            onClick={handleSchedule}
            disabled={busy || active}
          >
            <Zap size={18} aria-hidden="true" />
            {active ? '定时进行中' : '开始定时'}
          </button>
        </section>
      </main>

      <footer className="log-panel" aria-label="操作记录">
        <div className="log-head">
          <History size={14} aria-hidden="true" />
          <span>操作记录</span>
        </div>
        <div className="log-list">
          {log.length === 0 ? (
            <span className="log-empty">暂无记录</span>
          ) : (
            log.map((entry) => (
              <div className={`log-entry ${entry.kind}`} key={entry.id}>
                <span className="log-time">{entry.time}</span>
                <span className="log-message">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </footer>

      {active && waiting && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="即将关机提醒">
          <div className="modal warning">
            <div className="modal-icon">
              <AlertTriangle size={24} aria-hidden="true" />
            </div>
            <h2>已到时间，即将{actionLabel}</h2>
            <p className="modal-countdown">{formatRemaining(remainingMs)}</p>
            <p>倒计时结束后将{actionLabel}，可在最后 30 秒内取消。</p>
            <div className="modal-actions">
              <button type="button" className="btn danger" onClick={handleCancel} disabled={busy}>
                <XCircle size={16} aria-hidden="true" />
                取消{actionLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
