/** Non-destructive, source-image-relative photo recipe. All values are integer UI units. */
export const PHOTO_DEFAULTS={exposure:0,brightness:0,contrast:0,saturation:0,warmth:0,tint:0,shadows:0,highlights:0,ambiance:0,structure:0,sharpness:0,curveLow:25,curveMid:50,curveHigh:75,vignette:0,vignetteRadius:65,localExposure:0,localX:50,localY:50,localRadius:35} as const;
export type PhotoKey=keyof typeof PHOTO_DEFAULTS;
export type PhotoEdits={ [K in PhotoKey]:number };
export const PHOTO_KEYS=Object.keys(PHOTO_DEFAULTS) as PhotoKey[];
export function photoDefaults():PhotoEdits{return {...PHOTO_DEFAULTS};}
export function photoBounds(key:PhotoKey):[number,number]{return key.startsWith('curve')||key==='structure'||key==='sharpness'||key==='vignetteRadius'||key==='localX'||key==='localY'||key==='localRadius'?[0,100]:[-100,100];}
export function neutralPhoto(e:PhotoEdits){return PHOTO_KEYS.every(k=>e[k]===PHOTO_DEFAULTS[k]);}
const clamp=(x:number,lo=0,hi=255)=>Math.max(lo,Math.min(hi,x));
export function patchPhoto(e:PhotoEdits,key:PhotoKey,value:number):PhotoEdits{
 const [lo,hi]=photoBounds(key);let v=clamp(Math.round(value),lo,hi);
 if(key==='curveLow')v=Math.min(v,e.curveMid);
 if(key==='curveMid')v=clamp(v,e.curveLow,e.curveHigh);
 if(key==='curveHigh')v=Math.max(v,e.curveMid);
 return {...e,[key]:v};
}
export const PHOTO_PRESETS=[
 {id:'original',name:'Original',edits:photoDefaults()},
 {id:'sun',name:'Luz suave',edits:{...photoDefaults(),brightness:9,shadows:22,highlights:-18,warmth:10}},
 {id:'film',name:'Película',edits:{...photoDefaults(),contrast:17,saturation:-16,warmth:13,curveLow:31,curveHigh:81,vignette:-24}},
 {id:'mono',name:'Monocromo',edits:{...photoDefaults(),saturation:-100,contrast:20,structure:16}},
 {id:'cool',name:'Frío',edits:{...photoDefaults(),warmth:-27,saturation:8,contrast:9}},
 {id:'matte',name:'Mate',edits:{...photoDefaults(),contrast:-12,curveLow:33,curveHigh:68,saturation:-13}},
] as const;
const luma=(r:number,g:number,b:number)=>.2126*r+.7152*g+.0722*b;
export function photoCurve(v:number,e:PhotoEdits){
 const points=[0,e.curveLow*2.55,e.curveMid*2.55,e.curveHigh*2.55,255];
 const p=clamp(v)/63.75,i=Math.min(3,Math.floor(p));return points[i]+(points[i+1]-points[i])*(p-i);
}
/** Straight RGBA image data; preserve alpha exactly and leave completely transparent samples alone.
 * Scratch memory for spatial detail is bounded to three luminance rows. */
export function applyPhotoEdits(data:Uint8ClampedArray,width:number,height:number,e:PhotoEdits){
 if(width*height*4!==data.length)throw Error('Dimensiones de píxeles inválidas');
 if(neutralPhoto(e))return;
 const lut=new Float32Array(256),ev=2**(e.exposure/50),contrast=2**(e.contrast/100);
 for(let i=0;i<256;i++){const n=i/255,linear=n<=.04045?n/12.92:((n+.055)/1.055)**2.4,v=linear*ev;
 lut[i]=(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055)*255;}
 const sat=1+e.saturation/100,curved=e.curveLow!==25||e.curveMid!==50||e.curveHigh!==75;
 const points=[0,e.curveLow*2.55,e.curveMid*2.55,e.curveHigh*2.55,255];
 const curve=(v:number)=>{const p=clamp(v)/63.75,i=Math.min(3,Math.floor(p));return points[i]+(points[i+1]-points[i])*(p-i);};
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;if(!data[i+3])continue;
  let r=lut[data[i]],g=lut[data[i+1]],b=lut[data[i+2]],l=clamp(luma(r,g,b))/255;
  const tone=e.brightness*.75+e.shadows*.9*(1-l)**2+e.highlights*.9*l*l+e.ambiance*.8*(.5-l);
  r=(r+tone-127.5)*contrast+127.5+e.warmth*.42+e.tint*.24;
  g=(g+tone-127.5)*contrast+127.5-e.tint*.44;
  b=(b+tone-127.5)*contrast+127.5-e.warmth*.42+e.tint*.24;
  l=luma(r,g,b);r=l+(r-l)*sat;g=l+(g-l)*sat;b=l+(b-l)*sat;
  if(curved){r=curve(r);g=curve(g);b=curve(b);}
  let edge=0;
  if(e.vignette){const distance=Math.hypot((x+.5-width/2)/Math.max(1,width/2),(y+.5-height/2)/Math.max(1,height/2));
   const radius=e.vignetteRadius/100,falloff=clamp((distance-radius)/Math.max(.1,1.42-radius),0,1)**2;edge=e.vignette*1.8*falloff;}
  // Soft, elliptical region in original-image-normalized coordinates.
  let local=0;
  if(e.localExposure){const localDistance=Math.hypot((x+.5)/width-e.localX/100,(y+.5)/height-e.localY/100);
   const localFalloff=1-clamp(localDistance/Math.max(.01,e.localRadius/100),0,1);local=e.localExposure*1.75*localFalloff*localFalloff*(3-2*localFalloff);}
  data[i]=r+edge+local;data[i+1]=g+edge+local;data[i+2]=b+edge+local;
 }
 if(!e.structure&&!e.sharpness)return;
 const row=(y:number)=>Float32Array.from({length:width},(_,x)=>{const i=(y*width+x)*4;return data[i+3]?luma(data[i],data[i+1],data[i+2]):-1;});
 let prev=row(0),mid=row(0),next=row(Math.min(1,height-1));
 for(let y=0;y<height;y++){
  for(let x=0;x<width;x++){const i=(y*width+x)*4,l=mid[x];if(l<0)continue;
   let total=0,count=0;
   const a=prev[x],b=next[x],c=mid[Math.max(0,x-1)],d=mid[Math.min(width-1,x+1)];
   if(a>=0){total+=a;count++;}if(b>=0){total+=b;count++;}if(c>=0){total+=c;count++;}if(d>=0){total+=d;count++;}
   const mean=count?total/count:l,difference=l-mean;
   const delta=difference*(e.sharpness/65+e.structure/100*(1-Math.min(1,Math.abs(difference)/100)));
   data[i]+=delta;data[i+1]+=delta;data[i+2]+=delta;
  }
  prev=mid;mid=next;next=y+2<height?row(y+2):mid;
 }
}
