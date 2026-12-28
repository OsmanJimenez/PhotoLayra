import {createBackupManifest,validateBackupManifest,type Project,type Asset} from '../domain/index';
import {bytesToBase64,base64ToBlob} from './files';
import {inspectRaster} from './raster';
const MAX_BUNDLE=70*1024*1024;
export async function createBackup(project:Project,blobs:Map<string,Blob>):Promise<Blob>{
 const files=createBackupManifest(project),parts:BlobPart[]=['{"manifest":',JSON.stringify(files),',"data":{'];
 let first=true;
 for(const a of project.assets){
  const b=blobs.get(a.id);if(!b||b.size!==a.bytes)throw Error('Falta una imagen del proyecto.');
  if(!first)parts.push(',');first=false;parts.push(JSON.stringify(a.id)+':"');
  for(let p=0;p<b.size;p+=196608)parts.push(bytesToBase64(new Uint8Array(await b.slice(p,p+196608).arrayBuffer())));
  parts.push('"');
 }
 parts.push('}}');return new Blob(parts,{type:'application/json'});
}
export async function readBackup(file:Blob):Promise<{project:Project;assets:Map<string,Blob>}>{
 if(file.size<10||file.size>MAX_BUNDLE)throw Error('Respaldo vacío o mayor de 70 MB.');
 let source:unknown;try{source=JSON.parse(await file.text());}catch{throw Error('El respaldo no tiene un formato válido.');}
 if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Respaldo no válido.');
 const record=source as Record<string,unknown>;if(Object.keys(record).sort().join(',')!=='data,manifest')throw Error('Respaldo no válido.');
 const manifest=validateBackupManifest(record['manifest']),data=record['data'];if(!data||typeof data!=='object'||Array.isArray(data))throw Error('No se encontraron imágenes.');
 const dict=data as Record<string,unknown>,ids=new Set(manifest.project.assets.map(a=>a.id));
 if(Object.keys(dict).length!==ids.size||Object.keys(dict).some(id=>!ids.has(id)))throw Error('El respaldo tiene imágenes faltantes o inesperadas.');
 const assets=new Map<string,Blob>();
 for(const meta of manifest.project.assets){
  const enc=dict[meta.id];if(typeof enc!=='string')throw Error('Imagen inválida.');
  const blob=base64ToBlob(enc,meta.mime,meta.bytes),decoded=await inspectRaster(blob,meta.name,meta.id);
  if(decoded.meta.mime!==meta.mime||decoded.meta.width!==meta.width||decoded.meta.height!==meta.height||decoded.meta.bytes!==meta.bytes)throw Error('La información de una imagen no coincide con su contenido.');
  assets.set(meta.id,blob);
 }
 return {project:manifest.project,assets};
}
