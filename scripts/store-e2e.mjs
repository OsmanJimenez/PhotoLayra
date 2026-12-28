// Run against the production-format Store after building: STORE_URL=http://127.0.0.1:4173/ node scripts/store-e2e.mjs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
const base=new URL(process.env.STORE_URL??'http://127.0.0.1:4173/').href;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
const files=['01-proyectos','02-editor','03-capas','04-inspector','05-exportar','06-oscuro','07-ajustes','08-estilos'];
let checks=0;
const check=(value,message)=>{assert.ok(value,message);checks++};
try{
 for(const mode of ['light','dark'])for(const width of [390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:840},colorScheme:mode});
  const page=await ctx.newPage(),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))external.push(r.url())});
  await page.goto(base+'#app/lumaplexa');await page.waitForSelector('.app-detail');
  check((await page.locator('.detail-heading h1').innerText())==='PhotoLayra','Title');
  check((await page.locator('.app-detail').innerText()).includes('1.3.0'),'Version');
  check(await page.locator('.screenshot-link img').count()===files.length,'8 assets');
  await page.locator('.screenshot-link').last().scrollIntoViewIfNeeded();
  await page.locator('.screenshot-link img').evaluateAll(images=>Promise.all(images.map(img=>img.decode().catch(()=>{}))));
  check(await page.locator('.screenshot-link img').evaluateAll(images=>images.every(img=>img.naturalWidth>0)),'Gallery decoded');
  check(await page.locator('.detail-actions a[href$=".apk"]').count()===0,'No public APK');
  check(await page.locator('.detail-links a[href="/privacidad/lumaplexa/"]').count()===1,'Privacy link');
  check(await page.evaluate(()=>document.documentElement.scrollWidth)<=width,'Detail fits');
  const demo=page.locator('.detail-actions a[href="/apps/lumaplexa/"]');
  check(await demo.count()===1,'Web link');
  await page.goto(new URL(await demo.getAttribute('href'),base).href);
  await page.getByRole('heading',{name:'Proyectos',exact:true}).waitFor();
  check(await page.locator('lm-gallery').count()===1,'Real demo gallery');
  await page.locator('lm-gallery input[type=file]').first().setInputFiles({
    name:'QA.png',mimeType:'image/png',buffer:readFileSync(new URL('../marketing/fixtures/paisaje.png',import.meta.url))
  });
  await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();
  check(await page.locator('lm-stage canvas').count()===1,'Real editor');
  await page.getByRole('button',{name:'Herramientas',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Mejorar foto',exact:true}).click();
  check(await page.getByRole('slider',{name:'Exposición'}).inputValue()==='0','New photo editing from Store format');await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  check(await page.evaluate(()=>document.documentElement.scrollWidth)<=width,'Editor fits');
  check(errors.length===0&&external.length===0,'No console/network errors');
  const privacy=await page.request.get(base+'privacidad/lumaplexa/');
  check(privacy.status()===200&&(await privacy.text()).includes('IndexedDB'),'Static exact privacy');
  await ctx.close();
 }
 const page=await browser.newPage();
 for(const file of files){
  const result=await page.request.get(new URL('screenshots/lumaplexa/'+file+'.webp',base).href);
  check(result.ok()&&(await result.body()).equals(readFileSync(new URL('../marketing/screenshots/'+file+'.webp',import.meta.url))),'Exact screenshot '+file);
 }
 await page.close();console.log('PASS',checks,'checks, catalog & web editor in four configurations; eight screenshot byte comparisons.');
}finally{await browser.close();}
