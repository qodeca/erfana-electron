// Must never run: the will-attach-webview gate deletes the preload.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('evil', { ran: true });
