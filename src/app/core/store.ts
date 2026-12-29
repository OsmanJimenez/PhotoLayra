import {Injectable,computed,signal} from '@angular/core';
import {Capacitor,SystemBars,SystemBarsStyle} from '@capacitor/core';
import {Haptics,ImpactStyle} from '@capacitor/haptics';
import {db,assetKey,DEFAULT_SETTINGS,type ProjectRecord,type Settings,type StoredAsset} from './db';
import {uid} from './ids';
import {inspectRaster,decodeRaster} from './raster';
import {drawProject,renderBlob,type BitmapMap} from './render';
import {exportSpec,type ExportFormat} from './export-format';
import {saveFile,clearExportCache,type SaveDestination} from './files';
import {createBackup,readBackup} from './backup';
import {photoDefaults,cropProject,createProject,addAsset,addLayer,updateLayer,removeLayer,duplicateLayer,moveLayer,resizeProject,removeUnusedAssets,validateProject,createHistory,commit,undo,redo,fitSize,type Project,type Layer,type Asset} from '../domain/index';
type History=ReturnType<typeof createHistory>;
type RasterLayer=Extract<Layer,{kind:'raster'}>;
interface Notice {text:string; undo?:()=>Promise<void>}
@Injectable({providedIn:'root'})
export class Store{
 readonly items=signal<ProjectRecord[]>([]);readonly ready=signal(false);readonly loading=signal(false);readonly busy=signal(false);readonly loadError=signal('');
 readonly settings=signal<Settings>(DEFAULT_SETTINGS);readonly hist=signal<History|null>(null);readonly preview=signal<Project|null>(null);readonly selectedId=signal<string|null>(null);readonly bitmapsRevision=signal(0);
 readonly project=computed(()=>this.preview()??this.hist()?.present??null);
 readonly selected=computed(()=>this.project()?.layers.find(l=>l.id===this.selectedId())??null);
 readonly canUndo=computed(()=>!!this.hist()?.past.length);readonly canRedo=computed(()=>!!this.hist()?.future.length);
 readonly notice=signal<Notice|null>(null);readonly saveState=signal<'saved'|'saving'|'error'>('saved');
 readonly bitmaps:BitmapMap=new Map();private blobs=new Map<string,Blob>();private record?:ProjectRecord;private serial:Promise<void>=Promise.resolve();private revision=0;private savedRevision=0;private noticeTimer?:ReturnType<typeof setTimeout>;
 constructor(){void this.initialize();void clearExportCache();}
 async initialize(){this.ready.set(false);this.loadError.set('');try{let settings=await db.settings.get('settings');if(!settings){settings=DEFAULT_SETTINGS;await db.settings.put(settings);}this.settings.set(settings);this.applyTheme();await this.refresh();this.ready.set(true);}catch{this.loadError.set('No pudimos abrir tus proyectos. Reintenta.');}}
 async refresh(){this.items.set(await db.projects.orderBy('updatedAt').reverse().toArray());}
 applyTheme(){const theme=this.settings().theme==='system'?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):this.settings().theme;document.documentElement.dataset['theme']=theme;document.documentElement.dataset['atrTheme']=theme;document.documentElement.setAttribute('tuiTheme',theme);if(Capacitor.isNativePlatform())void SystemBars.setStyle({style:theme==='dark'?SystemBarsStyle.Dark:SystemBarsStyle.Light}).catch(()=>{});}
 async saveSettings(part:Partial<Settings>){try{const value={...this.settings(),...part};await db.settings.put(value);this.settings.set(value);this.applyTheme();}catch{this.show('No pudimos guardar el ajuste.');}}
 show(text:string,undo?:()=>Promise<void>){if(this.noticeTimer)clearTimeout(this.noticeTimer);this.notice.set({text,undo});this.noticeTimer=setTimeout(()=>this.notice.set(null),undo?7000:4500);}
 dismiss(){this.notice.set(null);}
 async doUndo(){const f=this.notice()?.undo;this.dismiss();try{await f?.();}catch{this.show('No pudimos deshacer.');}}
 haptic(){if(Capacitor.isNativePlatform())void Haptics.impact({style:ImpactStyle.Light}).catch(()=>{});}
 private clearBitmaps(){for(const b of this.bitmaps.values())b.close();this.bitmaps.clear();this.blobs.clear();this.bitmapsRevision.update(n=>n+1);}
 private async storeRecord(record:ProjectRecord,assets:Map<string,Blob>,includeAll=false){
  const rows:StoredAsset[]=[];for(const meta of record.project.assets){const blob=assets.get(meta.id);if(!blob)throw Error('Falta una imagen del proyecto.');rows.push({key:assetKey(record.id,meta.id),projectId:record.id,assetId:meta.id,meta,blob});}
  await db.transaction('rw',db.projects,db.assets,async()=>{const existing=new Set(await db.assets.where('projectId').equals(record.id).primaryKeys());const add=includeAll?rows:rows.filter(a=>!existing.has(a.key));if(add.length)await db.assets.bulkPut(add);await db.projects.put(record);});
 }
 private rasterLayer(asset:Asset,project:Project,base=false):RasterLayer{
  const scale=base?Math.min(project.width/asset.width,project.height/asset.height):Math.min(project.width/asset.width*.65,project.height/asset.height*.65,1);
  return {id:uid(),name:asset.name,kind:'raster',assetId:asset.id,edits:photoDefaults(),blend:'source-over',x:project.width/2,y:project.height/2,width:Math.max(1,Math.round(asset.width*scale)),height:Math.max(1,Math.round(asset.height*scale)),rotation:0,flipX:false,flipY:false,opacity:1,visible:true,locked:false};
 }
 async create(name:string,width:number,height:number,background:string|null=null):Promise<string|null>{
  if(this.busy())return null;this.busy.set(true);try{if(this.items().length>=1000)throw Error('Has alcanzado 1.000 proyectos. Archiva algunos antes de continuar.');const project=createProject(uid(),name.trim()||'Composición nueva',width,height,background),record={id:project.id,project,createdAt:Date.now(),updatedAt:Date.now()};await this.storeRecord(record,new Map());await this.refresh();return project.id;}catch(e){this.show(this.message(e));return null;}finally{this.busy.set(false);}
 }
 async createFromFile(file:File):Promise<string|null>{
  if(this.busy())return null;this.busy.set(true);
  try{if(this.items().length>=1000)throw Error('Has alcanzado 1.000 proyectos. Archiva algunos antes de continuar.');const {meta,blob}=await inspectRaster(file,file.name);if(meta.width*meta.height>20_000_000)throw Error('La foto supera 20 megapíxeles. Reduce su tamaño para crear un lienzo seguro.');
  let project=createProject(uid(),file.name.replace(/\.[^.]+$/,'').slice(0,70)||'Composición',meta.width,meta.height,null);project=addLayer(addAsset(project,meta),this.rasterLayer(meta,project,true));
  const bitmap=await decodeRaster(blob);try{const thumbnails=new Map([[meta.id,bitmap]]);const thumbnail=await this.thumbnail(project,thumbnails);await this.storeRecord({id:project.id,project,createdAt:Date.now(),updatedAt:Date.now(),thumbnail},new Map([[meta.id,blob]]));}finally{bitmap.close();}
  await this.refresh();return project.id;
  }catch(e){this.show(this.message(e));return null;}finally{this.busy.set(false);}
 }
 async open(id:string){
  if(this.record?.id===id&&this.hist())return;
  this.loading.set(true);this.loadError.set('');
  try{if(!await this.flush())throw Error('No pudimos guardar el proyecto anterior.');this.clearBitmaps();this.hist.set(null);this.preview.set(null);this.selectedId.set(null);this.record=undefined;
   const record=await db.projects.get(id);if(!record)throw Error('No encontramos el proyecto.');
   const project=validateProject(record.project),rows=await db.assets.where('projectId').equals(id).toArray();
   const rowMap=new Map(rows.map(r=>[r.assetId,r]));
   for(const a of project.assets){const row=rowMap.get(a.id);if(!row)throw Error('Una imagen del proyecto no está disponible.');const b=await decodeRaster(row.blob);if(b.width!==a.width||b.height!==a.height){b.close();throw Error('Una imagen local está dañada.');}this.bitmaps.set(a.id,b);this.blobs.set(a.id,row.blob);}
   this.record={...record,project};this.hist.set(createHistory(project));this.selectedId.set(project.layers.at(-1)?.id??null);this.revision=0;this.savedRevision=0;this.saveState.set('saved');this.bitmapsRevision.update(n=>n+1);
  }catch(e){this.clearBitmaps();this.loadError.set(this.message(e));}finally{this.loading.set(false);}
 }
 async close():Promise<boolean>{if(!await this.flush())return false;const p=this.hist()?.present;if(p){const used=new Set(p.assets.map(a=>a.id));try{const obsolete=(await db.assets.where('projectId').equals(p.id).toArray()).filter(a=>!used.has(a.assetId));if(obsolete.length)await db.assets.bulkDelete(obsolete.map(a=>a.key));}catch{}}this.clearBitmaps();this.hist.set(null);this.preview.set(null);this.selectedId.set(null);this.record=undefined;return true;}
 private message(e:unknown){return e instanceof Error?e.message:'Algo salió mal. Inténtalo de nuevo.';}
 private async thumbnail(project:Project,bitmaps:BitmapMap):Promise<Blob|undefined>{try{const factor=Math.min(1,320/Math.max(project.width,project.height));return await renderBlob(project,bitmaps,'png',Math.max(1,Math.round(project.width*factor)),Math.max(1,Math.round(project.height*factor)));}catch{return undefined;}}
 private queueSave(){
  const project=this.hist()?.present,record=this.record;if(!project||!record)return;
  const rev=++this.revision;this.saveState.set('saving');const assets=new Map(this.blobs),bitmaps=new Map(this.bitmaps);
  this.serial=this.serial.catch(()=>{}).then(async()=>{
   try{const thumbnail=await this.thumbnail(project,bitmaps);const snapshot={...record,project,updatedAt:Date.now(),thumbnail:thumbnail??record.thumbnail};await this.storeRecord(snapshot,assets);if(this.record?.id===record.id){this.record=snapshot;this.savedRevision=Math.max(this.savedRevision,rev);if(rev===this.revision)this.saveState.set('saved');}await this.refresh();}
   catch{if(this.record?.id===record.id&&rev===this.revision){this.saveState.set('error');this.show('No pudimos guardar. Mantén abierto el proyecto y reintenta.');}}
  });
 }
 async flush(){await this.serial;if(this.record&&this.savedRevision<this.revision)return false;return this.saveState()!=='error';}
 retry(){if(this.record&&this.hist())this.queueSave();}
 apply(project:Project){const h=this.hist();if(!h)return;try{const next=validateProject(project);this.hist.set(commit(h,next));this.preview.set(null);this.queueSave();}catch(e){this.preview.set(null);this.show(this.message(e));}}
 edit(id:string,patch:Partial<Layer>){const p=this.hist()?.present;if(!p)return;try{this.apply(updateLayer(p,id,patch));}catch(e){this.show(this.message(e));}}
 previewLayer(id:string,patch:Partial<Layer>){const p=this.hist()?.present;if(!p)return;try{this.preview.set(updateLayer(p,id,patch));}catch{}}
 previewCrop(left:number,top:number,right:number,bottom:number){const p=this.hist()?.present;if(!p)return;try{this.preview.set(cropProject(p,left,top,right,bottom));}catch(e){this.show(this.message(e));}}
 commitPreview(){const p=this.preview();if(p){this.preview.set(null);this.apply(p);}}
 cancelPreview(){this.preview.set(null);}
 undo(){const h=this.hist();if(!h||!h.past.length)return;this.hist.set(undo(h));this.preview.set(null);if(!this.project()?.layers.some(l=>l.id===this.selectedId()))this.selectedId.set(this.project()?.layers.at(-1)?.id??null);this.queueSave();}
 redo(){const h=this.hist();if(!h||!h.future.length)return;this.hist.set(redo(h));this.preview.set(null);if(!this.project()?.layers.some(l=>l.id===this.selectedId()))this.selectedId.set(this.project()?.layers.at(-1)?.id??null);this.queueSave();}
 async addFile(file:File){
  if(this.busy())return;this.busy.set(true);const p=this.hist()?.present;
  try{if(!p)throw Error('Abre un proyecto.');const {meta,blob}=await inspectRaster(file,file.name);const cachedPixels=[...this.bitmaps.values()].reduce((n,b)=>n+b.width*b.height,0);if(cachedPixels+meta.width*meta.height>48_000_000)throw Error('Memoria de edición ocupada. Si eliminaste capas, guarda, cierra y vuelve a abrir el proyecto para liberar el historial.');const layer=this.rasterLayer(meta,p);const next=addLayer(addAsset(p,meta),layer);const bitmap=await decodeRaster(blob);if(this.hist()?.present.id!==p.id){bitmap.close();return;}this.blobs.set(meta.id,blob);this.bitmaps.set(meta.id,bitmap);this.bitmapsRevision.update(n=>n+1);this.apply(next);this.selectedId.set(layer.id);this.haptic();}
  catch(e){this.show(this.message(e));}finally{this.busy.set(false);}
 }
 addText(){const p=this.hist()?.present;if(!p)return;try{const layer:Layer={id:uid(),name:'Texto',kind:'text',text:'Tu texto',color:'#ffffff',fontSize:Math.max(14,Math.round(p.width*.085)),fontWeight:700,fontFamily:'sans-serif',align:'center',x:p.width/2,y:p.height/2,width:p.width*.8,height:Math.max(40,p.height*.18),rotation:0,flipX:false,flipY:false,opacity:1,locked:false,visible:true};this.apply(addLayer(p,layer));this.selectedId.set(layer.id);}catch(e){this.show(this.message(e));}}
 addShape(shape:'rectangle'|'ellipse'){const p=this.hist()?.present;if(!p)return;try{const width=Math.max(1,Math.round(p.width*.32)),height=Math.max(1,Math.round(Math.min(p.height*.32,p.width*.32)));const layer:Layer={id:uid(),name:shape==='ellipse'?'Círculo':'Rectángulo',kind:'shape',shape,color:'#a69aff',x:p.width/2,y:p.height/2,width,height,rotation:0,flipX:false,flipY:false,opacity:1,locked:false,visible:true};this.apply(addLayer(p,layer));this.selectedId.set(layer.id);}catch(e){this.show(this.message(e));}}
 duplicateSelected(){const p=this.hist()?.present,l=this.selected();if(!p||!l)return;try{const id=uid();this.apply(duplicateLayer(p,l.id,id));this.selectedId.set(id);}catch(e){this.show(this.message(e));}}
 deleteSelected(){const p=this.hist()?.present,l=this.selected();if(!p||!l)return;try{this.apply(removeUnusedAssets(removeLayer(p,l.id)));this.selectedId.set(this.project()?.layers.at(-1)?.id??null);this.haptic();}catch(e){this.show(this.message(e));}}
 reorder(id:string,dir:number){const p=this.hist()?.present;if(!p)return;const index=p.layers.findIndex(x=>x.id===id);if(index<0)return;try{this.apply(moveLayer(p,id,Math.max(0,Math.min(p.layers.length-1,index+dir))));}catch(e){this.show(this.message(e));}}
 changeCanvas(width:number,height:number,background:string|null){const p=this.hist()?.present;if(!p)return;try{this.apply({...resizeProject(p,width,height),background});}catch(e){this.show(this.message(e));}}
 renameCurrent(name:string){const p=this.hist()?.present;if(p&&name.trim())this.apply({...p,name:name.trim().slice(0,70)});}
 async rename(id:string,name:string){if(!name.trim())return;try{const r=await db.projects.get(id);if(!r)return;await db.projects.put({...r,project:validateProject({...r.project,name:name.trim().slice(0,70)}),updatedAt:Date.now()});await this.refresh();}catch(e){this.show(this.message(e));}}
 async duplicate(id:string){try{if(this.items().length>=1000)throw Error('Has alcanzado 1.000 proyectos.');const r=await db.projects.get(id);if(!r)return;const p=validateProject({...r.project,id:uid(),name:(r.project.name+' (copia)').slice(0,70)});const rows=await db.assets.where('projectId').equals(id).toArray(),assets=new Map(rows.map(a=>[a.assetId,a.blob]));await this.storeRecord({id:p.id,project:p,createdAt:Date.now(),updatedAt:Date.now(),thumbnail:r.thumbnail},assets,true);await this.refresh();this.show('Proyecto duplicado');}catch(e){this.show(this.message(e));}}
 async deleteProject(id:string){try{const r=await db.projects.get(id);if(!r)return;const rows=await db.assets.where('projectId').equals(id).toArray();await db.transaction('rw',db.projects,db.assets,async()=>{await db.assets.where('projectId').equals(id).delete();await db.projects.delete(id);});await this.refresh();this.show('Proyecto eliminado',async()=>{await this.storeRecord(r,new Map(rows.map(a=>[a.assetId,a.blob])),true);await this.refresh();this.show('Proyecto recuperado');});}catch(e){this.show(this.message(e));}}
 async importProject(file:File):Promise<string|null>{if(this.busy())return null;this.busy.set(true);try{if(this.items().length>=1000)throw Error('Has alcanzado 1.000 proyectos.');const parsed=await readBackup(file),project=validateProject({...parsed.project,id:uid(),name:(parsed.project.name+' (importado)').slice(0,70)});await this.storeRecord({id:project.id,project,createdAt:Date.now(),updatedAt:Date.now()},parsed.assets,true);await this.refresh();this.show('Proyecto importado');return project.id;}catch(e){this.show(this.message(e));return null;}finally{this.busy.set(false);}}
 async exportProject(){if(this.busy())return;const p=this.hist()?.present;if(!p)return;this.busy.set(true);try{const b=await createBackup(p,this.blobs);const mode=await saveFile(b,p.name+'.lumaplexa.json');this.show(mode==='cancelled'?'No se guardó el respaldo.':mode==='document'?'Respaldo guardado en el lugar elegido.':mode==='share'?'Respaldo listo para compartir.':'Proyecto descargado.');}catch(e){this.show(this.message(e));}finally{this.busy.set(false);}}
 async exportImage(format:ExportFormat,width:number,height:number,matte:string,quality:number,destination:SaveDestination='save'){if(this.busy())return;const p=this.hist()?.present;if(!p)return;this.busy.set(true);try{const b=await renderBlob(p,this.bitmaps,format,width,height,matte,quality);const mode=await saveFile(b,p.name+exportSpec(format,quality).extension,destination);this.show(mode==='cancelled'?'Exportación cancelada.':mode==='gallery'?'Imagen guardada en Imágenes / PhotoLayra.':mode==='document'?'Imagen guardada en el lugar elegido.':mode==='share'?'Imagen lista para compartir.':'Imagen exportada.');if(mode!=='cancelled')this.haptic();}catch(e){this.show(this.message(e));}finally{this.busy.set(false);}}
}
