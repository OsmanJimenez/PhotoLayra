import assert from 'node:assert/strict';import {chromium} from 'playwright-core';import {createServer} from 'node:http';import{readFileSync,existsSync,statSync}from'node:fs';import{resolve,extname}from'node:path';
const root=resolve('dist/lumaplexa/browser'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.woff2':'font/woff2'};
const server=createServer((req,res)=>{let f=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(existsSync(f)&&statSync(f).isDirectory())f=resolve(f,'index.html');if(!f.startsWith(root)||!existsSync(f)){res.statusCode=404;return res.end()}res.setHeader('Content-Type',types[extname(f)]||'application/octet-stream');res.end(readFileSync(f));});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});const errors=[],external=[];
async function pageFor(opts){const p=await browser.newPage(opts);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url))external.push(r.url())});p.on('response',r=>{if(r.status()>=400)errors.push('HTTP '+r.status()+' '+r.url())});return p;}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();async function fit(p,key){assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),key);}
async function load(p,file,name){await p.locator('lm-gallery input[type=file]').first().setInputFiles({name,mimeType:'image/png',buffer:readFileSync(file)});await p.getByRole('button',{name:'Exportar',exact:true}).waitFor({timeout:20000});}
try{
 // First launch education, explicit skip, picker cancellation and voluntary retry.
 const intro=await pageFor({viewport:{width:320,height:568},colorScheme:'dark'});
 await intro.goto(url);await intro.getByRole('heading',{name:'Tus fotos, bajo tu control'}).waitFor();
 await fit(intro,'first-use education on 320px');await intro.getByText('No necesitas dar acceso a toda tu galería.',{exact:false}).waitFor();
 assert.equal(await intro.getByRole('button',{name:'Ahora no',exact:true}).count(),1);
 const [cancelled]=await Promise.all([intro.waitForEvent('filechooser'),click(intro,'Abrir una foto')]);
 await cancelled.setFiles([]);await intro.getByRole('heading',{name:'Tus fotos, bajo tu control'}).waitFor({state:'hidden'});
 assert.equal(await intro.locator('.photo-issue,.project-card').count(),0);
 await intro.reload();await intro.getByRole('button',{name:/Desde una foto/}).waitFor();
 assert.equal(await intro.getByRole('heading',{name:'Tus fotos, bajo tu control'}).count(),0);
 const [retried]=await Promise.all([intro.waitForEvent('filechooser'),intro.getByRole('button',{name:/Desde una foto/}).click()]);
 await retried.setFiles('marketing/fixtures/paisaje.png');await intro.getByRole('button',{name:'Exportar',exact:true}).waitFor({timeout:20000});
 await intro.close();
 const skipped=await pageFor({viewport:{width:390,height:660}});
 await skipped.goto(url);await skipped.getByRole('heading',{name:'Tus fotos, bajo tu control'}).waitFor();await click(skipped,'Ahora no');
 await skipped.getByRole('heading',{name:'Tus fotos, bajo tu control'}).waitFor({state:'hidden'});await skipped.reload();
 await skipped.getByRole('button',{name:/Desde una foto/}).waitFor();
 assert.equal(await skipped.getByRole('heading',{name:'Tus fotos, bajo tu control'}).count(),0);
 await click(skipped,'Nuevo lienzo');await skipped.getByRole('dialog',{name:'Nuevo lienzo'}).waitFor();await skipped.close();
 console.log('PASS first-use optional education, skip persists, picker cancellation is not denial, explicit photo retry and limited canvas access.');
 const p=await pageFor({viewport:{width:390,height:660},acceptDownloads:true,colorScheme:'light'});
 await p.goto(url);await p.getByRole('heading',{name:'Proyectos'}).waitFor();await fit(p,'empty gallery');await p.locator('lm-gallery input[type=file]').first().setInputFiles({name:'bad.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});await p.getByText(/Solo admitimos|archivo vacío/i).waitFor();assert.equal(await p.locator('.project-card').count(),0);await p.getByRole('button',{name:'Cerrar aviso'}).click();
 await load(p,'marketing/fixtures/large-alpha.png','Alta resolución.png');await p.locator('.status-size').filter({hasText:'4000 × 3000 px'}).waitFor();await click(p,'Exportar');const [png]=await Promise.all([p.waitForEvent('download'),p.getByRole('dialog').getByRole('button',{name:'Exportar PNG',exact:true}).click()]);const file=readFileSync(await png.path());assert.equal(file.readUInt32BE(16),4000);assert.equal(file.readUInt32BE(20),3000);
 const data=await p.evaluate(async(bytes)=>{const b=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),c=document.createElement('canvas');c.width=2;c.height=2;const ctx=c.getContext('2d');ctx.drawImage(b,0,0,2,2,0,0,2,2);b.close();return [...ctx.getImageData(1,1,1,1).data]},[...file]);assert.equal(data[3],0); // actual preserved transparency from source
 const d=p.getByRole('dialog');if(await d.isVisible())await d.getByRole('button',{name:'Cerrar',exact:true}).click();
 await p.getByRole('button',{name:'Exportar',exact:true}).click();
 await d.getByRole('button',{name:'50%',exact:true}).click();
 // Resampling can blend edge alpha. Compare WebP against actual PNG at the same size, not the original pixel.
 const [halfPng]=await Promise.all([p.waitForEvent('download'),d.getByRole('button',{name:'Exportar PNG',exact:true}).click()]);
 const halfPngBytes=readFileSync(await halfPng.path());
 // Keep the successful export notice visible: it must not cover any next action.
 const inSheetNotice=d.getByRole('status').filter({hasText:'Imagen exportada.'});
 await inSheetNotice.waitFor();
 assert.equal(await p.locator('lm-root > .snackbar').isVisible(),false);
 await d.getByRole('button',{name:'Formato WebP',exact:true}).click();
 await d.getByRole('button',{name:'Exportar WebP',exact:true}).click({trial:true});
 assert.equal(await inSheetNotice.isVisible(),true);
 console.log('PASS modal status is in flow, next export remains tappable before dismiss');

 const sample=async(bytes,mime)=>p.evaluate(async({bytes,mime})=>{const b=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:mime}));const c=document.createElement('canvas');c.width=2;c.height=2;const ctx=c.getContext('2d');ctx.drawImage(b,0,0,2,2,0,0,2,2);const data={width:b.width,height:b.height,alpha:ctx.getImageData(0,0,1,1).data[3],opaque:ctx.getImageData(1,1,1,1).data[3]};b.close();return data;},{bytes:[...bytes],mime});
 const pngHalfResult=await sample(halfPngBytes,'image/png');
 assert.equal(pngHalfResult.width,2000);assert.equal(pngHalfResult.height,1500);assert.ok(pngHalfResult.alpha<255);assert.equal(pngHalfResult.opaque,255);
 await d.getByRole('slider',{name:'Calidad WebP'}).fill('80');
 assert.equal(await d.getByRole('slider',{name:'Calidad WebP'}).inputValue(),'80');
 assert.equal(await d.getByRole('group',{name:'Fondo JPEG'}).count(),0);
 const [webp]=await Promise.all([p.waitForEvent('download'),d.getByRole('button',{name:'Exportar WebP',exact:true}).click()]);
 assert.ok(webp.suggestedFilename().endsWith('.webp'));
 const webpBytes=readFileSync(await webp.path());assert.equal(webpBytes.toString('ascii',0,4),'RIFF');assert.equal(webpBytes.toString('ascii',8,12),'WEBP');
 const webpResult=await sample(webpBytes,'image/webp');
 assert.deepEqual(webpResult,pngHalfResult,'WebP preserves resized alpha exactly as PNG');
 console.log('PASS real WebP format, quality, dimensions and transparency',webpResult);
 if(await d.isVisible())await d.getByRole('button',{name:'Cerrar',exact:true}).click();
 await p.getByRole('button',{name:'Exportar',exact:true}).click();const [backup]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Exportar copia de proyecto'}).click()]);const archive=readFileSync(await backup.path());const json=JSON.parse(archive.toString());assert.equal(json.manifest.project.width,4000);assert.equal(json.manifest.project.assets.length,1);
 if(await p.getByRole('dialog').isVisible())await p.getByRole('dialog').getByRole('button',{name:'Cerrar',exact:true}).click();await click(p,'Volver a proyectos');await p.getByRole('heading',{name:'Proyectos'}).waitFor();await p.locator('lm-gallery input[type=file]').nth(1).setInputFiles({name:'invalido.json',mimeType:'application/json',buffer:Buffer.from('{"invalid":true}')});await p.getByText(/Respaldo no válido/i).waitFor();assert.equal(await p.locator('.project-card').count(),1);await p.getByRole('button',{name:'Cerrar aviso'}).click();await p.locator('lm-gallery input[type=file]').nth(1).setInputFiles({name:'proyecto.lumaplexa.json',mimeType:'application/json',buffer:archive});await p.getByRole('button',{name:'Exportar',exact:true}).waitFor();await p.locator('.status-size').filter({hasText:'4000 × 3000 px'}).waitFor();await click(p,'Volver a proyectos');await p.getByRole('heading',{name:'Proyectos'}).waitFor();assert.equal(await p.locator('.project-card').count(),2);
 // Browser back must fully close memory; a deleted record must never resurrect via Forward.
 await p.getByRole('button',{name:'Abrir Alta resolución',exact:true}).click();await p.getByRole('button',{name:'Exportar',exact:true}).waitFor();await p.goBack();await p.getByRole('heading',{name:'Proyectos'}).waitFor();await p.getByRole('button',{name:'Opciones de Alta resolución',exact:true}).click();await p.getByRole('button',{name:'Eliminar proyecto',exact:true}).click();await p.getByRole('dialog',{name:'¿Eliminar proyecto?'}).getByRole('button',{name:'Eliminar proyecto',exact:true}).click();await p.getByText('Proyecto eliminado').waitFor();await p.goForward();await p.getByRole('heading',{name:'No pudimos abrir el proyecto'}).waitFor();await p.getByText('No encontramos el proyecto.').waitFor();// Recreate a genuine v1 backup with original blobs and legacy exact field shape.
 const legacy=JSON.parse(archive.toString());legacy.manifest.schemaVersion=1;legacy.manifest.project.schemaVersion=1;for(const l of legacy.manifest.project.layers)if(l.kind==='raster'){delete l.edits;delete l.blend;}
 await p.getByRole('button',{name:'Volver a proyectos',exact:true}).click();await p.getByRole('heading',{name:'Proyectos'}).waitFor();
 await p.locator('lm-gallery input[type=file]').nth(1).setInputFiles({name:'legacy-v1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
 await p.getByRole('button',{name:'Exportar',exact:true}).waitFor();await p.locator('.status-size').filter({hasText:'4000 × 3000 px'}).waitFor();
 await p.getByRole('button',{name:'Herramientas',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Mejorar foto',exact:true}).click();assert.equal(await p.getByRole('slider',{name:'Exposición'}).inputValue(),'0');await p.getByRole('button',{name:'Cancelar',exact:true}).click();
 console.log('PASS real schema v1 backup import and neutral migrated recipe');await p.close();
 console.log('PASS 12MP native-dimension PNG with alpha, malformed raster rejected, backup valid/corrupt import preserves existing records.');
 for(const [w,h] of [[320,568],[390,660],[768,1024],[1024,768],[1440,900]])for(const mode of ['light','dark']){
 const q=await pageFor({viewport:{width:w,height:h},colorScheme:mode});await q.goto(url);await q.getByRole('heading',{name:'Proyectos'}).waitFor();await fit(q,w+' '+mode+' empty');await load(q,'marketing/fixtures/paisaje.png','Ensayo local.png');await fit(q,w+' '+mode+' editor');await click(q,'Exportar');const ex=q.getByRole('dialog').getByRole('button',{name:'Exportar PNG',exact:true});await ex.waitFor();await q.waitForTimeout(350);const box=await ex.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=h+1,'export CTA visible '+w+' '+mode+' '+JSON.stringify(box));await q.getByRole('button',{name:'Formato WebP',exact:true}).click();const webpCTA=q.getByRole('dialog').getByRole('button',{name:'Exportar WebP',exact:true});await webpCTA.waitFor();const wb=await webpCTA.boundingBox();assert.ok(wb&&wb.y>=0&&wb.y+wb.height<=h+1,'WebP CTA visible '+w+' '+mode);assert.ok(await q.locator('.format-choice').evaluateAll(els=>els.every(el=>el.clientWidth>=48&&el.clientHeight>=48&&el.scrollWidth<=el.clientWidth+1)),'format choices fit '+w+' '+mode);await fit(q,w+' '+mode+' WebP');await q.getByRole('dialog').getByRole('button',{name:'Cerrar',exact:true}).click();await click(q,'Volver a proyectos');await q.getByRole('heading',{name:'Proyectos'}).waitFor();await fit(q,w+' '+mode+' library');await q.getByRole('link',{name:'Ajustes',exact:true}).last().click();await q.getByRole('heading',{name:'Ajustes'}).waitFor();await fit(q,w+' '+mode+' settings');assert.equal(await q.locator('lm-settings footer small').innerText(),JSON.parse(readFileSync('app-factory.json','utf8')).version);await q.close();console.log('PASS responsive',w,mode);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS zero console errors/external requests');
}finally{await browser.close();server.close();}
