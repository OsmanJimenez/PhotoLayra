import {Capacitor,registerPlugin} from '@capacitor/core';
import {Filesystem,Directory} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
export function cleanFilename(name:string){return name.normalize('NFKD').replace(/[^\w .-]/g,'').trim().replace(/^[.]+/,'').slice(0,70)||'lumaplexa';}
export function bytesToBase64(bytes:Uint8Array){let ascii='';for(let i=0;i<bytes.length;i+=8192)ascii+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(ascii);}
export function base64ToBlob(encoded:string,mime:string,expected:number):Blob{
 if(typeof encoded!=='string'||encoded.length!==4*Math.ceil(expected/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Datos de imagen no válidos.');
 const chunks:Uint8Array<ArrayBuffer>[]=[];let total=0;
 for(let i=0;i<encoded.length;i+=65536){const bin=atob(encoded.slice(i,i+65536)),bytes=new Uint8Array(bin.length);for(let j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);chunks.push(bytes);total+=bytes.length;}
 if(total!==expected)throw Error('Tamaño de imagen incorrecto.');return new Blob(chunks,{type:mime});
}
type PickResult = {cancelled:true} | {cancelled:false;token:string;name:string;mime:string;bytes:number};
type SaveResult = {cancelled:true}|{cancelled:false;destination:'gallery'|'document'};
const nativeFiles=registerPlugin<{
 pickImage():Promise<PickResult>;
 readPickedChunk(options:{token:string;offset:number}):Promise<{data:string}>;
 discardPicked(options:{token:string}):Promise<void>;
 saveExport(options:{path:string;filename:string;mime:string}):Promise<SaveResult>;
}>('PhotoFiles');
export const isAndroidFileAccess=()=>Capacitor.getPlatform()==='android'&&Capacitor.isNativePlatform();
export async function pickImage():Promise<File|null>{
 const result=await nativeFiles.pickImage();
 if(result.cancelled)return null;
 const {token,name,mime,bytes}=result;
 try{
  if(!Number.isSafeInteger(bytes)||bytes<16||bytes>16*1024*1024)throw Error('La imagen supera el límite de 16 MB o está vacía.');
  const chunks:Blob[]=[];
  for(let offset=0;offset<bytes;offset+=196608){
   const {data}=await nativeFiles.readPickedChunk({token,offset});
   chunks.push(base64ToBlob(data,mime,Math.min(196608,bytes-offset)));
  }
  return new File(chunks,name,{type:mime});
 }finally{await nativeFiles.discardPicked({token}).catch(()=>{});}
}
export type SaveDestination='save'|'share';
export type SaveOutcome='download'|'share'|'gallery'|'document'|'cancelled';
export async function saveFile(blob:Blob,name:string,destination:SaveDestination='save'):Promise<SaveOutcome>{
 // Preserve the extension even when project names exceed the export name limit.
 const ext=/\.(?:lumaplexa\.json|png|jpg)$/.exec(name)?.[0]??'';
 const filename=cleanFilename(name.slice(0,ext? -ext.length:undefined))+ext;
 if(!Capacitor.isNativePlatform()){
  const uri=URL.createObjectURL(blob),a=document.createElement('a');a.href=uri;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(uri),60000);return 'download';
 }
 const path='lumaplexa-'+Date.now()+'-'+filename;
 let retainForShare=false;
 try{
  // Capped base64 chunks prevent huge single native bridge messages.
  for(let start=0;start<blob.size;start+=196608){
   const data=bytesToBase64(new Uint8Array(await blob.slice(start,start+196608).arrayBuffer()));
   if(start===0)await Filesystem.writeFile({path,data,directory:Directory.Cache});else await Filesystem.appendFile({path,data,directory:Directory.Cache});
  }
  if(isAndroidFileAccess()&&destination==='save'){
   const result=await nativeFiles.saveExport({path,filename,mime:blob.type});
   return result.cancelled?'cancelled':result.destination;
  }
  const {uri}=await Filesystem.getUri({path,directory:Directory.Cache});
  retainForShare=true;
  try{await Share.share({title:filename,files:[uri],dialogTitle:'Compartir archivo'});return 'share';}
  catch(error){if(error instanceof Error&&/cancel/i.test(error.message))return 'cancelled';throw error;}
 }finally{
  // A recipient can still be reading a shared URI after the chooser returns.
  // Keep only shared files until expiry; saved/cancelled/failed files are promptly removed.
  if(!retainForShare)await Filesystem.deleteFile({path,directory:Directory.Cache}).catch(()=>{});
 }
}
export async function clearExportCache(){
 if(!Capacitor.isNativePlatform())return;
 try{const files=(await Filesystem.readdir({path:'',directory:Directory.Cache})).files;for(const f of files){if((f.name.startsWith('lumaplexa-')||f.name.startsWith('photolayra-pick-'))&&Date.now()-Number(f.mtime??0)>86400000)await Filesystem.deleteFile({path:f.name,directory:Directory.Cache});}}catch{}
}
