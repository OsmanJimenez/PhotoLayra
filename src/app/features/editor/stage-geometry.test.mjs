import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultTransform,layerCorners} from '../../domain/index.ts';
import {anchoredPan,canvasToScreen,clampPan,nearestCorner,resizeFromCorner,screenToCanvas,viewportFor} from './stage-geometry.ts';

const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-7,message??actual+' differs from '+expected);
test('fit and forward/inverse screens preserve original document coordinates',()=>{
  const viewport={width:320,height:430},artboard={width:4000,height:3000};
  const view=viewportFor(viewport,artboard,1,{x:0,y:0});
  const pixel={x:3210.5,y:2100.25};
  const result=screenToCanvas(view,canvasToScreen(view,pixel));
  close(result.x,pixel.x);close(result.y,pixel.y);
  assert.ok(view.origin.x>0&&view.origin.y>0);
});
test('pinch/zoom anchors maintain point when reachable',()=>{
  const viewport={width:390,height:500},artboard={width:1024,height:768},focus={x:150,y:200};
  const previous=viewportFor(viewport,artboard,1,{x:0,y:0});
  const anchored=screenToCanvas(previous,focus);
  const pan=anchoredPan(viewport,artboard,3,focus,anchored);
  const next=viewportFor(viewport,artboard,3,pan);
  const actual=canvasToScreen(next,anchored);
  close(actual.x,focus.x);close(actual.y,focus.y);
});
test('extreme pan keeps at least 24 px of artboard accessible',()=>{
  const viewport={width:390,height:500},artboard={width:400,height:400};
  const pan=clampPan(viewport,artboard,6,{x:1e6,y:-1e6});
  const v=viewportFor(viewport,artboard,6,pan);
  assert.ok(v.origin.x<=viewport.width-24+1e-7);
  assert.ok(v.origin.y+v.scale*artboard.height>=24-1e-7);
});
test('resize opposite corner fixed and aspect preserved for every corner with rotation and flips',()=>{
  for(const flipX of [true,false])for(const flipY of [true,false])for(const corner of [0,1,2,3]){
    const layer={...defaultTransform(300,400,200,100),rotation:63,flipX,flipY};
    const corners=layerCorners(layer),target=corners[corner],fixed=corners[(corner+2)%4];
    const pointer={x:fixed.x+1.7*(target.x-fixed.x),y:fixed.y+1.7*(target.y-fixed.y)};
    const patch=resizeFromCorner(layer,corner,pointer),after=layerCorners({...layer,...patch});
    close(patch.width,340);close(patch.height,170);close(after[(corner+2)%4].x,fixed.x);close(after[(corner+2)%4].y,fixed.y);close(after[corner].x,pointer.x);close(after[corner].y,pointer.y);
    const unchanged=resizeFromCorner(layer,corner,target);
    close(unchanged.x,layer.x);close(unchanged.y,layer.y);close(unchanged.width,layer.width);close(unchanged.height,layer.height);
  }
});
test('crossing the opposite anchor stops at positive minimum instead of corrupting geometry',()=>{
  const layer=defaultTransform(30,50,100,40),c=layerCorners(layer),anchor=c[2];
  const patch=resizeFromCorner(layer,0,{x:anchor.x+50,y:anchor.y+20});
  assert.ok(patch.width>=1&&patch.height>=1);
  const fixed=layerCorners({...layer,...patch})[2];close(fixed.x,anchor.x);close(fixed.y,anchor.y);
});
test('handles choose nearest corner in a 48px target, not only its visible 10px box',()=>{
  const layer=defaultTransform(140,130,80,90),view={origin:{x:10,y:20},scale:1,fit:1};
  const p=canvasToScreen(view,layerCorners(layer)[0]);
  assert.equal(nearestCorner(layer,view,{x:p.x-15,y:p.y-15}),0);
  assert.equal(nearestCorner(layer,view,{x:p.x-30,y:p.y-30}),null);
});

test('rotation grip has 48px reach, fixed screen offset independent of zoom/flips and safe alternate placement',async()=>{
  const {rotationHandle}=await import('./stage-geometry.ts');
  const viewport={width:390,height:500};
  for(const zoom of [1,2]){
    const view=viewportFor(viewport,{width:800,height:600},zoom,{x:0,y:0});
    const layer={...defaultTransform(400,300,160,100),rotation:30};
    const h=rotationHandle(layer,view,viewport);assert.ok(h);
    close(Math.hypot(h.handle.x-h.edge.x,h.handle.y-h.edge.y),34);
    assert.deepEqual(rotationHandle({...layer,flipX:true,flipY:true},view,viewport),h);
    assert.ok(h.handle.x>=24&&h.handle.x<=viewport.width-24&&h.handle.y>=24&&h.handle.y<=viewport.height-24);
  }
  const edge=rotationHandle(defaultTransform(100,20,60,40),{origin:{x:0,y:0},scale:1,fit:1},viewport);
  assert.ok(edge.handle.y>20);
});
test('angular delta wraps seamlessly, preserves center, supports free drag and optional snapping',async()=>{
  const {rotationFromPointer}=await import('./stage-geometry.ts');
  const base={...defaultTransform(300,200,160,80),rotation:170,flipX:true};
  const point=a=>({x:base.x+90*Math.cos(a*Math.PI/180),y:base.y+90*Math.sin(a*Math.PI/180)});
  close(rotationFromPointer(base,point(175),point(-165),false),-170);
  close(rotationFromPointer(base,point(5),point(18),true),-180);
  close(rotationFromPointer(base,point(5),point(11),false),176);
  assert.equal(rotationFromPointer(base,point(5),{x:base.x,y:base.y},true),null);
});
