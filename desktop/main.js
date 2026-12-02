/**
 * AR TV Player v1.5 — Windows Desktop Main Process (Electron)
 * - Direct Router-to-Server IPTV HTTP streaming with CORS bypass
 * - Hardware MAC address derivation for license activation
 * - Fullscreen TV/Cinema mode (F11) & Escape back navigation
 */

const { app, BrowserWindow, session } = require('electron');
const path = require('path');

function createMainWindow() {
  // السماح بالاتصال المباشر بكل سيرفرات IPTV (HTTP/HTTPS) بدون حظر CORS
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    delete headers['access-control-allow-origin'];
    delete headers['Access-Control-Allow-Origin'];
    headers['Access-Control-Allow-Origin'] = ['*'];
    headers['Access-Control-Allow-Headers'] = ['*'];
    headers['Access-Control-Allow-Methods'] = ['GET, POST, OPTIONS'];
    callback({ responseHeaders: headers });
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#070914',
    title: 'AR TV Player — مشغل البث الفاخر',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: false,
      nodeIntegration: false,
      webSecurity: false,
      allowRunningInsecureContent: true,
    },
  });

  win.loadFile(path.join(__dirname, 'web-dist', 'index.html'));
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
