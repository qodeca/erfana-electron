const { app, BrowserWindow } = require("electron"); app.commandLine.appendSwitch("disable-threaded-scrolling")
const html = `<!doctype html><html><body style="margin:0;height:20000px;background:#fff">
<div id="t" style="position:absolute;left:100px;top:300px;width:200px;height:100px;background:#00ff00"></div></body></html>`
function rows(img,pred){const {width,height}=img.getSize();const b=img.toBitmap();let top=-1;
 for(let y=0;y<height&&top<0;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(pred(b[i+2],b[i+1],b[i])){top=y;break}}return top}
const isM=(R,G,B)=>R>200&&G<80&&B>200, isG=(R,G,B)=>G>200&&R<80&&B<80
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:600,height:600,show:true})
 await w.loadURL('data:text/html;base64,'+Buffer.from(html).toString('base64'))
 const d=w.webContents.debugger; d.attach('1.3'); const s=(m,p)=>d.sendCommand(m,p||{})
 await s('DOM.enable'); await s('Overlay.enable')
 const {root}=await s('DOM.getDocument'); const {nodeId}=await s('DOM.querySelector',{nodeId:root.nodeId,selector:'#t'})
 const sleep=ms=>new Promise(r=>setTimeout(r,ms))
 const mode=process.argv[process.argv.length-1]
 if(mode==='node') await s('Overlay.highlightNode',{nodeId,highlightConfig:{contentColor:{r:255,g:0,b:255,a:1}}})
 else await s('Overlay.setShowContainerQueryOverlays',{containerQueryHighlightConfigs:[{nodeId,containerQueryContainerHighlightConfig:{containerBorder:{color:{r:255,g:0,b:255,a:1}}}}]})
 await sleep(300)
 const res=[]
 // busy main thread variant: make page main thread busy to expose commit lag
 if(process.env.BUSY) await w.webContents.executeJavaScript(`(function spin(){const t=performance.now();while(performance.now()-t<40){};setTimeout(spin,0)})();1`)
 for(let i=0;i<25;i++){
  w.webContents.sendInputEvent({type:'mouseWheel',x:50,y:500,deltaX:0,deltaY:-20,phase:i===0?'began':'changed'})
  await sleep(16)
  const img=await w.webContents.capturePage()
  res.push([rows(img,isM),rows(img,isG)])
 }
 console.log('RESULT',mode,process.env.BUSY?'busy':'idle',JSON.stringify(res))
 app.quit()
})
