const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('path');

app.setAppUserModelId('com.markly.app');
app.setName('Markly');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let nextReminderSummary = null;

// Single instance lock so clicking desktop icon brings existing tray app to front
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function getIconPath() {
  return path.join(__dirname, 'build', 'icon.png');
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function buildTrayMenu() {
  const reminderLine = nextReminderSummary
    ? `Next: ${nextReminderSummary.time} — ${nextReminderSummary.title}`
    : 'Tidak ada reminder aktif';

  return Menu.buildFromTemplate([
    { label: 'Buka Markly', click: () => showMainWindow() },
    { label: reminderLine, enabled: false },
    { type: 'separator' },
    {
      label: 'Cek Update',
      click: () => {
        showMainWindow();
        if (app.isPackaged) {
          try {
            const { autoUpdater } = require('electron-updater');
            autoUpdater.checkForUpdatesAndNotify().catch(() => {});
          } catch (e) {}
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Keluar Markly',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
}

function createTray() {
  if (tray) return;
  try {
    const iconImg = nativeImage.createFromPath(getIconPath()).resize({ width: 16, height: 16 });
    tray = new Tray(iconImg);
    tray.setToolTip('Markly — Smart Task & Reminder Workspace');
    tray.setContextMenu(buildTrayMenu());
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
  } catch (err) {
    console.warn('[Tray] Failed to create tray icon:', err?.message || err);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 880,
    minHeight: 600,
    frame: false,
    title: 'Markly',
    backgroundColor: '#080c14',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false // Keep reminder timer accurate even when minimized to tray
    }
  });

  mainWindow.setMenuBarVisibility(false);
  if (typeof mainWindow.removeMenu === 'function') {
    mainWindow.removeMenu();
  }

  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));

  // Close button minimizes to System Tray so background reminders keep running
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (app.isPackaged) {
    setupAutoUpdater();
  }
}

function setupAutoUpdater() {
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('error', (err) => {
      console.warn('[AutoUpdater] Ignored:', err?.message || err);
    });
    autoUpdater.on('update-available', (info) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-available', info);
      }
    });
    autoUpdater.on('update-downloaded', (info) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-downloaded', info);
      }
    });

    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 4000);
  } catch (err) {
    console.warn('[AutoUpdater] Init failed:', err?.message || err);
  }
}

// Window Controls IPC
ipcMain.on('window-minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.on('window-maximize-toggle', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});

// Native Windows Notification IPC
ipcMain.on('show-notification', (_event, payload) => {
  try {
    if (!Notification.isSupported()) return;
    const notif = new Notification({
      title: (payload && payload.title) || 'Markly Reminder',
      body: (payload && payload.body) || 'Waktunya mengerjakan tugasmu!',
      icon: getIconPath(),
      silent: false
    });
    notif.on('click', () => {
      showMainWindow();
    });
    notif.show();
  } catch (err) {
    console.warn('[Notification] Failed:', err?.message || err);
  }
});

ipcMain.on('update-tray-summary', (_event, summary) => {
  nextReminderSummary = summary || null;
  if (tray) {
    tray.setContextMenu(buildTrayMenu());
    tray.setToolTip(
      summary
        ? `Markly • Next: ${summary.time} (${summary.title})`
        : 'Markly — Smart Task & Reminder Workspace'
    );
  }
});

ipcMain.on('set-launch-on-boot', (_event, enabled) => {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath
    });
  } catch (err) {
    console.warn('[Startup] Failed:', err?.message || err);
  }
});

ipcMain.handle('check-for-updates', async () => {
  if (!app.isPackaged) {
    return { handled: false };
  }
  try {
    const { autoUpdater } = require('electron-updater');
    const result = await autoUpdater.checkForUpdates();
    if (result && result.updateInfo) {
      return { handled: true, status: 'checked', message: `Cek selesai (versi terbaru: v${result.updateInfo.version}).` };
    }
    return { handled: true, status: 'up_to_date', message: 'Markly sudah versi terbaru.' };
  } catch (err) {
    return { handled: false, error: err?.message || String(err) };
  }
});

ipcMain.on('restart-and-install-update', () => {
  isQuitting = true;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.quitAndInstall(false, true);
  } catch (e) {
    app.relaunch();
    app.exit(0);
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.whenReady().then(() => {
  createTray();
  createMainWindow();
});

app.on('window-all-closed', (e) => {
  // Keep alive in System Tray on Windows unless user explicitly quits
  if (isQuitting) {
    app.quit();
  }
});

