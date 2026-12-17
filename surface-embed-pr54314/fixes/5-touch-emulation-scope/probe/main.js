// Touch emulation scope probe (fix 5). A host window with its own button and two <webview> guests, A and B.
// For each of Erfana's four touch presets it switches device mode on for guest A with the same CDP commands
// Erfana sends (setDeviceMetricsOverride, setTouchEmulationEnabled, setEmitTouchEventsForMouse), then clicks:
//   host-send  – host button, webContents.sendInputEvent (the host widget's normal mouse path)
//   host-cdp   – host button, CDP Input.dispatchMouseEvent on the host (the automation path that hung)
//   A-send / A-cdp – inside guest A, the two same ways
//   B-send     – inside guest B (not emulated)
// and reads pointerdown.pointerType / touchstart / mousedown counts in each document.
// Then the two-tab cases: B switches on and off while A stays on; A is destroyed while emulating.
// Expected with fix 5: host and B stay mouse, A becomes touch, nothing hangs, no renderer gone.
//
// Usage: <Electron binary> probe --out=<dir> [--tag=name]
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const OUT = path.resolve(arg('out', path.join(__dirname, 'out')));
const TAG = arg('tag', 'run');
const UP_DELAY = Number(arg('up-delay', '80')); // a real click holds the button for ~80 ms
const GUEST_CDP = arg('guest-cdp', '1') === '1';
const ONLY_PRESETS = arg('presets', '');
const SWAP = arg('swap', '0');
const HOST_CLICKS = arg('host-clicks', '1');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const withTimeout = (promise, ms) =>
  Promise.race([promise.then(() => 'ok', (e) => `error: ${e.message}`), sleep(ms).then(() => 'TIMEOUT')]);

const orientation = (landscape) => (landscape ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 });
const PRESETS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 3, screenOrientation: orientation(false) },
  phoneLandscape: { width: 844, height: 390, deviceScaleFactor: 3, screenOrientation: orientation(true) },
  tablet: { width: 768, height: 1024, deviceScaleFactor: 2, screenOrientation: orientation(false) },
  tabletLandscape: { width: 1024, height: 768, deviceScaleFactor: 2, screenOrientation: orientation(true) },
};
const metrics = (p) => ({
  ...p, mobile: true, screenWidth: p.width, screenHeight: p.height, positionX: 0, positionY: 0,
  dontSetVisibleSize: true, scale: 0.4,
});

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

const events = [];
app.on('render-process-gone', (_e, contents, details) => events.push({ event: 'render-process-gone', type: contents.getType(), ...details }));
app.on('child-process-gone', (_e, details) => events.push({ event: 'child-process-gone', ...details }));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const port = await serve(path.join(__dirname, 'page'));
  const win = new BrowserWindow({ width: 840, height: 620, useContentSize: true, show: true, webPreferences: { webviewTag: true } });
  const guests = {};
  const attached = new Promise((resolve) => app.on('web-contents-created', (_e, c) => {
    if (c.getType() !== 'webview') return;
    c.once('did-finish-load', () => {
      const name = new URL(c.getURL()).searchParams.get('name');
      guests[name] = c;
      if (guests.A && guests.B) resolve();
    });
  }));
  await win.loadURL(`http://127.0.0.1:${port}/host.html?swap=${SWAP}&guest=${encodeURIComponent(`http://127.0.0.1:${port}/guest.html`)}`);
  await attached;
  await sleep(500);

  const host = win.webContents;
  host.debugger.attach('1.3');
  for (const g of Object.values(guests)) g.debugger.attach('1.3');
  const cdp = (c, method, params = {}) => c.debugger.sendCommand(method, params);
  const read = async (c) => (c.isDestroyed() ? null : c.executeJavaScript('window.__log'));
  const resetAll = async () => {
    for (const c of [host, ...Object.values(guests)]) if (!c.isDestroyed()) await c.executeJavaScript('window.__reset()');
  };
  const sendClick = async (c, x, y) => {
    c.sendInputEvent({ type: 'mouseMove', x, y });
    c.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    if (UP_DELAY) await sleep(UP_DELAY);
    c.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    await sleep(300);
    return 'sent';
  };
  const cdpClick = async (c, x, y) => {
    const down = await withTimeout(cdp(c, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }), 3000);
    const up = await withTimeout(cdp(c, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }), 3000);
    await sleep(300);
    return `${down}/${up}`;
  };
  const emulate = async (c, preset) => {
    if (preset) {
      await cdp(c, 'Emulation.setDeviceMetricsOverride', metrics(PRESETS[preset]));
      await cdp(c, 'Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      await cdp(c, 'Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    } else {
      await cdp(c, 'Emulation.setEmitTouchEventsForMouse', { enabled: false });
      await cdp(c, 'Emulation.setTouchEmulationEnabled', { enabled: false });
      await cdp(c, 'Emulation.clearDeviceMetricsOverride');
    }
    await sleep(300);
  };
  // One step: click, then read the log of the document that was clicked.
  const step = async (label, target, how) => {
    await resetAll();
    const c = target === 'host' ? host : guests[target];
    const x = target === 'host' ? 120 : 60;
    const y = target === 'host' ? 40 : 60;
    const delivery = how === 'send' ? await sendClick(c, x, y) : await cdpClick(c, x, y);
    const log = await withTimeout(read(c).then((l) => { step.last = l; }), 3000) === 'ok' ? step.last : 'read TIMEOUT';
    const types = log && log.pointerTypes ? [...new Set(log.pointerTypes)].join(',') || 'none' : 'n/a';
    const row = { label, target, how, delivery, pointerType: types, touchstart: log && log.touchstart, touchend: log && log.touchend, touchcancel: log && log.touchcancel, mousedown: log && log.mousedown, click: log && log.click };
    console.log('STEP ' + JSON.stringify(row));
    return row;
  };

  const results = { tag: TAG, electron: process.versions.electron, chrome: process.versions.chrome, presets: {}, twoTabs: [], events };

  if (arg('scenario', '') === 'b-off-with-a' || arg('scenario', '') === 'b-off-alone') {
    // No input at all: B goes into device mode and out again, with or without A staying in device mode.
    if (arg('warm', '0') === '1') { await step('warm-up', 'B', 'send'); await step('warm-up', 'A', 'send'); await step('warm-up', 'host', 'send'); }
    if (arg('scenario', '') === 'b-off-with-a') await emulate(guests.A, 'phone');
    await emulate(guests.B, 'tablet');
    await sleep(1000);
    await emulate(guests.B, null);
    await sleep(2000);
    const alive = { A: !guests.A.isDestroyed() && (await withTimeout(read(guests.A), 2000)), B: await withTimeout(read(guests.B), 2000) };
    fs.writeFileSync(path.join(OUT, `result-${TAG}.json`), JSON.stringify({ tag: TAG, electron: process.versions.electron, alive, events }, null, 2));
    console.log(JSON.stringify({ alive, events }));
    app.exit(events.length ? 1 : 0);
    return;
  }

  if (arg('scenario', '') === 'tap-then-off') {
    // Device mode on B only, one tap in B, device mode off: isolates the scrollbar-theme DCHECK.
    const warm = arg('warm', '0') === '1' ? await step('warm-up mouse click', 'B', 'send') : null;
    await emulate(guests.B, arg('preset', 'tablet'));
    const tap = await step('tap', 'B', 'send');
    const tap2 = await step('tap 2', 'B', 'send');
    await emulate(guests.B, null);
    await sleep(1000);
    const after = await step('after off', 'B', 'send');
    fs.writeFileSync(path.join(OUT, `result-${TAG}.json`), JSON.stringify({ tag: TAG, electron: process.versions.electron, warm, tap, tap2, after, events }, null, 2));
    console.log(JSON.stringify({ events }));
    app.exit(events.length ? 1 : 0);
    return;
  }

  // Baseline with no emulation.
  results.baseline = [await step('baseline', 'host', 'send'), await step('baseline', 'A', 'send')];

  for (const preset of Object.keys(PRESETS).filter((p) => !ONLY_PRESETS || ONLY_PRESETS.split(',').includes(p))) {
    await emulate(guests.A, preset);
    results.presets[preset] = [
      ...(HOST_CLICKS === '1' || HOST_CLICKS === 'send' ? [await step(preset, 'host', 'send')] : []),
      ...(HOST_CLICKS === '1' || HOST_CLICKS === 'cdp' ? [await step(preset, 'host', 'cdp')] : []),
      await step(preset, 'A', 'send'),
      await step(preset, 'A', 'send'),
      ...(GUEST_CDP ? [await step(preset, 'A', 'cdp')] : []),
      await step(preset, 'B', 'send'),
    ];
    await emulate(guests.A, null);
    console.log(JSON.stringify({ preset, rows: results.presets[preset] }));
  }

  // Two tabs: A on, B on then off -> A must still be touch, host mouse.
  await emulate(guests.A, 'phone');
  await emulate(guests.B, 'tablet');
  results.twoTabs.push(arg('tap-b', '1') === '1' ? await step('A+B on', 'B', 'send') : { label: 'A+B on', skipped: true, pointerType: 'touch' });
  await sleep(Number(arg('off-delay', '0'))); // time between B's tap and B leaving device mode
  await emulate(guests.B, null);
  results.twoTabs.push(await step('B off, A still on', 'A', 'send'));
  results.twoTabs.push(await step('B off, A still on', 'host', 'send'));
  // A destroyed while emulating -> host mouse.
  const gone = new Promise((resolve) => guests.A.once('destroyed', resolve));
  await host.executeJavaScript("document.getElementById('A').remove()");
  results.twoTabs.push({ label: 'A removed', destroyed: (await withTimeout(gone, 5000)) === 'ok' });
  await sleep(500);
  results.twoTabs.push(await step('A destroyed while on', 'host', 'send'));
  results.twoTabs.push(await step('A destroyed while on', 'B', 'send'));

  // Verdict.
  const rows = Object.values(results.presets).flat();
  const bad = [];
  for (const r of rows) {
    if (r.target === 'A' && r.how === 'send' && (r.pointerType !== 'touch' || r.touchend !== 1 || r.click !== 1)) bad.push(`${r.label} A-send ${r.pointerType} touchend=${r.touchend} click=${r.click}`);
    if (r.target !== 'A' && r.pointerType !== 'mouse') bad.push(`${r.label} ${r.target}-${r.how} ${r.pointerType}`);
    // A CDP click into the emulated page is converted to touch and never gets its mouse ack (inferred to be
    // Chromium's normal device-mode behaviour); a hang counts only for the host.
    if (r.target === 'host' && String(r.delivery).includes('TIMEOUT')) bad.push(`${r.label} ${r.target}-${r.how} hang`);
  }
  const t = results.twoTabs;
  if (t[0].pointerType !== 'touch') bad.push(`A+B on: B ${t[0].pointerType}`);
  if (t[1].pointerType !== 'touch' || t[1].touchend !== 1) bad.push(`B off: A ${t[1].pointerType} touchend=${t[1].touchend}`);
  if (t[2].pointerType !== 'mouse') bad.push(`B off: host ${t[2].pointerType}`);
  if (t[4].pointerType !== 'mouse') bad.push(`A destroyed: host ${t[4].pointerType}`);
  if (t[5].pointerType !== 'mouse') bad.push(`A destroyed: B ${t[5].pointerType}`);
  if (events.length) bad.push(`${events.length} process-gone events`);
  results.verdict = { pass: bad.length === 0, problems: bad };
  fs.writeFileSync(path.join(OUT, `result-${TAG}.json`), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.verdict));
  app.exit(bad.length ? 1 : 0);
}

app.whenReady().then(() => main().catch((e) => { console.error(e); app.exit(2); }));
setTimeout(() => { console.error('watchdog: 180 s'); app.exit(3); }, 180000).unref();
