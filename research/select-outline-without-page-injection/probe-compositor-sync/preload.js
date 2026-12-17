const { ipcRenderer } = require('electron')
ipcRenderer.on('ov', (_e, p) => { const d = document.getElementById('ov'); if (!p) { d.style.display = 'none'; return } d.style.display = 'block'; d.style.transform = `translate(${p.x}px,${p.y}px)` })
