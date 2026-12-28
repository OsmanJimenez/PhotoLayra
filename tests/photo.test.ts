import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPhotoEdits,photoDefaults,patchPhoto,PHOTO_PRESETS,photoCurve,validateProject,validateBackupManifest,createBackupManifest,createProject,addAsset,addLayer,createRasterLayer,updateLayer,createHistory,commit,undo,redo,cropProject} from '../src/app/domain/index.ts';
const make=()=>new Uint8ClampedArray([20,40,60,0,80,100,120,128,20,20,20,255,210,210,210,255]);
const render=(patch:Partial<ReturnType<typeof photoDefaults>>)=>{const d=make();applyPhotoEdits(d,4,1,{...photoDefaults(),...patch});return d;};
const p0=createProject('photo','Foto',800,600),asset={id:'image',name:'Foto.png',mime:'image/png' as const,width:800,height:600,bytes:123};
const input=addLayer(addAsset(p0,asset),createRasterLayer(p0,asset,'layer'));
test('neutral recipe is byte-exact; all styles preserve the alpha and transparent source',()=>{
 assert.deepEqual(render({}),make());
 for(const preset of PHOTO_PRESETS){const d=render(preset.edits);assert.deepEqual([...d.slice(0,4)], [...make().slice(0,4)]);assert.deepEqual([d[7],d[11],d[15]],[128,255,255]);}
});
test('each optical parameter changes a predictable sample, without changing alpha',()=>{
 const before=make();
 assert.ok(render({exposure:40})[4]>before[4]);assert.ok(render({brightness:20})[4]>before[4]);
 assert.ok(render({contrast:30})[8]<before[8]);assert.ok(render({saturation:-100})[4]===render({saturation:-100})[5]);
 assert.ok(render({shadows:40})[8]>before[8]);assert.ok(render({highlights:-40})[12]<before[12]);
 assert.ok(render({warmth:40})[4]>before[4]&&render({warmth:40})[6]<before[6]);
 assert.ok(render({tint:40})[5]<before[5]);assert.ok(render({ambiance:40})[8]>before[8]);
 assert.ok(render({curveLow:45})[8]>before[8]);
});
test('curve is monotonic, clamped and defaults to identity',()=>{
 for(let i=0;i<256;i++) assert.ok(Math.abs(photoCurve(i,photoDefaults())-i)<1e-8);
 const e=patchPhoto(photoDefaults(),'curveLow',100);assert.equal(e.curveLow,50);
 for(let i=1;i<256;i++)assert.ok(photoCurve(i,e)>=photoCurve(i-1,e));
});
test('vignette affects edge, not center, and spatial detail enhances a real adjacent contrast',()=>{
 const d=new Uint8ClampedArray(9*9*4);for(let i=0;i<d.length;i+=4){d[i]=d[i+1]=d[i+2]=140;d[i+3]=255;}
 applyPhotoEdits(d,9,9,{...photoDefaults(),vignette:-100});
 assert.ok(d[0]<d[(4*9+4)*4]);assert.equal(d[(4*9+4)*4],140);
 const edge=new Uint8ClampedArray([60,60,60,255,120,120,120,255,180,180,180,255]);
 applyPhotoEdits(edge,3,1,{...photoDefaults(),sharpness:100});assert.ok(edge[0]<60&&edge[8]>180);
});
test('v1 local project and backup migrate losslessly; v2 rejects missing, extra or invalid recipe',()=>{
 const v1=JSON.parse(JSON.stringify(input));v1.schemaVersion=1;delete v1.layers[0].edits;delete v1.layers[0].blend;
 const restored=validateProject(v1);assert.deepEqual(restored,input);
 const oldBackup={...createBackupManifest(input),schemaVersion:1,project:v1};
 assert.deepEqual(validateBackupManifest(oldBackup).project,input);
 assert.throws(()=>validateBackupManifest({...oldBackup,schemaVersion:2}));
 for(const edits of [{...photoDefaults(),exposure:101},{...photoDefaults(),exposure:NaN},{...photoDefaults(),extra:1},{...photoDefaults(),curveLow:70}])assert.throws(()=>validateProject({...input,layers:[{...input.layers[0],edits}]}));
 assert.throws(()=>validateProject({...v1,schemaVersion:2}));
});
test('per-layer recipe is immutable, can be undone/redone, and locked layers reject edits',()=>{
 const next=updateLayer(input,'layer',{edits:{...photoDefaults(),brightness:20}});
 const history=commit(createHistory(input),next);assert.deepEqual(undo(history).present,input);assert.deepEqual(redo(undo(history)).present,next);
 assert.equal(Object.isFrozen((history.present.layers[0] as any).edits),true);assert.deepEqual(input.layers[0],createRasterLayer(input,asset,'layer'));
 const locked=updateLayer(input,'layer',{locked:true});assert.throws(()=>updateLayer(locked,'layer',{edits:{...photoDefaults(),brightness:20}}));
});
test('crop translates layer origin without changing source asset, alpha or layer sizes',()=>{
 const cropped=cropProject(input,100,20,50,80);assert.deepEqual([cropped.width,cropped.height],[650,500]);
 assert.deepEqual([cropped.layers[0].x,cropped.layers[0].y,cropped.layers[0].width,cropped.layers[0].height],[300,280,800,600]);
 assert.deepEqual(cropped.assets,input.assets);assert.throws(()=>cropProject(input,800,0,0,0));assert.throws(()=>cropProject(input,-1,0,0,0));
});

test('selective light changes only the feathered image region, retains alpha',()=>{
 const d=new Uint8ClampedArray(9*9*4);for(let i=0;i<d.length;i+=4){d[i]=d[i+1]=d[i+2]=100;d[i+3]=128;}
 applyPhotoEdits(d,9,9,{...photoDefaults(),localExposure:45,localRadius:30});
 assert.equal(d[0],100);assert.ok(d[(4*9+4)*4]>160);assert.equal(d[(4*9+4)*4+3],128);
});

test('blend mode is per raster, strictly validated and preserved in history',()=>{
 const next=updateLayer(input,'layer',{blend:'multiply'});assert.equal((next.layers[0] as any).blend,'multiply');
 assert.throws(()=>updateLayer(input,'layer',{blend:'invalid' as any}));
 assert.deepEqual(undo(commit(createHistory(input),next)).present,input);
});
