// node summarize.js -> markdown table rows from out/*.json
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, 'out')
const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null }
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const o = JSON.parse(fs.readFileSync(path.join(dir, f)))
  for (const r of o.results) {
    const bt = r.blueTops; const steps = []; for (let i = 1; i < bt.length; i++) steps.push(bt[i - 1] - bt[i])
    const speed = r.ms && bt.length > 2 ? +((bt[0] - bt[bt.length - 1]) / r.ms).toFixed(2) : null // px per ms (approx, over the pass)
    const steady = r.lags.slice(Math.floor(r.lags.length / 3), Math.floor(2 * r.lags.length / 3))
    const m = med(steady)
    const pb = o.page.before, pa = o.page.afterClick
    console.log(`| ${f.replace('.json', '')} | ${r.kind} | ${r.captures} | ${med(steps)} | ${m} | ${Math.max(0, ...r.lags.map(Math.abs))} | ${r.greenMissing} | ${r.magPresent} | ${speed && m != null ? Math.round(m / speed) : '-'} | ${typeof r.afterLag === 'number' ? r.afterLag : 'gone'} | mut ${pb.mut}->${pa.mut}, nodes ${pb.nodes}->${pa.nodes}, style ${pb.styleHash === pa.styleHash ? 'same' : 'DIFF'}, scrollW ${pb.scrollW}->${pa.scrollW}, fromPoint ${pa.fromPoint}, clicks ${pa.clicks}, swallowed ${o.swallowed}, overlayAfterClick ${o.overlayAfterClick.green >= 0 ? 'yes' : 'no'} |`)
  }
}
