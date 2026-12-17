// Host preload (sandboxed). Minimal bridge, like Erfana's.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('probe', {
  bounds: (r) => ipcRenderer.send('probe:bounds', r),
  note: (m) => ipcRenderer.send('probe:note', m)
});
