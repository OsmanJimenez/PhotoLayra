import {photoDefaults,type PhotoEdits} from './photo.ts';
import { SCHEMA_VERSION, LIMITS, DomainError } from './model.ts';
import type { Asset, Layer, Project, Transform, RasterLayer, TextLayer, ShapeLayer, HexColor } from './model.ts';
import { validateProject, validateAsset, validateLayer, validateId, validateCanvasSize } from './validation.ts';
import { fitSize, normalizeRotation } from './geometry.ts';
export type LayerPatch = Partial<Transform & {
  name:string; blend:RasterLayer['blend']; edits:PhotoEdits; text:string; color:HexColor; fontSize:number; fontWeight:400|700; fontFamily:'sans-serif'|'serif'|'monospace';
  align:'left'|'center'|'right'; shape:'rectangle'|'ellipse';
}>;
export function createProject(id:string,name:string,width:number,height:number,background:HexColor|null=null):Project{
  return validateProject({schemaVersion:SCHEMA_VERSION,id,name,width,height,background,assets:[],layers:[]});
}
export function defaultTransform(x:number,y:number,width:number,height:number):Transform{
  return {x,y,width,height,rotation:0,flipX:false,flipY:false,opacity:1,visible:true,locked:false};
}
export function createRasterLayer(project:Project,asset:Asset,id:string,name=asset.name):RasterLayer{
  const size=fitSize(asset,project);
  return validateLayer({id,name,kind:'raster',assetId:asset.id,edits:photoDefaults(),blend:'source-over',...defaultTransform(project.width/2,project.height/2,size.width,size.height)}) as RasterLayer;
}
export function createTextLayer(project:Project,id:string,text='Texto'):TextLayer{
  const width=Math.max(1,Math.min(project.width,project.width*0.8));
  const height=Math.max(1,Math.min(project.height,120));
  return validateLayer({id,name:'Texto',kind:'text',...defaultTransform(project.width/2,project.height/2,width,height),text,color:'#FFFFFF',fontSize:Math.max(1,Math.min(48,height)),fontWeight:700,fontFamily:'sans-serif',align:'center'}) as TextLayer;
}
export function createShapeLayer(project:Project,id:string,shape:'rectangle'|'ellipse'='rectangle',color:HexColor='#FFFFFF'):ShapeLayer{
  const s=Math.max(1,Math.min(project.width/3,project.height/3));
  return validateLayer({id,name:shape==='rectangle'?'Rectángulo':'Elipse',kind:'shape',...defaultTransform(project.width/2,project.height/2,s,s),shape,color}) as ShapeLayer;
}
function find(project:Project,id:string):Layer{
  const result=project.layers.find(l=>l.id===id);
  if(!result)throw new DomainError('missing','No se encontró la capa');
  return result;
}
export function addAsset(project:Project,asset:Asset):Project{
  const a=validateAsset(asset);
  if(project.assets.some(x=>x.id===a.id))throw new DomainError('duplicate','La imagen ya existe');
  return validateProject({...project,assets:[...project.assets,a]});
}
export function addLayer(project:Project,layer:Layer):Project{
  const l=validateLayer(layer);
  return validateProject({...project,layers:[...project.layers,l]});
}
export function updateLayer(project:Project,id:string,patch:LayerPatch):Project{
  const base=find(project,id);
  if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new DomainError('invalid','Edición inválida');
  const allowed=new Set(Object.keys(base).filter(k=>!['id','kind','assetId'].includes(k)));
  const entries=Object.entries(patch);
  if(entries.some(([k])=>!allowed.has(k)))throw new DomainError('invalid','Campo de edición no permitido');
  if(base.locked&&entries.some(([k])=>!['locked','visible','name'].includes(k)))throw new DomainError('locked','Desbloquea la capa antes de editarla');
  const normalized=patch.rotation===undefined?patch:{...patch,rotation:normalizeRotation(patch.rotation)};
  const next=validateLayer({...base,...normalized});
  return validateProject({...project,layers:project.layers.map(l=>l.id===id?next:l)});
}
export function removeLayer(project:Project,id:string):Project{
  const layer=find(project,id);
  if(layer.locked)throw new DomainError('locked','Desbloquea la capa antes de eliminarla');
  return validateProject({...project,layers:project.layers.filter(l=>l.id!==id)});
}
/** Keep asset identity when duplicating; no duplicate bytes or pixel budget charge. */
export function duplicateLayer(project:Project,id:string,newId:string):Project{
  const layer=find(project,id);
  validateId(newId);
  const index=project.layers.indexOf(layer);
  const name=layer.name.slice(0,LIMITS.maxNameLength-7)+' (copia)';
  const copy={...layer,id:newId,name,locked:false,x:Math.min(LIMITS.maxCoordinate,layer.x+16),y:Math.min(LIMITS.maxCoordinate,layer.y+16)};
  const layers=[...project.layers];
  layers.splice(index+1,0,copy);
  return validateProject({...project,layers});
}
export function moveLayer(project:Project,id:string,targetIndex:number):Project{
  const layer=find(project,id);
  if(layer.locked)throw new DomainError('locked','Desbloquea la capa antes de moverla');
  if(!Number.isInteger(targetIndex)||targetIndex<0||targetIndex>=project.layers.length)throw new DomainError('invalid','Posición de capa inválida');
  const layers=project.layers.filter(l=>l!==layer);
  layers.splice(targetIndex,0,layer);
  return validateProject({...project,layers});
}
/** Reclaim project metadata only. Keep physical blobs referenced by past/future undo states. */
export function removeUnusedAssets(project:Project):Project{
  const ids=new Set(project.layers.filter((l):l is RasterLayer=>l.kind==='raster').map(l=>l.assetId));
  return validateProject({...project,assets:project.assets.filter(a=>ids.has(a.id))});
}
/** Resizing changes the artboard. By default translate existing layers to keep their offsets from canvas center. */
export function resizeProject(project:Project,width:number,height:number,recenter=true):Project{
  const size=validateCanvasSize(width,height);
  const dx=recenter?(width-project.width)/2:0,dy=recenter?(height-project.height)/2:0;
  return validateProject({...project,...size,layers:project.layers.map(l=>({...l,x:l.x+dx,y:l.y+dy}))});
}
export function setProjectBackground(project:Project,background:HexColor|null):Project{
  return validateProject({...project,background});
}
export function renameProject(project:Project,name:string):Project{
  return validateProject({...project,name});
}

/** Non-destructive viewport crop. Original layer pixels and transforms are kept; only artboard origin changes. */
export function cropProject(project:Project,left:number,top:number,right:number,bottom:number):Project{
 if([left,top,right,bottom].some(n=>!Number.isSafeInteger(n)||n<0))throw new DomainError('invalid','Recorte inválido');
 const size=validateCanvasSize(project.width-left-right,project.height-top-bottom);
 return validateProject({...project,...size,layers:project.layers.map(l=>({...l,x:l.x-left,y:l.y-top}))});
}
