// Select outline lag test (fix 4). First run on the patched build on 2026-12-17 (results in out/).
//
// For every scroll scenario it captures the window many times while the page moves, and in each capture
// measures, for three marks, the distance between the mark's green line and the magenta box it belongs to:
//   a = Overlay.setPersistentOutline (the new command)       – must never be off
//   b = the page's own CSS outline (in-page, known glued)    – must never be off, or the method is broken
//   c = DevTools Overlay.highlightNode (drawn at the root)   – expected to be off while the compositor scrolls,
//                                                              which proves the method can see a late mark
// Same method as the Surface Embed spike: `screencapture -x -o -l<window id>` for what the screen shows and
// `webContents.capturePage()` for every compositor frame; "off in N of M captures" is the result.
//
// Usage: <Electron binary> measure --out=<dir> [--mode=direct|webview] [--ms=4000] [--only=doc-gesture,...]
const { app, BrowserWindow, nativeImage } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const OUT = path.resolve(arg('out', path.join(__dirname, 'out')));
const MODE = arg('mode', 'direct');
const MS = Number(arg('ms', '4000'));
const ONLY = arg('only', '');
const WIDTH = 800;
const HEIGHT = 700;
const LINE = 4; // DIP; wide so a one-frame slip of 20+ px cannot hide in it
const COLUMNS = { a: 140, b: 400, c: 660 }; // DIP, through the middle of each box
const GREEN = { r: 0, g: 255, b: 0, a: 1 };
const SCENARIOS = [
  ['doc', 'gesture'], ['doc', 'js'], ['nested', 'gesture'], ['nested', 'js'],
  ['iframe', 'gesture'], ['iframe', 'js'], ['oopif', 'gesture'], ['oopif', 'js'], ['transform', 'none'],
].filter(([stage, driver]) => !ONLY || ONLY.split(',').includes(`${stage}-${driver}`));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, (err) => resolve(err)));

function serve(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const file = path.join(dir, path.basename(new URL(req.url, 'http://x').pathname));
      if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

// One capture -> for each mark, the rows where its green line and its magenta box start.
function analyse(image) {
  const size = image.getSize();
  const bitmap = image.toBitmap(); // BGRA
  if (!size.height || !bitmap.length) return null;
  const width = bitmap.length / 4 / size.height;
  const scale = width / WIDTH;
  const top = Math.round(size.height - HEIGHT * scale); // a screen capture also has the title bar
  const result = { scale };
  for (const [name, x] of Object.entries(COLUMNS)) {
    const column = Math.round(x * scale);
    let green = -1;
    let magenta = -1;
    for (let y = Math.max(top, 0); y < size.height && (green < 0 || magenta < 0); y++) {
      const i = (y * width + column) * 4;
      const b = bitmap[i]; const g = bitmap[i + 1]; const r = bitmap[i + 2];
      if (green < 0 && g > 200 && r < 90 && b < 90) green = y;
      if (magenta < 0 && r > 200 && b > 200 && g < 90) magenta = y;
    }
    // Not measurable when either is out of view. Off when the line is not exactly its own width above the box.
    const seen = green >= 0 && magenta >= 0;
    const slip = seen ? magenta - green - LINE * scale : null;
    result[name] = { seen, slip, off: seen && Math.abs(slip) > 1 };
  }
  return result;
}

function summarise(frames) {
  const out = {};
  for (const name of Object.keys(COLUMNS)) {
    const seen = frames.filter((f) => f && f[name].seen);
    const off = seen.filter((f) => f[name].off);
    out[name] = {
      captures: frames.length, measured: seen.length, off: off.length,
      maxSlipPx: seen.reduce((max, f) => Math.max(max, Math.abs(f[name].slip)), 0),
    };
  }
  return out;
}

async function measure(win, page, stage, driver, port) {
  const dbg = page.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  const sessions = [];
  const onMessage = (_event, method, params) => {
    if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') sessions.push(params.sessionId);
  };
  dbg.on('message', onMessage);
  await dbg.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

  const peer = `http://localhost:${port}`; // another site than 127.0.0.1, so the frame is out of process
  const url = `http://127.0.0.1:${port}/outline-lag.html?stage=${stage}&peer=${encodeURIComponent(peer)}`;
  // A <webview> guest may still be loading its first about:blank, which aborts the first loadURL: retry once.
  await page.loadURL(url).catch((error) => (String(error).includes('ERR_ABORTED') ? page.loadURL(url) : Promise.reject(error)));
  await dbg.sendCommand('Runtime.evaluate', { expression: '__ready', awaitPromise: true });
  await sleep(500);

  // The session that owns the boxes: the frame's own one when the frame is out of process.
  const session = stage === 'oopif' ? sessions[sessions.length - 1] : undefined;
  const result = { stage, driver, mode: MODE, outOfProcessFrame: stage === 'oopif' ? Boolean(session) : undefined };
  if (stage === 'oopif' && !session) return { ...result, error: 'the frame did not get its own target' };
  const send = (method, params = {}) => dbg.sendCommand(method, params, session);
  const pick = async (id) => (await send('Runtime.evaluate', { expression: `__pick(${JSON.stringify(id)})` })).result.objectId;

  await send('DOM.enable');
  try {
    await send('Overlay.setPersistentOutline', { outlineId: 'a', objectId: await pick('a'), style: { color: GREEN, width: LINE } });
    result.newCommand = 'ok';
  } catch (error) {
    result.newCommand = `failed: ${error.message}`; // e.g. a build without the patch: the controls still run
  }
  await send('Overlay.enable');
  await send('Overlay.highlightNode', { objectId: await pick('c'), highlightConfig: { borderColor: GREEN } });
  await sleep(300);

  let done = false;
  const move = (async () => {
    if (driver === 'js') {
      await send('Runtime.evaluate', { expression: `__oscillate(${MS}, 24)`, awaitPromise: true });
    } else if (driver === 'gesture') {
      // Wheel input, scrolled by the compositor thread; sent on the page session, which routes it to the frame.
      const end = Date.now() + MS;
      for (let dir = -1; Date.now() < end; dir = -dir) {
        await dbg.sendCommand('Input.synthesizeScrollGesture', { x: 400, y: 600, yDistance: dir * 200, speed: 1400, gestureSourceType: 'mouse' });
      }
    } else {
      await sleep(MS); // 'transform': a compositor animation moves the boxes by itself
    }
    done = true;
  })();
  const internal = (async () => {
    const frames = [];
    while (!done) frames.push(analyse(await win.webContents.capturePage()));
    return frames;
  })();
  const screen = (async () => {
    const frames = [];
    const id = win.getMediaSourceId().split(':')[1];
    for (let i = 0; !done; i++) {
      const file = path.join(OUT, `${MODE}-${stage}-${driver}-${String(i).padStart(3, '0')}.png`);
      if (!(await run('screencapture', ['-x', '-o', `-l${id}`, file])) && fs.existsSync(file)) {
        const frame = analyse(nativeImage.createFromPath(file));
        frames.push(frame);
        // Keep only the captures that show a late mark, as evidence.
        if (!frame || !Object.keys(COLUMNS).some((name) => frame[name].off)) fs.unlinkSync(file);
      }
    }
    return frames;
  })();
  await move;
  result.internalCaptures = summarise(await internal);
  result.screenCaptures = process.platform === 'darwin' ? summarise(await screen) : (await screen, 'macOS only');

  await send('Overlay.hideHighlight').catch(() => {});
  await send('Overlay.clearPersistentOutlines').catch(() => {});
  dbg.off('message', onMessage);
  return result;
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = await serve(path.join(__dirname, 'page'));
  const win = new BrowserWindow({
    width: WIDTH, height: HEIGHT, useContentSize: true, show: true,
    webPreferences: { webviewTag: MODE === 'webview', backgroundThrottling: false },
  });
  let page = win.webContents;
  if (MODE === 'webview') {
    // The page under test is the guest of a <webview> (Surface Embed on the patched build).
    const guest = new Promise((resolve) => app.on('web-contents-created', (_event, contents) => {
      if (contents.getType() === 'webview') resolve(contents);
    }));
    await win.loadFile(path.join(__dirname, 'page', 'host.html'), { query: { guest: 'about:blank' } });
    page = await guest;
  }
  const results = { electron: process.versions.electron, chrome: process.versions.chrome, mode: MODE, ms: MS, scenarios: [] };
  for (const [stage, driver] of SCENARIOS) {
    const one = await measure(win, page, stage, driver, port).catch((error) => ({ stage, driver, error: String(error) }));
    console.log(JSON.stringify(one));
    results.scenarios.push(one);
  }
  // Pass: the new mark is never off, the in-page control is never off, and the late control was caught at least once.
  const all = results.scenarios.flatMap((s) => (s.internalCaptures ? [s.internalCaptures, s.screenCaptures] : [])).filter((s) => typeof s === 'object');
  results.verdict = {
    newMarkOff: all.reduce((sum, s) => sum + s.a.off, 0), newMarkMeasured: all.reduce((sum, s) => sum + s.a.measured, 0),
    inPageControlOff: all.reduce((sum, s) => sum + s.b.off, 0),
    lateControlOff: all.reduce((sum, s) => sum + s.c.off, 0),
  };
  results.verdict.pass = results.verdict.newMarkMeasured >= 100 && results.verdict.newMarkOff === 0 &&
      results.verdict.inPageControlOff === 0 && results.verdict.lateControlOff > 0;
  fs.writeFileSync(path.join(OUT, `result-${MODE}.json`), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.verdict));
  app.exit(results.verdict.pass ? 0 : 1);
});
