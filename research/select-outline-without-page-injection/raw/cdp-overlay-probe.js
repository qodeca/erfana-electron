// Probe: does CDP Overlay.highlightNode follow compositor scroll? Is it observable by the page?
const { app, BrowserWindow, nativeImage } = require('electron')
const busy = process.argv.includes('--busy')
const mode = (process.argv.find(a => a.startsWith('--mode=')) || '--mode=node').slice(7)
const html = `<!doctype html><html><body style="margin:0;height:6000px;background:#fff">
<div id="box" style="position:absolute;left:300px;top:400px;width:200px;height:100px;background:#f00"><span>a</span><span>b</span></div>
<script>
window.__stats={mm:0,mut:0,raf:0,loaf:0,clicks:0,resize:0};
addEventListener('mousemove',()=>__stats.mm++,true);
addEventListener('click',()=>__stats.clicks++,true);
addEventListener('resize',()=>__stats.resize++);
new MutationObserver(r=>__stats.mut+=r.length).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
(function f(){__stats.raf++;requestAnimationFrame(f)})();
try{new PerformanceObserver(l=>__stats.loaf+=l.getEntries().length).observe({type:'long-animation-frame',buffered:false})}catch(e){}
${busy ? "setInterval(()=>{const t=performance.now();while(performance.now()-t<60);},70);" : ''}
</script></body></html>`
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 700, x: 20, y: 20, show: true, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const dbg = win.webContents.debugger
  dbg.attach('1.3')
  const send = (m, p) => dbg.sendCommand(m, p || {})
  await new Promise(r => setTimeout(r, 500))
  const probe = () => win.webContents.executeJavaScript(`({...__stats, nodes:document.querySelectorAll('*').length, cs:getComputedStyle(box).cssText.length, sy:scrollY, efp:document.elementFromPoint(305,405)&&document.elementFromPoint(305,405).id, html:document.documentElement.outerHTML.length})`)
  await win.webContents.executeJavaScript('scrollTo(0,0)')
  const s0 = await probe()
  await send('DOM.enable'); await send('Overlay.enable')
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#box' })
  const show = async () => {
    if (mode === 'node') await send('Overlay.highlightNode', { nodeId, highlightConfig: { contentColor: { r: 0, g: 255, b: 0, a: 1 }, contentOutlineColor: { r: 0, g: 255, b: 0, a: 1 }, borderColor: { r: 0, g: 255, b: 0, a: 1 } } }).then(r => console.error('HN', JSON.stringify(r)), e => console.error('HNERR', e.message))
    else if (mode === 'source') await send('Overlay.highlightSourceOrder', { nodeId, sourceOrderConfig: { parentOutlineColor: { r: 0, g: 255, b: 0, a: 1 }, childOutlineColor: { r: 0, g: 0, b: 0, a: 0 } } })
    else if (mode === 'cq') await send('Overlay.setShowContainerQueryOverlays', { containerQueryHighlightConfigs: [{ nodeId, containerQueryContainerHighlightConfig: { containerBorder: { color: { r: 0, g: 255, b: 0, a: 1 }, pattern: 'dashed' } } }] })
    else await send('Overlay.highlightQuad', { quad: [300, 400, 500, 400, 500, 500, 300, 500], color: { r: 0, g: 0, b: 0, a: 0 }, outlineColor: { r: 0, g: 255, b: 0, a: 1 } })
  }
  await show()
  await new Promise(r => setTimeout(r, 300))
  const s1 = await probe()
  const greenAfterShow = countGreen(await win.webContents.capturePage())
  // mouse move inside page: does highlightNode survive?
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 100, y: 100 })
  await new Promise(r => setTimeout(r, 200))
  const afterMove = await win.webContents.capturePage()
  const greenAfterMove = countGreen(afterMove)
  await show()
  await new Promise(r => setTimeout(r, 300))
  const frames = []
  dbg.on('message', (_e, method, params) => {
    if (method === 'Page.screencastFrame') { frames.push({ t: params.metadata.timestamp, off: params.metadata.scrollOffsetY, data: params.data }); send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {}) }
  })
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await new Promise(r => setTimeout(r, 300))
  for (let i = 0; i < 40; i++) { win.webContents.sendInputEvent({ type: 'mouseWheel', x: 600, y: 300, deltaX: 0, deltaY: -8, canScroll: true }); await new Promise(r => setTimeout(r, 16)) }
  await new Promise(r => setTimeout(r, 800))
  await send('Page.stopScreencast')
  const s2 = await probe()
  const rows = []
  for (const f of frames) {
    const img = nativeImage.createFromBuffer(Buffer.from(f.data, 'base64'))
    const { width, height } = img.getSize(); const bm = img.toBitmap()
    let red = -1, green = -1
    const cols = []; for (let x = Math.round(width*0.40); x < Math.round(width*0.60); x += 2) cols.push(x) // x where box spans (300..500 of 800)
    for (let y = 0; y < height && (red < 0 || green < 0); y++) {
      for (const x of cols) {
        const i = (y * width + x) * 4; const b = bm[i], g = bm[i + 1], r = bm[i + 2]
        if (red < 0 && r > 200 && g < 60 && b < 60) red = y
        if (green < 0 && g - r > 60 && g - b > 30) green = y
      }
    }
    const scale = width / 800
    rows.push({ t: f.t.toFixed(3), scrollY: f.off, redTop: red < 0 ? null : +(red / scale).toFixed(1), greenTop: green < 0 ? null : +(green / scale).toFixed(1), diff: red >= 0 && green >= 0 ? +((green - red) / scale).toFixed(1) : null })
  }
  console.log(JSON.stringify({ mode, busy, electron: process.versions.electron, chrome: process.versions.chrome, before: s0, afterHighlight: s1, afterScroll: s2, greenPixelsAfterShow: greenAfterShow, greenPixelsAfterMouseMove: greenAfterMove, frames: rows }, null, 1))
  app.exit(0)
})
function countGreen(img) { const bm = img.toBitmap(); let n = 0; for (let i = 0; i < bm.length; i += 4) if (bm[i + 1] > 120 && bm[i + 1] > bm[i + 2] + 40 && bm[i] < 100) n++; return n }
