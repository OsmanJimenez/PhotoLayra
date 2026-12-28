import test from 'node:test';
import assert from 'node:assert/strict';
import {alignToCanvas,defaultTransform,layerBounds,createProject,createShapeLayer,addLayer,updateLayer,createHistory,commit,undo,redo} from '../src/app/domain/index.ts';
import type {CanvasAlignment} from '../src/app/domain/index.ts';
const canvas={width:800,height:600};
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
test('all six artboard anchors align rotated, mirrored, oversized and ordinary rectangles precisely',()=>{
 for(const rotation of [0,33,90,-179])for(const flipX of [true,false])for(const flipY of [true,false])for(const width of [160,1200]){
  const layer={...defaultTransform(223,441,width,80),rotation,flipX,flipY};
  for(const key of ['left','centerX','right','top','centerY','bottom'] as const){
   const patch=alignToCanvas(layer,canvas,key),b=layerBounds({...layer,...patch});
   switch(key){
    case 'left':close(b.left,0);break;
    case 'centerX':close(patch.x,400);break;
    case 'right':close(b.right,800);break;
    case 'top':close(b.top,0);break;
    case 'centerY':close(patch.y,300);break;
    case 'bottom':close(b.bottom,600);break;
   }
   if(['left','centerX','right'].includes(key))close(patch.y,layer.y);else close(patch.x,layer.x);
   close(layer.x,223);close(layer.y,441);assert.equal(layer.rotation,rotation);assert.equal(layer.width,width);
  }
 }
});
test('alignment and angular history modify only the chosen layer, preserve originals, and undo/redo',()=>{
 let p=createProject('p','Proyecto',800,600);
 p=addLayer(addLayer(p,createShapeLayer(p,'a')),createShapeLayer(p,'b'));
 p=updateLayer(p,'a',{rotation:43,flipX:true,opacity:.75});
 let history=createHistory(p);
 const a=p.layers[0];const next=updateLayer(p,a.id,alignToCanvas(a,p,'right'));
 history=commit(history,next);
 assert.equal(history.past.length,1);assert.deepEqual(next.layers[1],p.layers[1]);assert.equal(next.layers[0].opacity,.75);
 const rotated=updateLayer(next,a.id,{rotation:-179});
 history=commit(history,rotated);
 history=undo(history);assert.deepEqual(history.present,next);
 history=undo(history);assert.deepEqual(history.present,p);
 history=redo(redo(history));assert.deepEqual(history.present,rotated);
});
test('invalid artboard or alignment fails instead of changing coordinates',()=>{
 const layer=defaultTransform(100,100,50,80);
 assert.throws(()=>alignToCanvas(layer,{width:NaN,height:100},'left'));
 assert.throws(()=>alignToCanvas(layer,canvas,'unknown' as CanvasAlignment));
});
