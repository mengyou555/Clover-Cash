// The only things the page may ask the desktop shell for: saving the daily backup file.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('me2Desktop', {
  saveBackup: (name, text, keep) => ipcRenderer.invoke('me2:save-backup', name, text, keep),
});
