// Select-outline probe: CDP Overlay highlight on a WebContentsView and on a <webview> guest.
// Run: <electron> main.js --host=view|webview --tool=so|node|nodeinfo|cq_node|so_rect --scroll=wheel|script|gesture [--os=1]
const { app, BrowserWindow, WebContentsView, screen } = require('electron')
const path = require('path'), fs = require('fs'), { execFile } = require('child_process')
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d }
const HOST = arg('host', 'view'), TOOL = arg('tool', 'so'), SCROLL = arg('scroll', 'wheel'), OS = arg('os', '0') === '1'
const SHOTS = path.join(__dirname, '..', 'probe-shots'); const TAG = `${HOST}-${TOOL}-${SCROLL}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const PAGE = 'file://' + path.join(__dirname, 'page.html')
const isBlue = (r, g, b) => b > 180 && r < 80 && g < 80, isGreen = (r, g, b) => g > 180 && r < 170 && b < 170 && g - r > 60 && g - b > 60
const isMag = (r, g, b) => r > 180 && g < 110 && b > 180
// Scan one pixel column; return first row matching each colour (-1 = absent). BGRA bitmap.
function scan(img, xCss, scale) {
  const { width, height } = img.getSize(), bm = img.toBitmap(), x = Math.round(xCss * scale)
  const out = { blue: -1, green: -1, mag: -1, greenPx: 0, magPx: 0 }
  const x0 = Math.round(290 * scale), x1 = Math.min(width - 1, Math.round(510 * scale))
  for (let y = 0; y < height; y++) {
    let hb = false, hg = false, hm = false
    for (let xx = x0; xx <= x1; xx++) { const i = (y * width + xx) * 4, b = bm[i], g = bm[i + 1], r = bm[i + 2]
      if (isBlue(r, g, b)) hb = true; if (isGreen(r, g, b)) { hg = true; out.greenPx++ } if (isMag(r, g, b)) { hm = true; out.magPx++ } }
    if (out.blue < 0 && hb) out.blue = y; if (out.green < 0 && hg) out.green = y; if (out.mag < 0 && hm) out.mag = y
  }
  // whole-image counts for magenta/green (bubble-like marks may sit off the column)
  let G = 0, M = 0; for (let i = 0; i < bm.length; i += 16) { const b = bm[i], g = bm[i + 1], r = bm[i + 2]; if (isGreen(r, g, b)) G++; if (isMag(r, g, b)) M++ }
  out.greenAll = G * 4; out.magAll = M * 4
  for (const k of ['blue', 'green', 'mag']) if (out[k] >= 0) out[k] = +(out[k] / scale).toFixed(1)
  return out
}
app.commandLine.appendSwitch('force-color-profile', 'srgb')
const log = (...a) => console.log('STEP', ...a)
app.whenReady().then(async () => {
  const disp = screen.getPrimaryDisplay(), scale = disp.scaleFactor
  const win = new BrowserWindow({ x: 40, y: 40, width: 800, height: 600, useContentSize: true, show: true, webPreferences: { webviewTag: true } })
  let page
  if (HOST === 'view') {
    await win.loadURL('data:text/html,<body style="background:%23ccc"></body>')
    const v = new WebContentsView(); win.contentView.addChildView(v); v.setBounds({ x: 0, y: 0, width: 800, height: 600 })
    await v.webContents.loadURL(PAGE); page = v.webContents
  } else {
    const att = new Promise(r => win.webContents.once('did-attach-webview', (_e, wc) => r(wc)))
    await win.loadFile(path.join(__dirname, 'host.html'))
    await win.webContents.executeJavaScript(`document.getElementById('wv').src=${JSON.stringify(PAGE)};1`)
    page = await att; await new Promise(r => page.isLoading() ? page.once('did-finish-load', r) : r())
  }
  await sleep(400)
  const d = page.debugger; d.attach('1.3'); const s = (m, p) => d.sendCommand(m, p || {})
  const snap = () => page.executeJavaScript('__snap()')
  await page.executeJavaScript('scrollTo(0,400);1'); await sleep(200)
  const before = await snap()
  await s('DOM.enable'); await s('Overlay.enable')
  const { root } = await s('DOM.getDocument'); const { nodeId } = await s('DOM.querySelector', { nodeId: root.nodeId, selector: '#box' })
  const G = { r: 0, g: 255, b: 0, a: 1 }, M = { r: 255, g: 0, b: 255, a: 1 }
  const drawBubbleRect = async (boxTop) => s('Overlay.highlightRect', { x: 470, y: Math.round(boxTop) - 30, width: 26, height: 20, color: M, outlineColor: M })
  async function draw() {
    if (TOOL === 'so' || TOOL === 'so_rect') await s('Overlay.highlightSourceOrder', { nodeId, sourceOrderConfig: { parentOutlineColor: G, childOutlineColor: { r: 0, g: 0, b: 0, a: 0 } } })
    if (TOOL === 'so_rect') await drawBubbleRect((await snap()).boxTop)
    if (TOOL === 'node') await s('Overlay.highlightNode', { nodeId, highlightConfig: { contentColor: G } })
    if (TOOL === 'nodeinfo') await s('Overlay.highlightNode', { nodeId, highlightConfig: { contentColor: G, showInfo: true, showStyles: false } })
    if (TOOL === 'cq_node') {
      await s('Overlay.setShowContainerQueryOverlays', { containerQueryHighlightConfigs: [{ nodeId, containerQueryContainerHighlightConfig: { containerBorder: { color: M } } }] })
      await s('Overlay.highlightNode', { nodeId, highlightConfig: { contentColor: G, showInfo: true } })
    }
  }
  await draw(); await sleep(300)
  // capture sources
  const capPage = () => page.capturePage()
  const capHost = () => win.webContents.capturePage() // <webview>: host frame incl. guest surface
  let winId = null; try { winId = win.getMediaSourceId().split(':')[1] } catch {}
  const capOS = (file) => new Promise(r => execFile('/usr/sbin/screencapture', ['-x', '-o', '-l' + winId, file], () => r(file)))
  const rest = await capPage(); fs.writeFileSync(path.join(SHOTS, TAG + '-rest.png'), rest.toPNG())
  const restScan = scan(rest, 400, scale)
  const baseline = restScan.green >= 0 && restScan.blue >= 0 ? +(restScan.green - restScan.blue).toFixed(1) : null
  // scroll driver: 50 steps of 10 px (~60 fps)
  const scrollDriver = async (kind) => {
    if (kind === 'os') { // long oscillating wheel scroll so slow OS captures land mid-scroll: 6 cycles of 25 down + 25 up, 10 px / 16 ms
      for (let c = 0; c < 6; c++) for (let i = 0; i < 50; i++) { page.sendInputEvent({ type: 'mouseWheel', x: 100, y: 300, deltaX: 0, deltaY: i < 25 ? -10 : 10 }); await sleep(16) }
      return }
    if (SCROLL === 'script') return page.executeJavaScript('__scriptScroll(10,50)')
    if (SCROLL === 'gesture') return s('Input.synthesizeScrollGesture', { x: 100, y: 300, yDistance: -500, speed: 600, gestureSourceType: 'mouse', preventFling: true })
    for (let i = 0; i < 50; i++) { page.sendInputEvent({ type: 'mouseWheel', x: 100, y: 300, deltaX: 0, deltaY: -10, phase: i === 0 ? 'began' : 'changed' }); await sleep(16) }
  }
  async function pass(kind) {
    const frames = []; let done = false; const t0 = Date.now()
    const drv = scrollDriver(kind).then(() => { done = true })
    let n = 0
    while (!done || n === 0) {
      let img
      if (kind === 'page') img = await capPage()
      else if (kind === 'host') img = await capHost()
      else { const f = path.join(SHOTS, `${TAG}-os-${n}.png`); await capOS(f); const { nativeImage } = require('electron'); img = nativeImage.createFromPath(f); if (n % 4 !== 1) fs.unlinkSync(f) }
      if (img.isEmpty()) { frames.push({ empty: true }); n++; continue }
      const sc = kind === 'os' ? scan(img, 400, img.getSize().width / 800) : scan(img, 400, scale)
      if (kind === 'page' && (n === 3 || n === 8)) fs.writeFileSync(path.join(SHOTS, `${TAG}-${kind}-mid${n}.png`), img.toPNG())
      if (kind === 'host' && n === 3) fs.writeFileSync(path.join(SHOTS, `${TAG}-${kind}-mid${n}.png`), img.toPNG())
      frames.push({ t: Date.now() - t0, ...sc }); n++
    }
    log('pass', kind, frames.length); await drv; await sleep(300)
    const after = kind === 'os' ? null : scan(kind === 'page' ? await capPage() : await capHost(), 400, scale)
    const lags = frames.filter(f => f.blue >= 0 && f.green >= 0 && baseline != null).map(f => +((f.green - f.blue) - baseline).toFixed(1))
    // note: for os, sign flips with direction
    const blueTops = frames.filter(f => f.blue >= 0).map(f => f.blue)
    return { kind, captures: frames.length, ms: Date.now() - t0, lags, greenMissing: frames.filter(f => f.blue >= 0 && f.green < 0).length,
      magPresent: frames.filter(f => f.magAll > 0).length, blueTops, afterLag: after && after.green >= 0 && after.blue >= 0 ? +((after.green - after.blue) - baseline).toFixed(1) : after }
  }
  log('rest', JSON.stringify(restScan), baseline)
  const results = []
  results.push(await pass('page'))
  if (HOST === 'webview') { await page.executeJavaScript('scrollTo(0,400);1'); await sleep(200); await draw(); await sleep(200); results.push(await pass('host')) }
  if (OS && winId) { await page.executeJavaScript('scrollTo(0,400);1'); await sleep(200); await draw(); await sleep(200); results.push(await pass('os')) }
  log('passes done')
  const afterScroll = await snap()
  // click on the element while overlay is shown: does the page get it? does the overlay survive?
  await page.executeJavaScript('scrollTo(0,400);1'); await sleep(150); await draw(); await sleep(200)
  let swallowed = 0
  const guard = (e, m) => { if (process.env.GUARD && m.type === 'mouseDown' && m.x >= 470 && m.x <= 496) { swallowed++; e.preventDefault() } }
  page.on('before-mouse-event', guard)
  const s0 = await snap()
  const cx = 400, cy = Math.round(s0.boxTop + 50)
  page.sendInputEvent({ type: 'mouseMove', x: cx, y: cy }); await sleep(50)
  page.sendInputEvent({ type: 'mouseDown', x: cx, y: cy, button: 'left', clickCount: 1 }); page.sendInputEvent({ type: 'mouseUp', x: cx, y: cy, button: 'left', clickCount: 1 })
  await sleep(150)
  // "bubble" spot click (top-right of the box, where so_rect draws the magenta rect)
  const bx = 483, by = Math.round(s0.boxTop - 20)
  page.sendInputEvent({ type: 'mouseDown', x: bx, y: by + 30, button: 'left', clickCount: 1 }); page.sendInputEvent({ type: 'mouseUp', x: bx, y: by + 30, button: 'left', clickCount: 1 })
  await sleep(200)
  const afterClickImg = await capPage(); fs.writeFileSync(path.join(SHOTS, TAG + '-afterclick.png'), afterClickImg.toPNG())
  const afterClick = await snap(); log('click done')
  const out = { tag: TAG, electron: process.versions.electron, chrome: process.versions.chrome, scale, hz: disp.displayFrequency, baseline, restScan,
    results, page: { before, afterScroll, afterClick }, overlayAfterClick: scan(afterClickImg, 400, scale), swallowed }
  fs.writeFileSync(path.join(__dirname, 'out', TAG + (OS ? '-os' : '') + (process.env.GUARD ? '-guard' : '') + '.json'), JSON.stringify(out, null, 1))
  console.log('RESULT', JSON.stringify({ tag: TAG, baseline, res: results.map(r => ({ k: r.kind, n: r.captures, lags: r.lags, miss: r.greenMissing, mag: r.magPresent, after: r.afterLag })) }))
  try { d.detach() } catch {}
  app.quit()
})
setTimeout(() => { console.log('TIMEOUT'); app.exit(2) }, 90000)
