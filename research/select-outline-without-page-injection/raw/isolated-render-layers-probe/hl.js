const { app, BrowserWindow } = require('electron')
const html = `<!doctype html><html><body><p id="p">Hello world text</p></body></html>`
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:400,height:300,show:false})
 await w.loadURL('data:text/html;base64,'+Buffer.from(html).toString('base64'))
 await w.webContents.executeJavaScriptInIsolatedWorld(999,[{code:`const r=new Range();r.selectNodeContents(document.getElementById('p'));CSS.highlights.set('erf',new Highlight(r));CSS.highlights.size`}])
 const key=await w.webContents.insertCSS('::highlight(erf){background-color:magenta}',{cssOrigin:'user'})
 const seen=await w.webContents.executeJavaScript(`JSON.stringify({size:CSS.highlights.size,names:[...CSS.highlights.keys()],fromPoint:(CSS.highlights.highlightsFromPoint?CSS.highlights.highlightsFromPoint(20,20).length:'n/a'),sheets:document.styleSheets.length,bg:getComputedStyle(document.getElementById('p'),'::highlight(erf)').backgroundColor})`)
 console.log('RESULT',seen)
 app.quit()
})
