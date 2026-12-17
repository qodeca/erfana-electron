// Probe: how far behind the content does an outline drawn OUTSIDE the page's DOM sit while the page
// is compositor-scrolled? Modes:
//   engine      - Overlay.highlightNode (drawn by Blink's inspector overlay layer, no DOM node)
//   poll        - host <div> over a <webview>, moved from back-to-back DOM.getContentQuads reads
//   screencast  - host <div> moved from Page.screencastFrame metadata.scrollOffsetY (compositor value)
//   none        - no overlay (baseline: checks that the scan sees an unlagged box)
// Usage: Electron . --mode=engine --busy=0 --out=file.json
const { app, BrowserWindow, ipcMain, screen } = require('electron')
const path = require('path'), fs = require('fs')
const arg = (k, d) => { const a = process.argv.find(s => s.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d }
const MODE = arg('mode', 'engine'), BUSY = Number(arg('busy', '0')), OUT = arg('out', 'result.json')
const CAP = arg('cap', 'page')
const SPEED = Number(arg('speed', '800')), DIST = Number(arg('dist', '1600'))
const WV = { left: 40, top: 40, w: 700, h: 560 }
const BOX = { left: 100, top: 900, w: 300, h: 150 } // document coords inside guest
const guestHtml = `<!doctype html><html><body style="margin:0;background:#fff;height:6000px">
<div id="box" style="position:absolute;left:${BOX.left}px;top:${BOX.top}px;width:${BOX.w}px;height:${BOX.h}px;background:#ff0000"></div>
<script>const B=${BUSY}; if(B>0){ setInterval(()=>{const t=performance.now(); while(performance.now()-t<B){} }, 5) }</script>
</body></html>`
const guestUrl = 'data:text/html;base64,' + Buffer.from(guestHtml).toString('base64')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ x: 60, y: 60, width: 800, height: 680, show: false, backgroundColor: '#ffffff',
    webPreferences: { webviewTag: true, sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'preload.js') } })
  let guest
  win.webContents.on('did-attach-webview', (_e, wc) => { guest = wc })
  await win.loadFile(path.join(__dirname, 'host.html'), { query: { src: guestUrl, l: WV.left, t: WV.top, w: WV.w, h: WV.h, bw: BOX.w, bh: BOX.h } })
  win.showInactive()
  while (!guest) await new Promise(r => setTimeout(r, 20))
  while (guest.isLoading()) await new Promise(r => setTimeout(r, 20))
  await new Promise(r => setTimeout(r, 800))
  const dbg = guest.debugger; dbg.attach('1.3')
  const send = (m, p) => dbg.sendCommand(m, p || {})
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#box' })
  const place = (x, y) => win.webContents.send('ov', { x: WV.left + x, y: WV.top + y })
  let running = true, updates = 0
  if (MODE === 'engine') {
    await send('Overlay.enable')
    await send('Overlay.highlightNode', { nodeId, highlightConfig: { contentColor: { r: 0, g: 0, b: 255, a: 1 }, showInfo: false } })
  } else if (MODE === 'poll') {
    ;(async () => { while (running) { try { const { quads } = await send('DOM.getContentQuads', { nodeId }); const q = quads[0]; place(q[0], q[1]); updates++ } catch {} } })()
  } else if (MODE === 'screencast') {
    await send('Page.enable')
    dbg.on('message', (_e, m, p) => { if (m === 'Page.screencastFrame') { send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}); place(BOX.left - p.metadata.scrollOffsetX, BOX.top - p.metadata.scrollOffsetY); updates++ } })
    await send('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 160, maxHeight: 128, everyNthFrame: 1 })
  }
  if (MODE === 'poll' || MODE === 'screencast') { await new Promise(r => setTimeout(r, 300)) } else { win.webContents.send('ov', null) }
  // Start the scroll gesture (goes through the browser's synthetic gesture path -> compositor-thread scroll).
  let rec, recSamples = []
  if (CAP === 'stream') {
    ipcMain.on('rec', (_e, x) => recSamples.push(x))
    rec = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'rec-preload.js') } })
    await rec.loadFile(path.join(__dirname, 'rec.html'), { query: { id: win.getMediaSourceId(), x: WV.left + BOX.left + BOX.w / 2, y0: WV.top, y1: WV.top + WV.h } })
    await new Promise(r => setTimeout(r, 1500))
  }
  const t0 = Date.now()
  const gesture = send('Input.synthesizeScrollGesture', { x: 600, y: 300, yDistance: -DIST, speed: SPEED, preventFling: true, gestureSourceType: 'mouse' })
  let done = false; gesture.then(() => { done = true }, e => { done = true; console.error('gesture', e.message) })
  const dpr = screen.getPrimaryDisplay().scaleFactor, hz = screen.getPrimaryDisplay().displayFrequency
  const samples = []
  if (CAP === 'stream') { await gesture.catch(() => {}); await new Promise(r => setTimeout(r, 500)); samples.push(...recSamples) }
  while (CAP !== 'stream' && (!done || samples.length < 3)) {
    let img
    if (CAP === 'screen') {
      const id = win.getMediaSourceId().split(':')[1], f = require('os').tmpdir() + '/ccs-probe-' + process.pid + '.png'
      await new Promise(r => require('child_process').execFile('/usr/sbin/screencapture', ['-x', '-o', '-l' + id, f], r))
      const full = require('electron').nativeImage.createFromPath(f), sz = full.getSize()
      img = full.crop({ x: 0, y: sz.height - 680, width: 800, height: 680 })
    } else img = await win.webContents.capturePage()
    const t = Date.now() - t0
    const { width, height } = img.getSize(); const bmp = img.toBitmap(); if (width !== 800 || height !== 680) console.error('size', width, height) // BGRA
    const col = Math.round((WV.left + BOX.left + BOX.w / 2) * (bmp.length / 4 / height / width) * 1) // x in px
    const x = Math.round((WV.left + BOX.left + BOX.w / 2) * width / 800)
    let redTop = -1, redN = 0, blueTop = -1, blueN = 0
    for (let y = Math.round(WV.top * height / 680); y < Math.round((WV.top + WV.h) * height / 680); y++) {
      const i = (y * width + x) * 4, b = bmp[i], g = bmp[i + 1], r = bmp[i + 2]
      if (r > 200 && g < 60 && b < 60) { redN++; if (redTop < 0) redTop = y }
      else if (b > 200 && r < 60 && g < 60) { blueN++; if (blueTop < 0) blueTop = y }
    }
    samples.push({ t, redTop, redN, blueTop, blueN })
    if (Date.now() - t0 > 20000) break
  }
  running = false
  const final = await guest.executeJavaScript('window.scrollY')
  fs.writeFileSync(OUT, JSON.stringify({ mode: MODE, busy: BUSY, speed: SPEED, dist: DIST, dpr, hz, updates, finalScrollY: final, versions: process.versions.electron + '/' + process.versions.chrome, samples }, null, 1))
  process.exit(0)
})
