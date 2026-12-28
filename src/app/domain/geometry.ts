import { LIMITS, DomainError } from './model.ts';
import type { Point, Size, Transform } from './model.ts';

export interface Bounds { left: number; top: number; right: number; bottom: number; width: number; height: number }
export interface SnapResult extends Point { guidesX: number[]; guidesY: number[] }
export function clamp(value: number, min: number, max: number): number {
  if (![value,min,max].every(Number.isFinite) || min > max) throw new DomainError('invalid','Rango inválido');
  return Math.max(min, Math.min(max,value));
}
export function normalizeRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) throw new DomainError('invalid','Rotación inválida');
  return ((degrees % 360 + 180) % 360 + 360) % 360 - 180;
}
function trig(rotation: number): {cos: number; sin: number} {
  const radians = rotation * Math.PI / 180;
  return {cos:Math.cos(radians),sin:Math.sin(radians)};
}
function validateSize(size: Size): void {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) throw new DomainError('invalid','Dimensiones inválidas');
}
/** Preserve aspect; contain within bounds, no upscale unless explicitly requested. */
export function fitSize(source: Size, bounds: Size, allowUpscale = false): Size {
  validateSize(source); validateSize(bounds);
  const scale = Math.min(bounds.width/source.width,bounds.height/source.height,allowUpscale ? Infinity : 1);
  return {width:source.width*scale,height:source.height*scale};
}
/** Forward transform of a center-relative point. Flips act before rotation. */
export function localToCanvas(layer: Transform, point: Point): Point {
  const {cos,sin} = trig(layer.rotation);
  const x = point.x * (layer.flipX ? -1 : 1);
  const y = point.y * (layer.flipY ? -1 : 1);
  return {x:layer.x+cos*x-sin*y,y:layer.y+sin*x+cos*y};
}
export function canvasToLocal(layer: Transform, point: Point): Point {
  const {cos,sin} = trig(layer.rotation);
  const x = point.x-layer.x,y=point.y-layer.y;
  return {x:(cos*x+sin*y)*(layer.flipX?-1:1),y:(-sin*x+cos*y)*(layer.flipY?-1:1)};
}
/** Geometry hit test; alpha-pixel picking is intentionally not a domain operation. */
export function pointInLayer(layer: Transform, point: Point, tolerance = 0): boolean {
  if (!layer.visible || layer.opacity === 0 || tolerance < 0 || !Number.isFinite(tolerance)) return false;
  const {x,y} = canvasToLocal(layer,point);
  return Math.abs(x) <= layer.width/2+tolerance+1e-9 && Math.abs(y) <= layer.height/2+tolerance+1e-9;
}
export function layerCorners(layer: Transform): [Point,Point,Point,Point] {
  const w = layer.width/2,h=layer.height/2;
  return [localToCanvas(layer,{x:-w,y:-h}),localToCanvas(layer,{x:w,y:-h}),localToCanvas(layer,{x:w,y:h}),localToCanvas(layer,{x:-w,y:h})];
}
export function layerBounds(layer: Transform): Bounds {
  const points = layerCorners(layer);
  const left=Math.min(...points.map(p=>p.x));
  const right=Math.max(...points.map(p=>p.x));
  const top=Math.min(...points.map(p=>p.y));
  const bottom=Math.max(...points.map(p=>p.y));
  return {left,top,right,bottom,width:right-left,height:bottom-top};
}
export type CanvasAlignment = 'left'|'centerX'|'right'|'top'|'centerY'|'bottom';
/** Align the visible bounding rectangle, not the unrotated box or the opaque pixels. */
export function alignToCanvas(layer: Transform, canvas: Size, alignment: CanvasAlignment): Point {
  validateSize(canvas);
  const b=layerBounds(layer);
  let x=layer.x,y=layer.y;
  switch(alignment){
    case 'left': x-=b.left;break;
    case 'centerX': x=canvas.width/2;break;
    case 'right': x+=canvas.width-b.right;break;
    case 'top': y-=b.top;break;
    case 'centerY': y=canvas.height/2;break;
    case 'bottom': y+=canvas.height-b.bottom;break;
    default: throw new DomainError('invalid','Alineación inválida');
  }
  return {x:clamp(x,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),y:clamp(y,-LIMITS.maxCoordinate,LIMITS.maxCoordinate)};
}
function nearest(moving: number[], fixed: number[], tolerance: number): {delta:number;guide:number|null} {
  let delta=0,guide:number|null=null,distance=tolerance+1;
  for(const target of fixed) for(const origin of moving) {
    const gap=target-origin,mag=Math.abs(gap);
    if(mag<=tolerance && mag<distance){distance=mag;delta=gap;guide=target;}
  }
  return {delta,guide};
}
/** Snap center and axis-aligned bounding edges to artboard and other visible layers. Tolerance in canvas px (screen px / viewScale). */
export function snapPosition(layer: Transform, proposed: Point, canvas: Size, others: readonly Transform[] = [], tolerance = 8): SnapResult {
  validateSize(canvas);
  if (![proposed.x,proposed.y,tolerance].every(Number.isFinite) || tolerance < 0) throw new DomainError('invalid','Ajuste inválido');
  const working={...layer,x:proposed.x,y:proposed.y};
  const b=layerBounds(working);
  const xTargets=[0,canvas.width/2,canvas.width],yTargets=[0,canvas.height/2,canvas.height];
  for(const other of others) {
    if(other===layer || !other.visible || other.opacity===0) continue;
    const bounds=layerBounds(other);
    xTargets.push(other.x,bounds.left,bounds.right);
    yTargets.push(other.y,bounds.top,bounds.bottom);
  }
  const x=nearest([working.x,b.left,b.right],xTargets,tolerance);
  const y=nearest([working.y,b.top,b.bottom],yTargets,tolerance);
  return {
    x:clamp(working.x+x.delta,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),
    y:clamp(working.y+y.delta,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),
    guidesX:x.guide===null?[]:[x.guide],
    guidesY:y.guide===null?[]:[y.guide],
  };
}
/** Snap to a multiple of angle step if within a degree tolerance. */
export function snapRotation(angle: number, step = 15, tolerance = 3): number {
  if(!Number.isFinite(step)||step<=0||!Number.isFinite(tolerance)||tolerance<0) throw new DomainError('invalid','Ajuste angular inválido');
  const normalized=normalizeRotation(angle);
  const nearest=Math.round(normalized/step)*step;
  return normalizeRotation(Math.abs(nearest-normalized)<=tolerance?nearest:normalized);
}
