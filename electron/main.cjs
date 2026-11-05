// Me2 desktop shell (Windows). Loads the Vite build from disk; all data stays in IndexedDB under the
// user's AppData folder, so it works fully offline.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const BACKUP_NAME = /^me2-backup-\d{4}-\d{2}-\d{2}\.json$/;

// Daily backup into Documents\Clover Cash Backup, keeping only the newest `keep` files.
ipcMain.handle('me2:save-backup', async (_e, name, text, keep) => {
  if (typeof name !== 'string' || !BACKUP_NAME.test(name) || typeof text !== 'string') throw new Error('bad backup');
  const dir = path.join(app.getPath('documents'), 'Clover Cash Backup');
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, name), text, 'utf8');
  const old = (await fs.promises.readdir(dir)).filter((n) => BACKUP_NAME.test(n)).sort();
  const n = Math.max(1, Number(keep) || 7);
  for (const f of old.slice(0, -n)) await fs.promises.unlink(path.join(dir, f)).catch(() => {});
  return dir;
});

// Renamed to Clover Cash: keep the data folder the Me2 builds used (%APPDATA%\Me2), so nothing is lost.
app.setPath('userData', path.join(app.getPath('appData'), 'Me2'));

// One window only: a second launch focuses the existing one.
if (!app.requestSingleInstanceLock()) app.quit();

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 440,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    backgroundColor: '#121212',
    title: 'Clover Cash',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      spellcheck: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.once('ready-to-show', () => win.show());

  // Never navigate away from the app; open any external link in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) e.preventDefault();
  });
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
