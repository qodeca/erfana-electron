const { app, BrowserWindow } = require('electron')
const html = `<!doctype html><html><body style="margin:0;height:3000px;background:#fff"><div id="t" style="position:absolute;left:100px;top:300px;width:200px;height:100px;background:#00ff00"></div></body></html>`
function top(img){const {width,height}=img.getSize();const b=img.toBitmap();for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(b[i+2]>200&&b[i+1]<80&&b[i]>200)return y}return -1}
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:600,height:600,show:true})
 await w.loadURL('data:text/html;base64,'+Buffer.from(html).toString('base64'))
 const d=w.webContents.debugger; d.attach('1.3'); const s=(m,p)=>d.sendCommand(m,p||{})
 await s('DOM.enable'); await s('Overlay.enable')
 const {root}=await s('DOM.getDocument'); const {nodeId}=await s('DOM.querySelector',{nodeId:root.nodeId,selector:'#t'})
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const r={}
 const cap=async k=>{await sleep(300);r[k]=top(await w.webContents.capturePage())}
 await s('Overlay.highlightNode',{nodeId,highlightConfig:{contentColor:{r:255,g:0,b:255,a:1}}}); await cap('node')
 w.webContents.sendInputEvent({type:'mouseMove',x:400,y:500}); await cap('node_afterMove')
 await s('Overlay.highlightQuad',{quad:[100,300,300,300,300,400,100,400],color:{r:255,g:0,b:255,a:1}}); await cap('quad')
 w.webContents.sendInputEvent({type:'mouseMove',x:410,y:510}); await cap('quad_afterMove')
 w.webContents.sendInputEvent({type:'mouseWheel',x:50,y:500,deltaX:0,deltaY:-100}); await cap('quad_afterWheel100')
 console.log('RESULT',JSON.stringify(r)); app.quit()
})
