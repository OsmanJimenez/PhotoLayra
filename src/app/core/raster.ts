import type {Asset} from '../domain/index';
import {uid} from './ids.ts';
export const MAX_FILE=16*1024*1024,MAX_PIXELS=24_000_000,MAX_SIDE=8192;
export type RasterMime='image/png'|'image/jpeg'|'image/webp';
export function rasterMime(bytes:Uint8Array):RasterMime|null {
 if(bytes.length>=24&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a)return 'image/png';
 if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'image/jpeg';
 if(bytes.length>=16&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
 return null;
}
function checkSize(width:number,height:number){if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>MAX_SIDE||height>MAX_SIDE||width*height>MAX_PIXELS)throw Error('La imagen supera el límite de 24 megapíxeles o 8192 px por lado. Reduce su tamaño primero.');}
/** Read raster header before decoding; avoid decoding unbounded compressed inputs. */
export function headerSize(b:Uint8Array,mime:RasterMime):{width:number; height:number}{
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 if(mime==='image/png'){
  if(b.length<33||v.getUint32(8)!==13||String.fromCharCode(...b.slice(12,16))!=='IHDR')throw Error('PNG no válido.');
  let p=8,ended=false;while(p+12<=b.length){const len=v.getUint32(p),tag=String.fromCharCode(...b.slice(p+4,p+8)),end=p+12+len;if(end>b.length)throw Error('PNG incompleto.');if(['acTL','fcTL','fdAT'].includes(tag))throw Error('Las imágenes PNG animadas no se pueden importar.');if(tag==='IEND'){if(len!==0||end!==b.length)throw Error('PNG no válido.');ended=true;break;}p=end;}
  if(!ended)throw Error('PNG incompleto.');return {width:v.getUint32(16),height:v.getUint32(20)};
 }
 if(mime==='image/jpeg'){
  let i=2;while(i+3<b.length){if(b[i]!==255)break;while(i<b.length&&b[i]===255)i++;const marker=b[i++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;if(i+1>=b.length)break;const len=v.getUint16(i);if(len<2||i+len>b.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8)return {width:v.getUint16(i+5),height:v.getUint16(i+3)};i+=len;}
  throw Error('JPEG no válido o no compatible.');
 }
 let p=12;while(p+8<=b.length){const tag=String.fromCharCode(...b.slice(p,p+4)),n=v.getUint32(p+4,true),i=p+8;if(i+n>b.length)break;
  if(tag==='VP8X'&&n>=10){if((b[i]&2)!==0)throw Error('Las imágenes WebP animadas no se pueden importar.');return {width:1+b[i+4]+256*b[i+5]+65536*b[i+6],height:1+b[i+7]+256*b[i+8]+65536*b[i+9]};}
  if(tag==='VP8L'&&n>=5&&b[i]===0x2f){const bits=v.getUint32(i+1,true);return {width:1+(bits&0x3fff),height:1+((bits>>>14)&0x3fff)};}
  if(tag==='VP8 '&&n>=10&&b[i+3]===0x9d&&b[i+4]===1&&b[i+5]===0x2a)return {width:v.getUint16(i+6,true)&0x3fff,height:v.getUint16(i+8,true)&0x3fff};
  p=i+n+(n&1);
 }throw Error('WebP no válido o no compatible.');
}
export async function decodeRaster(blob:Blob):Promise<ImageBitmap>{
 if(blob.size<16||blob.size>MAX_FILE)throw Error('Archivo vacío o mayor de 16 MB.');
 const buffer=new Uint8Array(await blob.arrayBuffer()),mime=rasterMime(buffer);
 if(!mime)throw Error('Elige una imagen PNG, JPEG o WebP válida.');
 const size=headerSize(buffer,mime);checkSize(size.width,size.height);
 const bitmap=await createImageBitmap(new Blob([buffer],{type:mime}),{imageOrientation:'from-image'}).catch(()=>{throw Error('No pudimos abrir la imagen. Prueba con otra copia.');});
 try{checkSize(bitmap.width,bitmap.height);return bitmap;}catch(e){bitmap.close();throw e;}
}
export async function inspectRaster(file:Blob,name:string,id=uid()):Promise<{meta:Asset;blob:Blob}>{
 if(file.size>MAX_FILE)throw Error('La imagen supera los 16 MB.');
 const sig=new Uint8Array(await file.slice(0,32).arrayBuffer()),mime=rasterMime(sig);if(!mime)throw Error('Solo admitimos PNG, JPEG y WebP.');
 const blob=new Blob([file],{type:mime}),bitmap=await decodeRaster(blob);
 try{return {meta:{id,name:name.trim().slice(0,100)||'Imagen',mime,width:bitmap.width,height:bitmap.height,bytes:blob.size},blob};}finally{bitmap.close();}
}
