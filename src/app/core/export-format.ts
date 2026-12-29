import {rasterMime} from './raster.ts';
import type {RasterMime} from './raster.ts';

export type ExportFormat='png'|'jpeg'|'webp';
export interface ExportSpec { mime:RasterMime; extension:'.png'|'.jpg'|'.webp'; quality?:number; opaque:boolean }
export function exportSpec(format:unknown,quality:number):ExportSpec{
 if(format==='png')return {mime:'image/png',extension:'.png',opaque:false};
 if(format!=='jpeg'&&format!=='webp')throw Error('Formato no compatible.');
 if(!Number.isFinite(quality)||quality<.2||quality>1)throw Error('Calidad de imagen no válida.');
 return format==='jpeg'?{mime:'image/jpeg',extension:'.jpg',quality,opaque:true}:{mime:'image/webp',extension:'.webp',quality,opaque:false};
}
/** Canvas may silently encode PNG if the requested format is unsupported. Never save a mislabeled file. */
export async function validateEncodedImage(blob:Blob|null,mime:RasterMime):Promise<Blob>{
 if(!blob||blob.size<16)throw Error('No se pudo crear el archivo. Reduce el tamaño.');
 const actual=rasterMime(new Uint8Array(await blob.slice(0,32).arrayBuffer()));
 if(blob.type!==mime||actual!==mime)throw Error('Este dispositivo no permite exportar en ese formato. Elige PNG o JPEG.');
 return blob;
}
export function cleanFilename(name:string){return name.normalize('NFKD').replace(/[^\w .-]/g,'').trim().replace(/^[.]+/,'').slice(0,70)||'lumaplexa';}
/** Preserve known compound and image extensions even after truncating a long project title. */
export function safeExportFilename(name:string){
 const ext=/\.(?:lumaplexa\.json|png|jpg|webp)$/.exec(name)?.[0]??'';
 return cleanFilename(name.slice(0,ext?-ext.length:undefined))+ext;
}
