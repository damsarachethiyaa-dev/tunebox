/** The only things the page can ask of the Windows app, and hear from it */
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (run) => {
  const heard = (_event, value) => run(value);
  ipcRenderer.on(channel, heard);
  return () => ipcRenderer.removeListener(channel, heard);
};
contextBridge.exposeInMainWorld('tuneboxDesktop', {
  ready: () => ipcRenderer.send('ready'),
  tell: (status) => ipcRenderer.send('status', status),
  open: () => ipcRenderer.send('open'),
  onCommand: listen('command'),
  onMini: listen('mini'),
});
