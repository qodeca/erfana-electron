const { ipcRenderer, contextBridge } = require('electron')
contextBridge.exposeInMainWorld('rec', { push: s => ipcRenderer.send('rec', s) })
