const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize-toggle'),
  closeWindow: () => ipcRenderer.send('window-close'),
  showNotification: (payload) => ipcRenderer.send('show-notification', payload),
  updateTraySummary: (summary) => ipcRenderer.send('update-tray-summary', summary),
  setLaunchOnBoot: (enabled) => ipcRenderer.send('set-launch-on-boot', Boolean(enabled)),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  restartAndInstallUpdate: () => ipcRenderer.send('restart-and-install-update'),
  onUpdateAvailable: (cb) => ipcRenderer.on('update-available', (_e, info) => cb(info)),
  onUpdateDownloaded: (cb) => ipcRenderer.on('update-downloaded', (_e, info) => cb(info)),
  startGoogleOAuth: (authUrl) => ipcRenderer.invoke('start-google-oauth', authUrl),
  onOAuthCallback: (cb) => ipcRenderer.on('oauth-callback', (_e, callbackUrl) => cb(callbackUrl))
});
