// Rerender the specimens from app.html. Usage and source font URLs: README.md.
const fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fonts = process.argv.slice(2);
if (fonts.length !== 3) throw Error('usage: render.cjs <Noto Sans SC> <Smiley Sans> <ZCOOL QingKe HuangYou>');
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({viewport:{width:1600,height:1100}, deviceScaleFactor:1.5});
    const url = pathToFileURL(path.resolve(__dirname,'../../app.html')).href;
    await p.goto(url); await p.evaluate(()=>document.fonts.ready);
    // Register the three candidates only inside this screenshot session, never in the app.
    for (const [i,file] of fonts.entries()) await p.evaluate(async ({i,bytes})=>{
      const face=new FontFace('Proof'+i, Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),{weight:i===0?'800':'400'});
      document.fonts.add(await face.load());
    },{i,bytes:fs.readFileSync(file).toString('base64')});
    for (const screen of ['coach','memory']) for (const theme of ['', '-dark']) {
      const node=p.locator(`[data-id="${screen}${theme}"]`);
      const labels=node.locator('.toptabs a, .plan-h h3, .afterimage figcaption b, .hd h1');
      const body=node.locator(screen==='coach'?'.ask':'.freq-h');
      const metrics=()=>body.evaluate(e=>[getComputedStyle(e).fontFamily,getComputedStyle(e).fontSize,getComputedStyle(e).lineHeight,e.clientWidth,e.clientHeight,e.textContent]);
      const base=await metrics();
      for (const [i,key] of ['current','line','serve','score'].entries()) {
        if(i) await labels.evaluateAll((els,i)=>els.forEach(e=>{e.style.fontFamily=`Proof${i-1}`;e.style.fontWeight=i===1?'800':'400';e.style.fontSynthesis='none'}),i);
        if(JSON.stringify(base)!==JSON.stringify(await metrics())) throw Error('body reflow: '+screen+theme+key);
        if(await labels.evaluateAll(es=>es.some(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline'))) throw Error('title overflow: '+screen+theme+key);
        await node.screenshot({path:path.join(__dirname,`${screen}${theme}-${key}.png`)});
      }
      console.log(screen+theme,base.slice(0,5));
    }
  } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
