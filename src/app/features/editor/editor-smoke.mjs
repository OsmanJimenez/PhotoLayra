import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile,stat,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const out=fileURLToPath(new URL('../../../../dist/lumaplexa/browser/',import.meta.url));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json'};
const server=createServer(async(req,res)=>{
  try{
    let f=resolve(out,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(f!==resolve(out)&&!f.startsWith(out)) {res.writeHead(400);res.end();return;}
    try{if(!(await stat(f)).isFile())f=join(f,'index.html');await stat(f);}catch{f=join(out,'index.html');}
    const body=await readFile(f);res.writeHead(200,{'content-type':mime[extname(f)]||'application/octet-stream'});res.end(body);
  }catch(e){res.writeHead(500).end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,deviceScaleFactor:1,isMobile:true,hasTouch:true});
const page=await context.newPage(),errors=[],external=[];page.setDefaultTimeout(30000);
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('ERR_ABORTED'))errors.push(r.failure()?.errorText)});page.on('response',r=>{if(r.status()>=400)errors.push('HTTP '+r.status()+' '+r.url());});page.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
const shots=await mkdtemp(join(tmpdir(),'lumaplexa-editor-'));
const wait=()=>page.waitForTimeout(250);
const click=async(name,scope=page)=>{if(scope===page&&['Añadir','Ajustar','Lienzo'].includes(name)) {await page.getByRole('button',{name:'Herramientas',exact:true}).click();scope=page.getByRole('dialog');}await scope.getByRole('button',{name,exact:true}).click();};
const dialog=()=>page.getByRole('dialog');
const change=async(label,val,scope=page)=>{const el=scope.getByRole('textbox',{name:label,exact:true});await el.fill(val);await el.press('Tab');};
const px=async(file,kind)=>page.evaluate(async({bytes,kind})=>{
  const b=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:kind}));
  const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);b.close();
  const d=ctx.getImageData(1,1,1,1).data;return {width:c.width,height:c.height,corner:[...d]};
},{bytes:[...(await readFile(file))],kind});
const overflow=async()=>page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
const closeSheet=async()=>click('Cerrar',dialog());
const makeImage=async(w,h,color)=>Buffer.from(await page.evaluate(({w,h,color})=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,w,h);return c.toDataURL('image/png').split(',')[1];
},{w,h,color}),'base64');
try{
  await page.goto(url);await page.getByRole('heading',{name:'Proyectos',exact:true}).waitFor();assert.equal(await page.title(),'PhotoLayra');
  await page.getByText('Desde una foto',{exact:true}).waitFor();
  const base=await makeImage(800,600,'#3456ac');
  await page.locator('input[type=file]').first().setInputFiles({name:'Imagen demo.png',mimeType:'image/png',buffer:base});
  await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();await wait();assert.ok(await page.evaluate(async()=> (await indexedDB.databases()).some(d=>d.name==='lumaplexa-local-v1')));
  assert.equal(await page.locator('.status-size').textContent().then(s=>s.trim().startsWith('800 × 600 px')),true);
  assert.ok((await overflow()).document<=390);
  await page.screenshot({path:join(shots,'editor-initial.png')}); console.log('base ready');
  // New photo-first workflow, real canvas pixels and one history revision on Apply.
  const sample=async()=>page.locator('lm-stage canvas').evaluate(c=>[...c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data]);
  const palette=async(width)=>{await page.setViewportSize({width,height:width===320?568:844});await wait();await click('Herramientas');
    const photoGroup=dialog().getByRole('region',{name:'Herramientas de fotografía'}),composeGroup=dialog().getByRole('region',{name:'Herramientas de composición'});await photoGroup.waitFor();await composeGroup.waitFor();await wait();
    assert.equal(await photoGroup.getByRole('button').count(),6);assert.equal(await composeGroup.getByRole('button').count(),5);
    const tiles=await dialog().locator('.photo-tool-grid button').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,width:r.width,height:r.height};}));
    assert.equal(tiles.length,11);assert.ok(tiles.every(x=>x.width>=48&&x.height>=48&&x.left>=0&&x.right<=width),JSON.stringify(tiles));
    assert.equal(Math.round(tiles[0].top),Math.round(tiles[2].top),'three columns');assert.ok(tiles[3].top>tiles[0].top);
    const target=composeGroup.getByRole('button',{name:'Lienzo'});await target.scrollIntoViewIfNeeded();const box=await target.boundingBox();assert.ok(box.y+box.height<= (width===320?568:844)+1);
    await page.screenshot({path:join(shots,'tools-'+width+'.png')});await closeSheet();};
  await palette(320);await palette(390);
  await click('Herramientas');await click('Mejorar foto',dialog());await wait();
  const original=await sample(),photoBox=await page.locator('lm-stage canvas').boundingBox();
  await page.mouse.move(photoBox.x+photoBox.width/3,photoBox.y+photoBox.height/2);await page.mouse.down();
  await page.mouse.move(photoBox.x+photoBox.width/3+80,photoBox.y+photoBox.height/2,{steps:8});await page.mouse.up();await wait();
  const brighter=await sample();assert.ok(brighter[0]>original[0]&&brighter[1]>original[1],JSON.stringify({original,brighter}));
  assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'40');
  const compare=await page.getByRole('button',{name:'Mantener para ver antes'}).boundingBox();
  await page.mouse.move(compare.x+compare.width/2,compare.y+compare.height/2);await page.mouse.down();await wait();assert.deepEqual(await sample(),original);await page.mouse.up();await wait();assert.deepEqual(await sample(),brighter);
  await page.screenshot({path:join(shots,'photo-light.png')});
  await click('Cancelar');await click('Herramientas');await click('Mejorar foto',dialog());assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'0');
  const photoCdp=await context.newCDPSession(page),sx=photoBox.x+photoBox.width/2,sy=photoBox.y+photoBox.height/2;
  const photoTouch=(type,pts)=>photoCdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p[0],y:p[1],id:i+30,radiusX:4,radiusY:4,force:1}))});
  await photoTouch('touchStart',[[sx,sy]]);await photoTouch('touchMove',[[sx,sy+45]]);await photoTouch('touchEnd',[]);await wait();assert.equal(await page.getByRole('slider',{name:'Brillo'}).inputValue(),'0');
  await click('Exposición');await photoTouch('touchStart',[[sx-40,sy]]);await photoTouch('touchMove',[[sx+40,sy]]);await photoTouch('touchEnd',[]);await wait();assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'40');
  await photoTouch('touchStart',[[sx-30,sy],[sx+30,sy]]);await photoTouch('touchMove',[[sx-60,sy],[sx+60,sy]]);await photoTouch('touchEnd',[]);await wait();assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'40');
  await click('Aplicar');await click('Ajustar lienzo a pantalla');await wait();
  await click('Deshacer',page.locator('.toolbar'));await click('Herramientas');await click('Mejorar foto',dialog());assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'0');await click('Cancelar');
  await click('Rehacer',page.locator('.toolbar'));await page.waitForFunction(()=>document.querySelector('.project-title small')?.textContent?.includes('Guardado'));await wait();await page.reload();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();await click('Herramientas');await click('Mejorar foto',dialog());assert.equal(await page.getByRole('slider',{name:'Exposición'}).inputValue(),'40');await click('Cancelar');
  await click('Estilos');await click('Monocromo');await wait();const monochrome=await sample();assert.ok(Math.abs(monochrome[0]-monochrome[1])<=1&&Math.abs(monochrome[1]-monochrome[2])<=1);await page.screenshot({path:join(shots,'photo-styles.png')});await click('Cancelar');
  await click('Herramientas');await click('Curvas',dialog());await page.getByRole('slider',{name:'Sombras'}).fill('45');await page.screenshot({path:join(shots,'photo-curves.png')});await click('Cancelar');
  await click('Herramientas');await click('Recortar',dialog());await click('1:1');await wait();assert.equal(await page.locator('.crop-head strong').textContent(),'600 × 600 px');await page.screenshot({path:join(shots,'photo-crop.png')});await click('Aplicar');
  assert.ok((await page.locator('.status-size').textContent()).includes('600 × 600'));await click('Deshacer',page.locator('.toolbar'));await wait();assert.ok((await page.locator('.status-size').textContent()).includes('800 × 600'));
  await click('Herramientas');await click('Mejorar foto',dialog());await page.getByRole('slider',{name:'Exposición'}).fill('0');await click('Aplicar');
  // White balance is an independent tool editing the same non-destructive recipe.
  await click('Herramientas');await click('Balance de blancos',dialog());const warmBefore=await sample();await page.getByRole('slider',{name:'Calidez'}).fill('50');await wait();const warmAfter=await sample();assert.ok(warmAfter[0]>warmBefore[0]&&warmAfter[2]<warmBefore[2]);await click('Aplicar');
  await click('Herramientas');await click('Balance de blancos',dialog());assert.equal(await page.getByRole('slider',{name:'Calidez'}).inputValue(),'50');await click('Cancelar');
  await click('Deshacer',page.locator('.toolbar'));
  // Direct rotation and flip are previewed on the selected layer, apply together once, cancel reverses.
  await click('Herramientas');await click('Girar capa',dialog());await click('Girar 90 grados a la derecha');await wait();await click('Voltear horizontal');await wait();assert.equal(await page.getByRole('slider',{name:'Ángulo de giro'}).inputValue(),'90');assert.equal(await page.getByRole('button',{name:'Voltear horizontal'}).getAttribute('aria-pressed'),'true');await click('Cancelar');
  await click('Herramientas');await click('Girar capa',dialog());assert.equal(await page.getByRole('slider',{name:'Ángulo de giro'}).inputValue(),'0');assert.equal(await page.getByRole('button',{name:'Voltear horizontal'}).getAttribute('aria-pressed'),'false');
  await click('Girar 90 grados a la izquierda');await wait();await click('Voltear vertical');await wait();await click('Aplicar');
  await page.waitForFunction(()=>document.querySelector('.project-title small')?.textContent?.includes('Guardado'));await wait();await page.reload();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();await click('Herramientas');await click('Girar capa',dialog());assert.equal(await page.getByRole('slider',{name:'Ángulo de giro'}).inputValue(),'-90');assert.equal(await page.getByRole('button',{name:'Voltear vertical'}).getAttribute('aria-pressed'),'true');
  await page.getByRole('slider',{name:'Ángulo de giro'}).fill('0');await wait();await click('Voltear vertical');await wait();await click('Aplicar');
  console.log('PASS tool palette 3 columns at 320/390, all 11 reachable, white balance real pixels, direct rotation/flip cancel/apply/persistence');
  console.log('PASS real photo pixels, horizontal swipe, compare hold, cancel, apply, undo/redo, reload, styles, curves and reversible crop');
  await click('Añadir');await dialog().getByRole('button',{name:/^Imagen Elige/}).click();
  const overlay=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d');const g=ctx.createRadialGradient(80,80,24,80,80,70);g.addColorStop(0,'#fb5e46');g.addColorStop(1,'rgba(251,94,70,0)');ctx.fillStyle=g;ctx.fillRect(0,0,160,160);return c.toDataURL('image/png').split(',')[1];}),'base64');
  await page.locator('input[aria-label="Elegir imagen local"]').setInputFiles({name:'Pegatina.png',mimeType:'image/png',buffer:overlay});
  await page.locator('.workspace-status').getByText('Pegatina.png',{exact:true}).waitFor();await wait();console.log('overlay ready');
  await click('Ajustar');
  await change('Centro X','525',dialog());await change('Centro Y','350',dialog());await change('Rotación','90',dialog());
  await change('Opacidad en porcentaje','65',dialog());await click('Voltear horizontal',dialog());
  assert.equal(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue(),'525');
  assert.equal(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue(),'90');
  assert.equal(await dialog().getByRole('textbox',{name:'Opacidad en porcentaje'}).inputValue(),'65');
  // Every explicit alignment uses the rotated/flipped layer's bounds; retain the unaffected axis.
  const alignments=[
    ['Alinear a la izquierda del lienzo','Centro X',80],
    ['Centrar horizontalmente en el lienzo','Centro X',400],
    ['Alinear a la derecha del lienzo','Centro X',720],
    ['Alinear arriba del lienzo','Centro Y',80],
    ['Centrar verticalmente en el lienzo','Centro Y',300],
    ['Alinear abajo del lienzo','Centro Y',520],
  ];
  for(const [button,field,value] of alignments){
    await click(button,dialog());await wait();assert.equal(Number(await dialog().getByRole('textbox',{name:field}).inputValue()),value);
    assert.equal(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue(),'90');
  }
  await change('Centro X','525',dialog());await change('Centro Y','350',dialog());
  await page.screenshot({path:join(shots,'inspector.png')});console.log('inspector edited');
  await closeSheet();
  // Move selected overlay by a direct drag. Its position is the document projection on the fitted stage.
  const size=await page.locator('lm-stage canvas').boundingBox(),fit=Math.min((size.width-60)/800,(size.height-60)/600);
  const startX=size.x+(size.width-800*fit)/2+525*fit,startY=size.y+(size.height-600*fit)/2+350*fit;
  // The top edge of a 90° rectangle is at screen right; the grip is 34 px farther.
  const radius=80*fit+34;
  await page.mouse.move(startX+radius,startY);await page.mouse.down();await page.mouse.move(startX+radius*Math.SQRT1_2,startY+radius*Math.SQRT1_2,{steps:8});await page.mouse.up();await wait();
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),135);
  assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue()),525);
  assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro Y'}).inputValue()),350);
  await closeSheet();await click('Deshacer',page.locator('.toolbar'));await wait();await click('Ajustar');
  assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),90);
  await closeSheet();await click('Rehacer',page.locator('.toolbar'));await click('Ajustar');
  assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),135);
  await closeSheet();await click('Deshacer',page.locator('.toolbar'));
  // True touch cancellation must not retain a preview, nor add an undo history state.
  const rotationCdp=await context.newCDPSession(page);
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:startX+radius,y:startY,id:11}]});
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:startX+radius*.7,y:startY+radius*.7,id:11}]});
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),90);await closeSheet();
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:startX+radius,y:startY,id:12}]});
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:startX+radius*Math.cos(Math.PI/6),y:startY+radius/2,id:12}]});
  await rotationCdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait();await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),120);await closeSheet();
  await click('Deshacer',page.locator('.toolbar'));await wait();
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),90);await closeSheet();
  console.log('PASS six alignments, mouse/touch rotation, one-step undo/redo and cancelled touch');

  await page.mouse.move(startX,startY);await page.mouse.down();await page.mouse.move(startX+24,startY+12,{steps:8});await page.mouse.up();await wait();
  await click('Ajustar');const x=Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue());const y=Number(await dialog().getByRole('textbox',{name:'Centro Y'}).inputValue());assert.ok(x>540,'direct move failed: '+x);await closeSheet();
  console.log('move complete',x);await click('Deshacer',page.locator('.toolbar'));await click('Ajustar');assert.equal(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue(),'525');await closeSheet();
  await click('Rehacer',page.locator('.toolbar'));await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue()),x);await closeSheet();
  // Proportional corner resize on the selected rotated/flipped layer, opposite corner anchored.
  const cornerX=size.x+(size.width-800*fit)/2+(x+80)*fit,cornerY=size.y+(size.height-600*fit)/2+(y+80)*fit;
  await page.mouse.move(cornerX,cornerY);await page.mouse.down();await page.mouse.move(cornerX+16,cornerY+16,{steps:8});await page.mouse.up();await wait();
  await click('Ajustar');const resized=Number(await dialog().getByRole('textbox',{name:'Ancho'}).inputValue());assert.ok(resized>180,'corner resize failed '+resized);assert.equal(Number(await dialog().getByRole('textbox',{name:'Alto'}).inputValue()),resized);await closeSheet();
  await click('Deshacer',page.locator('.toolbar'));await click('Ajustar');assert.equal(await dialog().getByRole('textbox',{name:'Ancho'}).inputValue(),'160');await closeSheet();
  // Two actual touch pointers via Chromium DevTools exercise the pinch gesture, not the zoom buttons.
  const cdp=await context.newCDPSession(page),cx=size.x+size.width/2,cy=size.y+size.height/2;
  const touch=(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p[0],y:p[1],id:i,radiusX:4,radiusY:4,force:1}))});
  await touch('touchStart',[[cx-35,cy],[cx+35,cy]]);
  await touch('touchMove',[[cx-52,cy],[cx+52,cy]]);
  await touch('touchMove',[[cx-70,cy],[cx+70,cy]]);
  await touch('touchEnd',[]);await wait();
  const pinchZoom=await page.getByRole('button',{name:'Controles de zoom'}).textContent();
  assert.ok(Number.parseInt(pinchZoom)>150,'pinch zoom did not change: '+pinchZoom);
  await click('Ajustar lienzo a pantalla');
  console.log('resize and pinch passed',resized,pinchZoom);
  // Zoom does not enter history or modify layer geometry.
  await click('Controles de zoom');await click('Acercar',dialog());await click('Acercar',dialog());await closeSheet();await click('Ajustar lienzo a pantalla');
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue()),x);await closeSheet();
  await click('Añadir');await dialog().getByRole('button',{name:/^Texto Tipografía/}).click();await dialog().waitFor();await change('Contenido de texto','Una composición local',dialog());await closeSheet();
  await click('Añadir');await click('Elipse',dialog());await dialog().waitFor();await closeSheet();
  await page.getByRole('button',{name:/^Capas ?4$/}).click();await dialog().waitFor();
  await click('Bloquear Círculo',dialog());
  await click('Ocultar Círculo',dialog());await click('Mostrar Círculo',dialog());await click('Desbloquear Círculo',dialog());
  await click('Bajar capa',dialog());await click('Subir capa',dialog());await click('Duplicar capa',dialog());await click('Eliminar capa',dialog());await closeSheet();
  console.log('layer ops complete');
  await click('Lienzo');await change('Ancho del lienzo','8192',dialog());await change('Alto del lienzo','8192',dialog());
  await wait();console.log('invalid canvas',await dialog().getByRole('textbox',{name:'Ancho del lienzo'}).inputValue(),await dialog().getByRole('textbox',{name:'Alto del lienzo'}).inputValue(),await dialog().getByRole('button',{name:'Aplicar al lienzo'}).isDisabled());await page.screenshot({path:join(shots,'invalid-canvas.png')});assert.equal(await dialog().getByRole('button',{name:'Aplicar al lienzo'}).isDisabled(),true);
  await change('Ancho del lienzo','1000',dialog());await change('Alto del lienzo','700',dialog());
  await click('Aplicar al lienzo',dialog());await wait();assert.ok((await page.locator('.status-size').textContent()).includes('1000 × 700'));
  await click('Deshacer',page.locator('.toolbar'));await wait();assert.ok((await page.locator('.status-size').textContent()).includes('800 × 600'));
  await click('Exportar');await dialog().waitFor();
  assert.equal(await dialog().getByRole('textbox',{name:'Ancho de exportación'}).inputValue(),'800');
  await click('50%',dialog());await wait();assert.equal(await dialog().getByRole('textbox',{name:'Ancho de exportación'}).inputValue(),'400');assert.equal(await dialog().getByRole('textbox',{name:'Alto de exportación'}).inputValue(),'300');
  await click('Original',dialog());await wait();
  const downloaded=page.waitForEvent('download');await click('Exportar PNG',dialog());const png=await downloaded;const pngPath=join(shots,'export.png');await png.saveAs(pngPath);
  console.log('download png');const pngData=await px(pngPath,'image/png');assert.deepEqual([pngData.width,pngData.height,pngData.corner[3]],[800,600,255]);await wait();
  await dialog().getByRole('button',{name:/^JPEG\b/}).click();await dialog().getByRole('button',{name:'Relleno JPEG #FFDD9C'}).click();
  const jpgDownload=page.waitForEvent('download');await click('Exportar JPEG',dialog());const jpg=await jpgDownload;const jpgPath=join(shots,'export.jpg');await jpg.saveAs(jpgPath);
  const jpgData=await px(jpgPath,'image/jpeg');assert.deepEqual([jpgData.width,jpgData.height,jpgData.corner[3]],[800,600,255]);assert.ok(Math.abs(jpgData.corner[0]-52)<8&&Math.abs(jpgData.corner[1]-86)<8&&Math.abs(jpgData.corner[2]-172)<8);
  await wait();const backupDownload=page.waitForEvent('download');await click('Exportar copia de proyecto',dialog());const backup=await backupDownload;const backupPath=join(shots,'project.json');await backup.saveAs(backupPath);
  console.log('downloaded all');const data=JSON.parse(await readFile(backupPath,'utf8'));assert.equal(data.manifest.schemaVersion,2);assert.equal(data.manifest.project.layers.length,4);assert.equal(data.manifest.project.assets.length,2);
  await wait();await closeSheet();await page.reload();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();
  await page.getByRole('button',{name:/^Capas ?4$/}).click();await click('Seleccionar Pegatina.png',dialog());await closeSheet();await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue()),x);await closeSheet();
  // Keyboard alternative for the rotation handle, and save/reload on an actual edit.
  await page.locator('lm-stage canvas').focus();await page.keyboard.press(']');await wait();
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),91);await closeSheet();
  await page.reload();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();
  await page.getByRole('button',{name:/^Capas ?4$/}).click();await click('Seleccionar Pegatina.png',dialog());await closeSheet();
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Rotación'}).inputValue()),91);await change('Rotación','90',dialog());await closeSheet();
  console.log('PASS keyboard rotation and persisted angular edit');
  // Isolate the actual soft-alpha overlay after close/reopen, and inspect exported image pixels.
  await click('Volver a proyectos');await page.getByRole('heading',{name:'Proyectos',exact:true}).waitFor();
  await page.getByRole('button',{name:'Abrir Imagen demo',exact:true}).click();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();
  await page.getByRole('button',{name:/^Capas ?4$/}).click();
  await click('Seleccionar Pegatina.png',dialog());
  await click('Ocultar Imagen demo.png',dialog());await click('Ocultar Texto',dialog());await click('Ocultar Círculo',dialog());await closeSheet();
  await click('Ajustar');assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro X'}).inputValue()),x);
  await click('Modo de fusión',dialog());await click('Multiplicar',dialog());await wait();assert.ok((await dialog().getByRole('button',{name:'Modo de fusión'}).textContent()).includes('Multiplicar'));
  await click('Modo de fusión',dialog());await click('Normal',dialog());await closeSheet();
  await click('Exportar');const alphaDownload=page.waitForEvent('download');await click('Exportar PNG',dialog());const alpha=await alphaDownload;const alphaPath=join(shots,'soft-alpha.png');await alpha.saveAs(alphaPath);
  const alphaStats=await page.evaluate(async bytes=>{const b=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data;const levels=new Set(),alpha=new Uint8Array(d.length/4);let min=255,max=0;for(let i=3,j=0;i<d.length;i+=4,j++){alpha[j]=d[i];levels.add(d[i]);min=Math.min(min,d[i]);max=Math.max(max,d[i]);}const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',alpha)),v=>v.toString(16).padStart(2,'0')).join('');b.close();return {w:c.width,h:c.height,min,max,levels:levels.size,hash};},[...(await readFile(alphaPath))]);
  assert.deepEqual([alphaStats.w,alphaStats.h,alphaStats.min],[800,600,0]);assert.ok(alphaStats.max>=160&&alphaStats.max<=168&&alphaStats.levels>60,JSON.stringify(alphaStats));
  await click('Formato WebP',dialog());await dialog().getByRole('slider',{name:'Calidad WebP'}).fill('80');
  const webpDownload=page.waitForEvent('download');await click('Exportar WebP',dialog());const webp=await webpDownload;const webpPath=join(shots,'soft-alpha.webp');await webp.saveAs(webpPath);
  const webpBytes=await readFile(webpPath);assert.equal(webpBytes.toString('ascii',0,4),'RIFF');assert.equal(webpBytes.toString('ascii',8,12),'WEBP');
  const webpStats=await page.evaluate(async bytes=>{const b=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/webp'})),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data;const levels=new Set(),alpha=new Uint8Array(d.length/4);let min=255,max=0;for(let i=3,j=0;i<d.length;i+=4,j++){alpha[j]=d[i];levels.add(d[i]);min=Math.min(min,d[i]);max=Math.max(max,d[i]);}const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',alpha)),v=>v.toString(16).padStart(2,'0')).join('');b.close();return {w:c.width,h:c.height,min,max,levels:levels.size,hash};},[...webpBytes]);
  assert.deepEqual(webpStats,alphaStats,'WebP preserves soft-alpha levels from real composition');
  console.log('PASS WebP soft-alpha overlay matches PNG dimensions and alpha levels',webpStats);

  await dialog().getByRole('button',{name:/^JPEG\b/}).click();await dialog().getByRole('button',{name:'Relleno JPEG #FFDD9C'}).click();const matteDownload=page.waitForEvent('download');await click('Exportar JPEG',dialog());const matte=await matteDownload;const mattePath=join(shots,'isolated-matte.jpg');await matte.saveAs(mattePath);
  const mattePixel=await px(mattePath,'image/jpeg');assert.ok(mattePixel.corner[3]===255&&Math.abs(mattePixel.corner[0]-255)<8&&Math.abs(mattePixel.corner[1]-221)<8&&Math.abs(mattePixel.corner[2]-156)<8);
  await closeSheet();await page.getByRole('button',{name:/^Capas ?4$/}).click();
  await click('Mostrar Imagen demo.png',dialog());await click('Mostrar Texto',dialog());await click('Mostrar Círculo',dialog());await click('Seleccionar Pegatina.png',dialog());await closeSheet();
  console.log('PASS soft-alpha overlay after closing/reopening; dimensions and alpha levels',alphaStats);

  await page.setViewportSize({width:320,height:568});await wait();assert.ok((await overflow()).document<=320);await page.screenshot({path:join(shots,'editor-320.png')});
  await click('Herramientas');await click('Curvas',dialog());await wait();assert.ok((await overflow()).document<=320);
  const applyBox=await page.getByRole('button',{name:'Aplicar',exact:true}).boundingBox();assert.ok(applyBox&&applyBox.y>=0&&applyBox.y+applyBox.height<=568&&applyBox.height>=48,JSON.stringify(applyBox));
  await page.screenshot({path:join(shots,'photo-320.png')});await click('Cancelar');
  await click('Ajustar');assert.ok((await overflow()).document<=320);
  const alignment=dialog().getByRole('group',{name:'Alineación al lienzo'});
  await alignment.scrollIntoViewIfNeeded();
  const geometry=await alignment.getByRole('button').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}}));
  assert.equal(geometry.length,6);assert.ok(geometry.every(b=>b.left>=0&&b.right<=320&&b.width>=48&&b.height>=48),JSON.stringify(geometry));
  await page.screenshot({path:join(shots,'precision-320.png')});
  await click('Alinear abajo del lienzo',dialog());await wait();
  assert.equal(Number(await dialog().getByRole('textbox',{name:'Centro Y'}).inputValue()),520);
  await change('Centro Y',String(y),dialog());await closeSheet();
  console.log('PASS lowest alignment target reachable and actionable at 320px');
  // Wide responsive layout and actual sidebars.
  await page.setViewportSize({width:1440,height:900});await wait();assert.ok((await overflow()).document<=1440);assert.equal(await page.locator('.layer-side').isVisible(),true);assert.equal(await page.locator('.inspector-side').isVisible(),true);await page.screenshot({path:join(shots,'editor-1440.png')});
  await page.setViewportSize({width:1024,height:768});await wait();assert.ok((await overflow()).document<=1024);await page.screenshot({path:join(shots,'editor-1024.png')});
  // Actual dark preference through the application Settings route.
  await click('Volver a proyectos');await page.getByRole('heading',{name:'Proyectos',exact:true}).waitFor();
  await page.getByRole('link',{name:'Ajustes',exact:true}).click();await click('Oscuro');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  assert.equal(await page.locator('html').getAttribute('data-atr-theme'),'dark');
  assert.equal(await page.locator('html').getAttribute('tuiTheme'),'dark');
  await page.getByRole('link',{name:'Proyectos',exact:true}).click();
  await page.getByRole('button',{name:'Abrir Imagen demo',exact:true}).click();await page.getByRole('button',{name:'Exportar',exact:true}).waitFor();await wait();
  await page.screenshot({path:join(shots,'editor-dark-1024.png')});
  await page.setViewportSize({width:768,height:900});await wait();assert.ok((await overflow()).document<=768);await page.screenshot({path:join(shots,'editor-dark-768.png')});
  await page.setViewportSize({width:390,height:660});await wait();assert.ok((await overflow()).document<=390);await page.screenshot({path:join(shots,'editor-dark-390.png')});
  await page.getByRole('button',{name:/^Capas ?4$/}).click();await dialog().waitFor();await wait();await page.screenshot({path:join(shots,'layers-dark.png')});await closeSheet();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({pass:true,shots,pngData,jpgData,layerMoveX:x,errors,external},null,2));
}finally{await context.close();await browser.close();await new Promise(r=>server.close(r));}
