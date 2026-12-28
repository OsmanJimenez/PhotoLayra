import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITS,DomainError,createProject,validateProject,validateAsset,validateExportSize,validateBackupManifest,createBackupManifest,parseBackupManifest,
  addAsset,createRasterLayer,createTextLayer,createShapeLayer,addLayer,updateLayer,duplicateLayer,moveLayer,removeLayer,removeUnusedAssets,
  resizeProject,setProjectBackground,renameProject,createHistory,commit,undo,redo,canUndo,canRedo,historyAssetIds,
  fitSize,pointInLayer,layerBounds,localToCanvas,canvasToLocal,snapPosition,snapRotation,normalizeRotation,defaultTransform,
} from '../src/app/domain/index.ts';
import type { Asset, Project } from '../src/app/domain/index.ts';

const a:Asset={id:'img_1',name:'Ejemplo.png',mime:'image/png',width:4000,height:3000,bytes:1_000_000};
const p0=()=>createProject('p1','Mi composición',4000,3000);
function imageProject():Project{
  const p=addAsset(p0(),a);
  return addLayer(p,createRasterLayer(p,a,'layer_1'));
}
const throwsCode=(operation:()=>unknown,code:string)=>assert.throws(operation,(e:unknown)=>e instanceof DomainError&&e.code===code);
test('4K photographs retained at original 12MP size, transparent background',()=>{
  const p=imageProject();
  assert.deepEqual([p.width,p.height,p.layers[0].width,p.layers[0].height,p.background],[4000,3000,4000,3000,null]);
  assert.deepEqual(validateProject(p),p);
});
test('canvas/export enforce 20MP and side bounds including huge/NaN/fractional dimensions',()=>{
  assert.deepEqual(validateExportSize(4000,5000),{width:4000,height:5000});
  throwsCode(()=>createProject('x','test',5000,5000),'limit');
  for(const w of [NaN,Infinity,1.5,'100',null])assert.throws(()=>validateExportSize(w,100));
  throwsCode(()=>validateExportSize(8193,1),'limit');
});
test('asset MIME, bytes, IDs, dimensions strictly checked, SVG/URI/traversal blocked',()=>{
  for(const patch of [{mime:'image/svg+xml'},{mime:'https://host/png'},{id:'../a'},{id:'constructor'},{width:0},{bytes:LIMITS.assetBytes+1},{bytes:0},{width:NaN},{width:5000,height:5000},{url:'https://host/png'}]){
    assert.throws(()=>validateAsset({...a,...patch}));
  }
});
test('asset budgets are charged once for duplicated layer; total unique image pixel cap enforced',()=>{
  let p=imageProject();
  for(let i=0;i<3;i++)p=addAsset(p,{...a,id:'asset_'+i});
  assert.equal(p.assets.length,4);
  throwsCode(()=>addAsset(p,{...a,id:'asset_4'}),'limit');
  p=duplicateLayer(p,'layer_1','copy');
  assert.equal(p.assets.length,4);
  assert.equal(p.layers.length,2);
});
test('asset byte cap includes unused unique images',()=>{
  let p=p0();
  for(let i=0;i<3;i++)p=addAsset(p,{...a,id:'k_'+i,width:100,height:100,bytes:LIMITS.assetBytes});
  throwsCode(()=>addAsset(p,{...a,id:'extra',width:10,height:10,bytes:1}),'limit');
});
test('duplicate asset and layer ID, missing raster asset rejected',()=>{
  const p=imageProject();
  throwsCode(()=>addAsset(p,a),'duplicate');
  throwsCode(()=>addLayer(p,p.layers[0]),'duplicate');
  throwsCode(()=>validateProject({...p,assets:[]}),'missing');
});
test('layer count bounded at 12',()=>{
  let p=p0();
  for(let i=0;i<LIMITS.maxLayers;i++) p=addLayer(p,createShapeLayer(p,'s'+i));
  throwsCode(()=>addLayer(p,createShapeLayer(p,'s13')),'limit');
});
test('strict schema rejects unknown fields, invalid colors and schema version, accessors',()=>{
  const p=p0();
  throwsCode(()=>validateProject({...p,schemaVersion:99}),'version');
  assert.throws(()=>validateProject({...p,unknown:1}));
  assert.throws(()=>setProjectBackground(p,'url(https://bad)'));
  let called=false;
  const malicious={...p};
  Object.defineProperty(malicious,'name',{enumerable:true,get(){called=true;throw Error('should not execute');}});
  assert.throws(()=>validateProject(malicious));
  assert.equal(called,false);
});
test('text and shape validation allow only safe literal fonts/colors and max text size',()=>{
  const p=p0();
  const t=createTextLayer(p,'t','Texto útil');
  const s=createShapeLayer(p,'s','ellipse','#629afe');
  const result=addLayer(addLayer(p,t),s);
  assert.equal(result.layers[1].kind,'shape');
  assert.throws(()=>updateLayer(result,'t',{fontFamily:'url(x)'} as never));
  assert.throws(()=>updateLayer(result,'t',{text:'a'.repeat(LIMITS.maxTextLength+1)}));
  assert.throws(()=>updateLayer(result,'s',{opacity:2}));
  assert.throws(()=>updateLayer(result,'t',{color:'#abc'}));
});
test('layer edits preserve original, normalize rotation, lock gates manipulation and support visibility',()=>{
  const p=imageProject();
  const moved=updateLayer(p,'layer_1',{x:50,rotation:390,flipX:true,opacity:0.75});
  assert.equal(moved.layers[0].rotation,30);assert.equal(p.layers[0].x,2000);
  const locked=updateLayer(moved,'layer_1',{locked:true});
  throwsCode(()=>updateLayer(locked,'layer_1',{width:100}),'locked');
  throwsCode(()=>removeLayer(locked,'layer_1'),'locked');
  assert.equal(updateLayer(locked,'layer_1',{visible:false}).layers[0].visible,false);
});
test('duplicate inserted above original, reorder bottom-to-top, remove unused metadata explicitly',()=>{
  const p=imageProject(),two=duplicateLayer(p,'layer_1','copy');
  const moved=moveLayer(two,'copy',0);
  assert.deepEqual(moved.layers.map(l=>l.id),['copy','layer_1']);
  const empty=removeLayer(removeLayer(moved,'layer_1'),'copy');
  assert.equal(empty.assets.length,1);
  assert.equal(removeUnusedAssets(empty).assets.length,0);
});
test('resize artboard centers layer without scaling; optional fixed pixel origin',()=>{
  const p=imageProject();
  const sized=resizeProject(p,3000,2000);
  assert.deepEqual([sized.layers[0].x,sized.layers[0].y,sized.layers[0].width],[1500,1000,4000]);
  assert.equal(resizeProject(p,3000,2000,false).layers[0].x,2000);
});
test('backup exact manifest and references roundtrip with no payload in metadata, invalid path/extra rejected',()=>{
  const p=imageProject(),m=createBackupManifest(p);
  assert.deepEqual(validateBackupManifest(m),m);
  assert.deepEqual(parseBackupManifest(JSON.stringify(m)),m);
  assert.equal(m.files[0].path,'assets/img_1.png');
  for(const files of [[],[...m.files,...m.files],[{assetId:a.id,path:'../bad.png'}],[{assetId:a.id,path:'https://bad/png'}]]){
    assert.throws(()=>validateBackupManifest({...m,files}));
  }
  assert.throws(()=>validateBackupManifest({...m,extra:'a'}));
  assert.throws(()=>parseBackupManifest('{'));
  assert.throws(()=>parseBackupManifest(' '.repeat(LIMITS.maxManifestBytes+1)));
});
test('fit dimensions and transform inverse preserve precision, flips applied before clockwise rotation',()=>{
  assert.deepEqual(fitSize({width:4000,height:3000},{width:2000,height:2000}),{width:2000,height:1500});
  assert.deepEqual(fitSize({width:100,height:100},{width:200,height:200}),{width:100,height:100});
  const layer={...defaultTransform(300,500,90,180),rotation:67,flipX:true};
  const point={x:8,y:-23};
  const result=canvasToLocal(layer,localToCanvas(layer,point));
  assert.ok(Math.abs(result.x-point.x)<1e-9 && Math.abs(result.y-point.y)<1e-9);
});
test('point in rotated layer, hidden/transparent excluded, bounds swapped for 90°',()=>{
  const l={...defaultTransform(100,100,80,40),rotation:90};
  const b=layerBounds(l);
  assert.ok(Math.abs(b.width-40)<1e-9 && Math.abs(b.height-80)<1e-9);
  assert.ok(pointInLayer(l,{x:100,y:139}));
  assert.ok(!pointInLayer(l,{x:125,y:100}));
  assert.ok(!pointInLayer({...l,visible:false},{x:100,y:100}));
  assert.ok(!pointInLayer({...l,opacity:0},{x:100,y:100}));
});
test('snap center and edges to artboard or other layer; no snap beyond tolerance, angle normalization',()=>{
  const l=defaultTransform(30,30,20,20);
  const canvas={width:100,height:100};
  assert.deepEqual(snapPosition(l,{x:49,y:11},canvas,[],2),{x:50,y:10,guidesX:[50],guidesY:[0]});
  assert.deepEqual(snapPosition(l,{x:68,y:75},canvas,[],2),{x:68,y:75,guidesX:[],guidesY:[]});
  const neighbor=defaultTransform(70,80,20,20);
  const snap=snapPosition(l,{x:59,y:59},canvas,[neighbor],2);
  assert.equal(snap.x,60);assert.equal(snap.y,60);
  assert.equal(snapRotation(43),45);assert.equal(snapRotation(41),41);assert.equal(normalizeRotation(390),30);
});
test('history immutability, cap 30 revisions and undo redo',()=>{
  const p=p0();
  let h=createHistory(p);
  for(let i=0;i<35;i++)h=commit(h,renameProject(h.present,'Version '+i));
  assert.equal(h.past.length,LIMITS.history);
  assert.equal(p.name,'Mi composición');
  assert.ok(Object.isFrozen(h.present)&&Object.isFrozen(h.present.layers)&&Object.isFrozen(h.past));
  assert.ok(canUndo(h));
  h=undo(h);
  assert.equal(h.present.name,'Version 33');
  assert.ok(canRedo(h));
  assert.equal(redo(h).present.name,'Version 34');
  assert.equal(commit(h,h.present),h);
  assert.equal(commit(h,renameProject(h.present,'Nueva')).future.length,0);
});
test('history blob GC includes metadata removed from current project but needed for undo or redo',()=>{
  const p=imageProject();
  let h=createHistory(p);
  h=commit(h,removeUnusedAssets(removeLayer(p,'layer_1')));
  assert.equal(h.present.assets.length,0);
  assert.deepEqual([...historyAssetIds(h)],['img_1']);
  assert.deepEqual(undo(h).present,p);
});
