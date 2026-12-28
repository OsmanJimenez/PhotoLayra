import { clamp, layerCorners, localToCanvas, canvasToLocal, normalizeRotation, snapRotation, LIMITS } from '../../domain/index.ts';
import type { Point, Size, Transform } from '../../domain/index.ts';

export type Corner = 0|1|2|3;
const SIGNS = [[-1,-1],[1,-1],[1,1],[-1,1]] as const;
export interface View { origin: Point; scale: number; fit: number }
export const MIN_ZOOM=.4,MAX_ZOOM=6;
export function viewportFor(viewport:Size,artboard:Size,zoom:number,pan:Point):View{
  const pad=Math.min(30,Math.max(4,Math.min(viewport.width,viewport.height)*.095));
  const fit=Math.max(.000001,Math.min(Math.max(1,viewport.width-2*pad)/artboard.width,Math.max(1,viewport.height-2*pad)/artboard.height));
  const scale=fit*clamp(zoom,MIN_ZOOM,MAX_ZOOM);
  return {fit,scale,origin:{x:(viewport.width-artboard.width*scale)/2+pan.x,y:(viewport.height-artboard.height*scale)/2+pan.y}};
}
export function screenToCanvas(view:View,point:Point):Point{
  return {x:(point.x-view.origin.x)/view.scale,y:(point.y-view.origin.y)/view.scale};
}
export function canvasToScreen(view:View,point:Point):Point{
  return {x:view.origin.x+point.x*view.scale,y:view.origin.y+point.y*view.scale};
}
/** Zoom about a chosen screen anchor, preserving the underlying canvas point. */
export function anchoredPan(viewport:Size,artboard:Size,newZoom:number,focus:Point,canvasAnchor:Point):Point{
  const view=viewportFor(viewport,artboard,newZoom,{x:0,y:0});
  return clampPan(viewport,artboard,newZoom,{x:focus.x-view.origin.x-canvasAnchor.x*view.scale,y:focus.y-view.origin.y-canvasAnchor.y*view.scale});
}
/** Keep at least 24 screen px of the artboard reachable at all zoom levels. */
export function clampPan(viewport:Size,artboard:Size,zoom:number,pan:Point):Point{
  const view=viewportFor(viewport,artboard,zoom,{x:0,y:0});
  const w=artboard.width*view.scale,h=artboard.height*view.scale;
  const reachX=Math.min(24,w,viewport.width/2),reachY=Math.min(24,h,viewport.height/2);
  return {x:clamp(pan.x,reachX-view.origin.x-w,viewport.width-reachX-view.origin.x),y:clamp(pan.y,reachY-view.origin.y-h,viewport.height-reachY-view.origin.y)};
}
/** Closest 48px touch-target corner, despite its small visual handle. */
export function nearestCorner(layer:Transform,view:View,screen:Point,tolerance=24):Corner|null{
  let best:Corner|null=null,distance=tolerance;
  layerCorners(layer).forEach((p,i)=>{
    const mapped=canvasToScreen(view,p);
    const d=Math.hypot(mapped.x-screen.x,mapped.y-screen.y);
    if(d<=distance){best=i as Corner;distance=d;}
  });
  return best;
}
export interface RotationHandle { edge:Point; handle:Point }
/** Choose the first reachable edge (top preferred) and place the target 34 screen px away.
 * Ignore flips: the handle describes the geometry, not which raster pixels are mirrored.
 */
export function rotationHandle(layer:Transform,view:View,viewport:Size):RotationHandle|null{
  const geometry={...layer,flipX:false,flipY:false},center=canvasToScreen(view,{x:layer.x,y:layer.y});
  for(const point of [{x:0,y:-layer.height/2},{x:0,y:layer.height/2},{x:layer.width/2,y:0},{x:-layer.width/2,y:0}]){
    const edge=canvasToScreen(view,localToCanvas(geometry,point));
    const dx=edge.x-center.x,dy=edge.y-center.y,r=Math.hypot(dx,dy);
    if(r<=0)continue;
    const handle={x:edge.x+34*dx/r,y:edge.y+34*dy/r};
    if(handle.x>=24&&handle.x<=viewport.width-24&&handle.y>=24&&handle.y<=viewport.height-24)return {edge,handle};
  }
  return null;
}
/** Absolute angular delta at the layer center avoids cumulative drift and wrap jumps. */
export function rotationFromPointer(base:Transform,start:Point,pointer:Point,snapping:boolean):number|null{
  if(Math.hypot(pointer.x-base.x,pointer.y-base.y)<1e-6||Math.hypot(start.x-base.x,start.y-base.y)<1e-6)return null;
  const degrees=Math.atan2(pointer.y-base.y,pointer.x-base.x)*180/Math.PI-Math.atan2(start.y-base.y,start.x-base.x)*180/Math.PI;
  const angle=normalizeRotation(base.rotation+degrees);
  return snapping?snapRotation(angle):angle;
}
/** Uniformly grow/shrink a rotated or flipped rectangle around its opposite corner.
 * A least-squares projection onto the original diagonal avoids aspect jump at drag start.
 */
export function resizeFromCorner(base:Transform,corner:Corner,pointer:Point):Pick<Transform,'x'|'y'|'width'|'height'>{
  const signs=SIGNS[corner];
  const opposite={x:-signs[0]*base.width/2,y:-signs[1]*base.height/2};
  const anchor=localToCanvas(base,opposite);
  const localPointer=canvasToLocal(base,pointer);
  const vector={x:localPointer.x-opposite.x,y:localPointer.y-opposite.y};
  const diagonal={x:signs[0]*base.width,y:signs[1]*base.height};
  const ratio=(vector.x*diagonal.x+vector.y*diagonal.y)/(base.width*base.width+base.height*base.height);
  const min=Math.max(1/base.width,1/base.height),max=Math.min(LIMITS.maxLayerSize/base.width,LIMITS.maxLayerSize/base.height);
  const scale=clamp(ratio,min,max),width=base.width*scale,height=base.height*scale;
  const centerShift=localToCanvas(base,{x:signs[0]*width/2,y:signs[1]*height/2});
  return {width,height,x:clamp(anchor.x+centerShift.x-base.x,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),y:clamp(anchor.y+centerShift.y-base.y,-LIMITS.maxCoordinate,LIMITS.maxCoordinate)};
}
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export const midpoint=(a:Point,b:Point):Point=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
