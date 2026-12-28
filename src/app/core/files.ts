import {Capacitor} from '@capacitor/core';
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
export async function saveFile(blob:Blob,name:string):Promise<'download'|'share'>{
 const filename=cleanFilename(name);
 if(!Capacitor.isNativePlatform()){
  const uri=URL.createObjectURL(blob),a=document.createElement('a');a.href=uri;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(uri),60000);return 'download';
 }
 const path='lumaplexa-'+Date.now()+'-'+filename;
 // Capped base64 chunks prevent huge single native bridge messages.
 for(let start=0;start<blob.size;start+=196608){
  const data=bytesToBase64(new Uint8Array(await blob.slice(start,start+196608).arrayBuffer()));
  if(start===0)await Filesystem.writeFile({path,data,directory:Directory.Cache});else await Filesystem.appendFile({path,data,directory:Directory.Cache});
 }
 const {uri}=await Filesystem.getUri({path,directory:Directory.Cache});
 await Share.share({title:filename,files:[uri],dialogTitle:'Guardar o compartir'});
 return 'share';
}
export async function clearExportCache(){
 if(!Capacitor.isNativePlatform())return;
 try{const files=(await Filesystem.readdir({path:'',directory:Directory.Cache})).files;for(const f of files){if(f.name.startsWith('lumaplexa-')&&Date.now()-Number(f.mtime??0)>86400000)await Filesystem.deleteFile({path:f.name,directory:Directory.Cache});}}catch{}
}
