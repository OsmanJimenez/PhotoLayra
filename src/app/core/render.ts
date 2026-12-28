import {photoSource,type PhotoCache} from './photo-render';
import {validateExportSize,validateColor} from '../domain/index';
import type {Project,Layer} from '../domain/index';
export type BitmapMap=Map<string,ImageBitmap>;
export function drawProject(ctx:CanvasRenderingContext2D,project:Project,bitmaps:BitmapMap,width=project.width,height=project.height,matte?:string,skip?:string|null,cache?:PhotoCache){
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
 ctx.setTransform(width/project.width,0,0,height/project.height,0,0);
 if(matte||project.background){ctx.fillStyle=project.background??matte!;ctx.fillRect(0,0,project.width,project.height);}
 for(const l of project.layers)if(l.visible&&l.id!==skip)drawLayer(ctx,l,bitmaps,width/project.width,height/project.height,cache);
 ctx.setTransform(1,0,0,1,0,0);
}
function drawLayer(ctx:CanvasRenderingContext2D,l:Layer,bitmaps:BitmapMap,sx:number,sy:number,cache?:PhotoCache){
 ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.rotation*Math.PI/180);ctx.scale(l.flipX?-1:1,l.flipY?-1:1);ctx.globalAlpha=l.opacity;
 if(l.kind==='raster'){ctx.globalCompositeOperation=l.blend;const b=bitmaps.get(l.assetId);if(b){const source=photoSource(b,l.edits,l.width*Math.max(sx,sy),l.height*Math.max(sx,sy),l.id,cache);ctx.drawImage(source,-l.width/2,-l.height/2,l.width,l.height);if(!cache&&source instanceof HTMLCanvasElement){source.width=1;source.height=1;}}}
 else if(l.kind==='shape'){ctx.fillStyle=l.color;ctx.beginPath();if(l.shape==='ellipse')ctx.ellipse(0,0,l.width/2,l.height/2,0,0,2*Math.PI);else ctx.rect(-l.width/2,-l.height/2,l.width,l.height);ctx.fill();}
 else{ctx.beginPath();ctx.rect(-l.width/2,-l.height/2,l.width,l.height);ctx.clip();ctx.fillStyle=l.color;ctx.font=`${l.fontWeight} ${l.fontSize}px ${l.fontFamily==='sans-serif'?'system-ui,sans-serif':l.fontFamily}`;ctx.textAlign=l.align;ctx.textBaseline='middle';const x=l.align==='left'?-l.width/2:l.align==='right'?l.width/2:0;const lines=l.text.split('\n');const lineHeight=l.fontSize*1.2;for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,(i-(lines.length-1)/2)*lineHeight,l.width);}
 ctx.restore();
}
export async function renderBlob(project:Project,bitmaps:BitmapMap,format:'png'|'jpeg',width:number,height:number,matte='#ffffff',quality=.92){
 validateExportSize(width,height);if(format!=='png'&&format!=='jpeg')throw Error('Formato no compatible.');if(format==='jpeg'){validateColor(matte);if(!Number.isFinite(quality)||quality<.2||quality>1)throw Error('Calidad JPEG no válida.');}
 for(const l of project.layers)if(l.visible&&l.kind==='raster'&&!bitmaps.has(l.assetId))throw Error('Una capa no está disponible. Vuelve a abrir el proyecto.');
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw Error('No se pudo preparar la imagen.');
 drawProject(ctx,project,bitmaps,width,height,format==='jpeg'?matte:undefined);
 try{return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No se pudo crear el archivo. Reduce el tamaño.')),format==='png'?'image/png':'image/jpeg',quality));}finally{canvas.width=1;canvas.height=1;}
}
