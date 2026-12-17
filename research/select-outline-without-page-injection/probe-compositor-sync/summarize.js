// Per sample: content top (red or covered) vs overlay top -> lag in px; speed from baseline-like red motion.
const fs = require('fs'), MIN = Number(process.env.MIN || 45)
for (const f of process.argv.slice(2)) {
  const r = JSON.parse(fs.readFileSync(f))
  const s = r.samples.filter(x => x.redN + x.blueN > 0)
  const lags = []
  for (const x of s) {
    // fully inside view, overlay below content top while scrolling down the page (content moves up)
    if (x.redTop > MIN && x.blueTop > MIN) lags.push(x.blueTop - x.redTop)
    else if (x.redTop < 0 && x.blueTop > MIN && x.blueN >= 140) lags.push(0)
  }
  const tops = s.map(x => (x.redTop > 0 && (x.blueTop < 0 || x.redTop < x.blueTop)) ? x.redTop : x.blueTop)
  const v = []; for (let i = 1; i < s.length; i++) if (s[i].redTop > MIN && s[i - 1].redTop > MIN && s[i].redTop !== s[i - 1].redTop) v.push((s[i - 1].redTop - s[i].redTop) / ((s[i].t - s[i - 1].t) / (1000 / r.hz)))
  const med = a => { const b = [...a].sort((p, q) => p - q); return b.length ? b[Math.floor(b.length / 2)] : NaN }
  const pxPerFrame = med(v)
  console.log(`${f.padEnd(34)} hz=${r.hz} updates=${r.updates} px/frame≈${pxPerFrame?.toFixed(1)} lag px: [${lags.join(',')}] median ${med(lags)} max ${Math.max(...lags)} => frames median ${(med(lags) / pxPerFrame).toFixed(2)} max ${(Math.max(...lags) / pxPerFrame).toFixed(2)}`)
}
