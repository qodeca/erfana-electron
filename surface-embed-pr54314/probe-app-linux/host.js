const $ = (s) => document.querySelector(s);
window.hostLog = { overlayClicks: 0, hostClicks: [], keys: [], wvEvents: [] };
window.rect = (s) => { const r = $(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
window.mk = (src, attrs = {}) => {
  const old = $('webview'); if (old) old.remove();
  const wv = document.createElement('webview');
  wv.id = 'wv';
  for (const k in attrs) wv.setAttribute(k, attrs[k]);
  wv.setAttribute('src', src);
  wv.style.width = '100%'; wv.style.height = '100%';
  for (const ev of ['destroyed', 'did-fail-load', 'render-process-gone', 'did-attach', 'did-start-loading', 'dom-ready', 'close'])
    wv.addEventListener(ev, () => hostLog.wvEvents.push(ev));
  $('#scaler').appendChild(wv);
  return true;
};
window.rm = () => { const w = $('webview'); if (w) w.remove(); return true; };
window.overlay = (on, pe) => { const o = $('#overlay'); o.style.display = on ? 'block' : 'none'; o.style.pointerEvents = pe || 'auto'; return true; };
$('#overlay').addEventListener('click', () => { hostLog.overlayClicks++; });
document.addEventListener('click', (e) => hostLog.hostClicks.push(e.target.id || e.target.tagName), true);
document.addEventListener('keydown', (e) => hostLog.keys.push({ key: e.key, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, target: e.target.id || e.target.tagName }), true);
window.active = () => (document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null);
window.startResize = (ms, wcv) => new Promise((res) => {
  const panel = $('#panel'); const ts = []; let t0 = null;
  function f(t) {
    if (t0 === null) t0 = t;
    ts.push(t);
    const el = t - t0;
    if (el >= ms) { panel.style.width = '700px'; if (wcv) send(); return res({ ts }); }
    panel.style.width = (600 + 300 * Math.sin(el / 1000 * Math.PI)) + 'px';
    if (wcv) send();
    requestAnimationFrame(f);
  }
  function send() { const r = panel.getBoundingClientRect(); window.probe.bounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }); }
  requestAnimationFrame(f);
});
