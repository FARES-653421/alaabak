import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, dialog, session, shell, utilityProcess } from 'electron';

const here = path.dirname(fileURLToPath(import.meta.url));
let settings = {};
try { settings = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8')); } catch { /* نسخة تطوير بدون قائمة منشورة */ }

let win, origin;
const key = crypto.randomBytes(32).toString('hex');

function startServer() {
  return new Promise((ok, no) => {
    const child = utilityProcess.fork(path.join(here, 'server.mjs'), [], {
      serviceName: 'Alaabak', execArgv: ['--disable-warning=ExperimentalWarning'],
      env: { ...process.env, DATA_DIR: path.join(app.getPath('userData'), 'data'), ALAABAK_DESKTOP: '1', ALAABAK_DESKTOP_KEY: key, CATALOG_URL: process.env.CATALOG_URL ?? settings.catalogUrl ?? '', NODE_ENV: 'desktop' },
    });
    child.once('message', (m) => ok(m.port));
    child.once('exit', (code) => { no(new Error(`exit ${code}`)); if (origin) app.quit(); });
  });
}
// أي رابط خارجي يفتح في متصفح الشخص، ومن نوع https فقط
const outside = (url) => { try { if (new URL(url).protocol === 'https:') shell.openExternal(url); } catch { /* رابط تالف */ } };

async function open() {
  const port = await startServer();
  origin = `http://127.0.0.1:${port}`;
  // المفتاح ينضاف لطلبات نافذتنا على خادمنا فقط
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${origin}/api/*`] }, (d, done) => done({ requestHeaders: { ...d.requestHeaders, ...(d.frame && d.frame === win?.webContents.mainFrame && { 'X-Alaabak-Key': key }) } }));
  session.defaultSession.setPermissionRequestHandler((_w, permission, done) => done(['fullscreen', 'pointerLock'].includes(permission)));
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 420, minHeight: 560, show: false, backgroundColor: '#0B0922', title: 'ألعابك', icon: path.join(here, '../public/icon-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== origin) { e.preventDefault(); outside(url); } });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  await win.loadURL(origin);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  Menu.setApplicationMenu(null);
  // Electron ما يعلن الجاهزية إلا بعد ما يخلص هذا الملف، فما ننتظرها هنا مباشرة
  app.whenReady().then(async () => {
  try { await open(); } catch (e) { dialog.showErrorBox('ألعابك', `ما قدر البرنامج يشتغل. أعد تشغيل الجهاز وجرّب مرة ثانية.\n\n${e.message}`); app.quit(); }
  if (app.isPackaged && settings.catalogUrl) {
    const { default: updater } = await import('electron-updater');
const up = updater.autoUpdater, look = () => up.checkForUpdates().catch(() => {});
    // التحديث يخلص تنزيله وصاحب البرنامج فاتحه، فنسأله بدل ما يحتار ليش ما تغيّر شيء
    up.once('update-downloaded', async (i) => {
      const { response } = await dialog.showMessageBox(...(win ? [win] : []), { type: 'info', title: 'ألعابك', message: `النسخة ${i.version} جاهزة`, detail: 'تتثبّت خلال ثواني، والبرنامج يرجع يفتح لحاله.', buttons: ['ثبّتها الحين', 'بعدين'], defaultId: 0, cancelId: 1, noLink: true });
      if (response === 0) up.quitAndInstall(true, true);
    });
    look(); setInterval(look, 3 * 3600000).unref();
  }
  });
}
