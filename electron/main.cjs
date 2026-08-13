const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, Notification } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const devServerUrl = process.env.VITE_DEV_SERVER_URL;
const shutdownPath = path.join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'shutdown.exe'
);

let mainWindow = null;
let tray = null;
let quitting = false;
let tickTimer = null;
let wasWaiting = false;
let schedule = createEmptySchedule();

const GRACE_SECONDS = 30;

function createEmptySchedule() {
  return {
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
}

function stateFilePath() {
  return path.join(app.getPath('userData'), 'schedule-state.json');
}

function saveSchedule() {
  try {
    const file = stateFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(schedule), 'utf8');
  } catch (error) {
    console.error('Failed to save schedule state:', error);
  }
}

function restoreSchedule() {
  try {
    const file = stateFilePath();
    if (!fs.existsSync(file)) return;
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.active && saved.endsAt && saved.endsAt > Date.now() + 1000) {
      schedule = { ...createEmptySchedule(), ...saved };
      if (!schedule.triggerAt) {
        schedule.triggerAt = schedule.endsAt - (schedule.graceSeconds || GRACE_SECONDS) * 1000;
      }
      startTicker();
    } else {
      schedule = createEmptySchedule();
      saveSchedule();
    }
  } catch (error) {
    console.error('Failed to restore schedule state:', error);
  }
}

function runShutdownCommand(args) {
  return new Promise((resolve, reject) => {
    execFile(shutdownPath, args, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
      if (error) {
        const wrapped = new Error(stderr || error.message);
        wrapped.code = error.code;
        reject(wrapped);
        return;
      }
      resolve(stdout);
    });
  });
}

function isAlreadyScheduledError(error) {
  return Boolean(
    error &&
      (error.code === 1190 || String(error.message).includes('1190'))
  );
}

function buildState() {
  const now = Date.now();
  const waiting =
    schedule.active && schedule.triggerAt != null && now >= schedule.triggerAt;
  const remainingMs = schedule.active
    ? Math.max(0, (waiting ? schedule.endsAt : schedule.triggerAt) - now)
    : 0;
  return { ...schedule, waiting, remainingMs };
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:state', buildState());
  }
  refreshTrayMenu();
}

function startTicker() {
  if (tickTimer) return;
  wasWaiting = false;
  tickTimer = setInterval(() => {
    if (!schedule.active) return;
    const waitingNow =
      schedule.triggerAt != null && Date.now() >= schedule.triggerAt;
    if (waitingNow && !wasWaiting) notifyConfirmNeeded();
    wasWaiting = waitingNow;
    broadcastState();
  }, 1000);
}

function stopTicker() {
  wasWaiting = false;
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function parsePlan(payload) {
  const action = payload && payload.action === 'restart' ? 'restart' : 'shutdown';
  let seconds = 0;
  let sourceLabel = '';

  if (payload && payload.mode === 'time') {
    const target = Number(payload.targetTime);
    if (!Number.isFinite(target)) {
      throw new Error('时间格式无效');
    }
    const deltaSeconds = Math.ceil((target - Date.now()) / 1000);
    if (deltaSeconds < 10) {
      throw new Error('定时时间需要晚于当前时间至少 10 秒');
    }
    if (deltaSeconds > 30 * 24 * 3600) {
      throw new Error('定时时间不能超过 30 天');
    }
    seconds = deltaSeconds;
    sourceLabel = new Date(target).toLocaleString('zh-CN', { hour12: false });
  } else {
    const minutes = Number(payload && payload.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 30 * 24 * 60) {
      throw new Error('倒计时分钟数需要在 1 到 43200 之间');
    }
    seconds = minutes * 60;
    sourceLabel = `${minutes} 分钟`;
  }

  return { action, seconds, sourceLabel };
}

async function cancelWindowsSchedule() {
  await runShutdownCommand(['/a']).catch(() => {});
}

async function scheduleShutdown(payload) {
  const plan = parsePlan(payload);
  if (schedule.active) {
    await cancelWindowsSchedule();
  }
  const flag = plan.action === 'restart' ? '/r' : '/s';
  try {
    await runShutdownCommand([flag, '/t', String(plan.seconds + GRACE_SECONDS)]);
  } catch (error) {
    if (!isAlreadyScheduledError(error)) throw error;
    await cancelWindowsSchedule();
    await runShutdownCommand([flag, '/t', String(plan.seconds + GRACE_SECONDS)]);
  }
  const now = Date.now();
  schedule = {
    active: true,
    action: plan.action,
    endsAt: now + (plan.seconds + GRACE_SECONDS) * 1000,
    triggerAt: now + plan.seconds * 1000,
    durationMs: plan.seconds * 1000,
    graceSeconds: GRACE_SECONDS,
    remainingMs: plan.seconds * 1000,
    waiting: false,
    sourceLabel: plan.sourceLabel,
    lastError: ''
  };
  saveSchedule();
  startTicker();
  broadcastState();
}

async function cancelSchedule() {
  await cancelWindowsSchedule();
  schedule = createEmptySchedule();
  stopTicker();
  saveSchedule();
  broadcastState();
}

function showWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function notifyConfirmNeeded() {
  if (mainWindow) showWindow();
  if (Notification.isSupported()) {
    const actionLabel = schedule.action === 'restart' ? '重启' : '关机';
    const notification = new Notification({
      title: '自动关机提醒',
      body: `已到时间，即将${actionLabel}。如需取消，请打开应用点击取消。`
    });
    notification.on('click', showWindow);
    notification.show();
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 760,
    minHeight: 600,
    title: '自动关机',
    backgroundColor: '#0e1114',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function createTrayIcon() {
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  const cx = 7.5;
  const cy = 8.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const radius = Math.sqrt(dx * dx + dy * dy);
      const inRing = radius >= 3.6 && radius <= 5.6;
      const inStem = (x === 7 || x === 8) && y >= 2 && y <= 8;
      const inCap = y === 2 && x >= 7 && x <= 8;
      if (inRing || inStem || inCap) {
        const offset = (y * size + x) * 4;
        buffer[offset] = 191;
        buffer[offset + 1] = 212;
        buffer[offset + 2] = 45;
        buffer[offset + 3] = 255;
      }
    }
  }

  return nativeImage.createFromBitmap(buffer, { width: size, height: size });
}

function refreshTrayMenu() {
  if (!tray) return;
  const state = buildState();
  const statusLabel = state.active
    ? state.waiting
      ? `已到时间，等待确认 ${formatRemaining(state.remainingMs)}`
      : `剩余 ${formatRemaining(state.remainingMs)}`
    : '未设置定时';

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开主界面', click: showWindow },
      { type: 'separator' },
      { label: statusLabel, enabled: false },
      {
        label: '取消定时',
        enabled: state.active,
        click: () => {
          cancelSchedule().catch((error) => {
            console.error('Failed to cancel from tray:', error);
          });
        }
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          quitting = true;
          app.quit();
        }
      }
    ])
  );
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('自动关机');
  tray.on('click', showWindow);
  refreshTrayMenu();
}

function formatRemaining(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-state', () => buildState());
  ipcMain.handle('app:schedule', async (_event, payload) => {
    try {
      await scheduleShutdown(payload);
      return { ok: true };
    } catch (error) {
      schedule.lastError = error.message;
      broadcastState();
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('app:cancel', async () => {
    try {
      await cancelSchedule();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('app:quit', () => {
    quitting = true;
    app.quit();
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  restoreSchedule();
  createWindow();
  createTray();
  if (schedule.active && buildState().waiting) notifyConfirmNeeded();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  // Keep the tray process alive on Windows; the shutdown schedule stays active.
});

app.on('before-quit', () => {
  quitting = true;
  stopTicker();
});
