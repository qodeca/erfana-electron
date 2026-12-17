// Is the cookie DB failure specific to session.fromPath outside userData? No webview involved.
const { app, session, BrowserWindow } = require('electron'); const fs = require('fs'), path = require('path'), http = require('http');
const TMP = fs.mkdtempSync(path.join(process.argv.find(a=>a.startsWith('--tmp=')).slice(6), 'sess-'));
app.setPath('userData', path.join(TMP, 'userData'));
app.whenReady().then(async () => {
  const srv = http.createServer((q, s) => { s.writeHead(200, {'content-type':'text/html'}); s.end('<p>x</p>'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const cases = { default: () => session.defaultSession, partition: () => session.fromPartition('persist:p1'), fromPathInsideUserData: () => session.fromPath(path.join(TMP, 'userData', 'ProjectA')), fromPathOutside: () => session.fromPath(path.join(TMP, 'outside-profile')) };
  app.on('child-process-gone', (e, d) => console.log('GONE ' + JSON.stringify(d)));
  const out = {};
  for (const [k, mk] of Object.entries(cases)) { try { const ses = mk(); console.log('CASE ' + k);
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, session: ses } });
    await w.loadURL(url); await w.webContents.executeJavaScript(`document.cookie='k=${k}; max-age=3600'`);
    await ses.cookies.flushStore(); await new Promise(r => setTimeout(r, 500));
    const sp = ses.getStoragePath(); const f = [path.join(sp, 'Cookies'), path.join(sp, 'Network', 'Cookies')].find(x => fs.existsSync(x));
    out[k] = { storagePath: sp.replace(TMP, '$TMP'), cookieFile: f ? f.replace(TMP, '$TMP') : null, inMemory: (await ses.cookies.get({ name: 'k' })).length };
    w.destroy();
  } catch (e) { out[k] = { err: String(e.message) }; } }
  console.log('RESULT ' + JSON.stringify(out, null, 1)); app.exit(0);
});
