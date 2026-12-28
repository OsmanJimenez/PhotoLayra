import {applyPhotoEdits,neutralPhoto,type PhotoEdits} from '../domain/index';
/** Render at visible output scale, never allocate more than the export pixel ceiling.
 * Cached previews are owned by the Stage, not by projects or the global bitmap store. */
export class PhotoCache{
 private entries=new Map<string,{bitmap:ImageBitmap,key:string,canvas:HTMLCanvasElement}>();
 get(id:string,b:ImageBitmap,key:string){const e=this.entries.get(id);return e?.bitmap===b&&e.key===key?e.canvas:undefined;}
 put(id:string,b:ImageBitmap,key:string,canvas:HTMLCanvasElement){
  this.remove(id);let pixels=[...this.entries.values()].reduce((n,e)=>n+e.canvas.width*e.canvas.height,canvas.width*canvas.height);
  while(pixels>4_000_000&&this.entries.size){const first=this.entries.keys().next().value!;const c=this.entries.get(first)!.canvas;pixels-=c.width*c.height;this.remove(first);}
  this.entries.set(id,{bitmap:b,key,canvas});
 }
 private remove(id:string){const e=this.entries.get(id);if(e){e.canvas.width=1;e.canvas.height=1;this.entries.delete(id);}}
 clear(){for(const id of this.entries.keys())this.remove(id);}
}
export function photoSource(b:ImageBitmap,edits:PhotoEdits,w:number,h:number,id='',cache?:PhotoCache):ImageBitmap|HTMLCanvasElement{
 if(neutralPhoto(edits))return b;
 const factor=Math.min(1,8192/Math.max(w,h),Math.sqrt((cache?1_000_000:20_000_000)/(w*h)));
 w=Math.max(1,Math.round(w*factor));h=Math.max(1,Math.round(h*factor));
 const key=w+'x'+h+JSON.stringify(edits),existing=cache?.get(id,b,key);if(existing)return existing;
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('No se pudo preparar el ajuste fotográfico');
 ctx.imageSmoothingQuality='high';ctx.drawImage(b,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h);applyPhotoEdits(pixels.data,w,h,edits);ctx.putImageData(pixels,0,0);
 cache?.put(id,b,key,canvas);return canvas;
}
