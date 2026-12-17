const { app, BrowserWindow } = require('electron')
const html = `<!doctype html><html><body style="margin:0;height:4000px;background:#fff">
<div id="t" style="position:absolute;left:100px;top:300px;width:200px;height:100px;background:#eee"></div>
<script>
window.__muts=0; new MutationObserver(m=>{window.__muts+=m.length}).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
window.__info=()=>JSON.stringify({muts:window.__muts,sheets:document.styleSheets.length,kids:document.documentElement.children.length,highlights:CSS.highlights.size,scrollY,raf:0});
</script></body></html>`
function magentaRows(img){const {width,height}=img.getSize();const b=img.toBitmap();const rows=new Set();const cols=new Set();
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;const B=b[i],G=b[i+1],R=b[i+2];if(R>200&&G<60&&B>200){rows.add(y);cols.add(x)}}
 const r=[...rows].sort((a,c)=>a-c),c=[...cols].sort((a,d)=>a-d);return r.length?{top:r[0],bottom:r[r.length-1],left:c[0],right:c[c.length-1]}:null}
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:600,height:600,show:true,webPreferences:{sandbox:true}})
 await w.loadURL('data:text/html;base64,'+Buffer.from(html).toString('base64'))
 const d=w.webContents.debugger; d.attach('1.3')
 const s=(m,p)=>d.sendCommand(m,p||{})
 await s('DOM.enable'); await s('Overlay.enable')
 const {root}=await s('DOM.getDocument'); const {nodeId}=await s('DOM.querySelector',{nodeId:root.nodeId,selector:'#t'})
 const sleep=ms=>new Promise(r=>setTimeout(r,ms))
 const scale=w.webContents.getZoomFactor()
 const out={}
 async function shot(label){await sleep(400);const img=await w.webContents.capturePage();out[label]={box:magentaRows(img),page:JSON.parse(await w.webContents.executeJavaScript('__info()')),dpr:img.getSize().width/600}}
 await s('Overlay.highlightNode',{nodeId,highlightConfig:{borderColor:{r:255,g:0,b:255,a:1},contentColor:{r:0,g:0,b:0,a:0}}})
 await shot('highlightNode_scroll0')
 w.webContents.sendInputEvent({type:'mouseWheel',x:50,y:50,deltaX:0,deltaY:-100})
 await shot('highlightNode_afterWheel')
 await w.webContents.executeJavaScript('scrollTo(0,150)')
 await shot('highlightNode_afterScriptScroll')
 w.webContents.sendInputEvent({type:'mouseMove',x:60,y:60})
 await shot('highlightNode_afterMouseMove')
 await s('Overlay.hideHighlight'); await w.webContents.executeJavaScript('scrollTo(0,0)')
 await s('Overlay.setShowContainerQueryOverlays',{containerQueryHighlightConfigs:[{nodeId,containerQueryContainerHighlightConfig:{containerBorder:{color:{r:255,g:0,b:255,a:1}}}}]})
 await shot('cq_scroll0')
 w.webContents.sendInputEvent({type:'mouseWheel',x:50,y:50,deltaX:0,deltaY:-100})
 await shot('cq_afterWheel')
 w.webContents.sendInputEvent({type:'mouseMove',x:70,y:70})
 await shot('cq_afterMouseMove')
 await s('Overlay.hideHighlight')
 await shot('cq_afterHideHighlight')
 console.log(JSON.stringify({electron:process.versions.electron,chrome:process.versions.chrome,platform:process.platform,out},null,1))
 app.quit()
})
