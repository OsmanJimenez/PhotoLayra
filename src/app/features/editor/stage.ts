import {PhotoCache} from '../../core/photo-render';
import {AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, computed, effect, inject, input, output, signal} from '@angular/core';
import {Store} from '../../core/store';
import {drawProject} from '../../core/render';
import {clamp, layerCorners, pointInLayer, snapPosition, LIMITS} from '../../domain/index';
import type {Layer,Point,Project,Size} from '../../domain/index';
import {anchoredPan,canvasToScreen,clampPan,distance,MAX_ZOOM,MIN_ZOOM,midpoint,nearestCorner,resizeFromCorner,rotationHandle,rotationFromPointer,screenToCanvas,viewportFor,type Corner,type View} from './stage-geometry';

type MoveGesture={kind:'move';id:number;start:Point;layer:Layer};
type ResizeGesture={kind:'resize';id:number;start:Point;layer:Layer;corner:Corner;handleOffset:Point};
type RotateGesture={kind:'rotate';id:number;start:Point;layer:Layer;startCanvas:Point};
type PanGesture={kind:'pan';id:number;start:Point;pan:Point};
type PinchGesture={kind:'pinch';first:number;second:number;startDistance:number;anchor:Point;zoom:number};
type PhotoGesture={kind:'photo';id:number;start:Point;last:Point;axis:'x'|'y'|null};
type Gesture=PhotoGesture|MoveGesture|ResizeGesture|RotateGesture|PanGesture|PinchGesture|null;
const ORIGIN:Point={x:0,y:0};

@Component({
  selector:'lm-stage', standalone:true, changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <canvas #surface tabindex="0" role="img" [attr.aria-label]="photoMode()?'Vista del ajuste. Desliza horizontal para cambiar el valor y vertical para elegir parámetro. Dos dedos para aplicar zoom.':'Lienzo de edición. Toca una capa para moverla. Usa las esquinas para cambiar el tamaño. Mango circular para girar. Flechas para mover; corchetes para girar la capa seleccionada.'"
      [style.cursor]="panMode()?'grab':'default'"
      (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="cancel($event)" (lostpointercapture)="cancel($event)"
      (wheel)="wheel($event)" (keydown)="key($event)"></canvas>
    @if(!store.project()?.layers?.length){<div class="stage-hint" aria-live="polite">Añade una imagen, texto o forma</div>}
  `,
  styles:[`
    :host{display:block;position:relative;min-width:0;min-height:0;overflow:hidden;background:var(--stage)}
    canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;outline-offset:-3px}
    .stage-hint{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);padding:5px 11px;border-radius:7px;background:var(--surface);color:var(--muted);border:1px solid var(--line);font-size:12px;white-space:nowrap;pointer-events:none;max-width:calc(100% - 16px);overflow:hidden;text-overflow:ellipsis}
  `],
})
export class Stage implements AfterViewInit,OnDestroy{
  readonly store=inject(Store);
  readonly panMode=input(false);
  readonly previewOnly=input(false);
  readonly snapping=input(true);
  readonly photoMode=input(false);readonly comparing=input(false);readonly photoGesture=output<{axis:'x'|'y';delta:number}>();
  private photoCache=new PhotoCache();
  readonly zoom=signal(1);
  readonly zoomPercent=computed(()=>Math.round(this.zoom()*100));
  private pan=signal<Point>(ORIGIN);
  private viewport=signal<Size>({width:1,height:1});
  private guide=signal<{x:number[];y:number[]}>({x:[],y:[]});
  @ViewChild('surface',{static:true}) surface!:ElementRef<HTMLCanvasElement>;
  private observer?:ResizeObserver;private scratch?:HTMLCanvasElement;
  private pointers=new Map<number,Point>();
  private gesture:Gesture=null;
  private priorSelection:string|null=null;
  private frame=0;private initialized=false;
  private lastProjectId:string|undefined;
  constructor(){
    effect(()=>{
      const project=this.store.project(),id=project?.id;
      this.store.bitmapsRevision();this.store.selectedId();this.previewOnly();this.photoMode();this.comparing();this.zoom();this.pan();this.viewport();this.guide();
      if(this.initialized&&id!==this.lastProjectId){this.lastProjectId=id;this.resetView();}
      this.schedule();
    });
  }
  ngAfterViewInit(){
    this.scratch=document.createElement('canvas');this.initialized=true;
    const el=this.surface.nativeElement;
    this.lastProjectId=this.store.project()?.id;this.observeSize();
    this.observer=new ResizeObserver(()=>this.observeSize());this.observer.observe(el);
    this.schedule();
  }
  ngOnDestroy(){
    this.photoCache.clear();this.observer?.disconnect();if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;this.cancelGesture();
    if(this.scratch){this.scratch.width=1;this.scratch.height=1;}
  }
  private observeSize(){
    const el=this.surface.nativeElement,size={width:Math.max(1,el.clientWidth),height:Math.max(1,el.clientHeight)};
    this.viewport.set(size);const p=this.store.project();
    if(p)this.pan.set(clampPan(size,p,this.zoom(),this.pan()));
    this.schedule();
  }
  resetView(){this.zoom.set(1);this.pan.set(ORIGIN);this.schedule();}
  zoomIn(){this.zoomAround(this.zoom()*1.25,this.center());}
  zoomOut(){this.zoomAround(this.zoom()/1.25,this.center());}
  private center(){const v=this.viewport();return {x:v.width/2,y:v.height/2};}
  private view(p:Project):View{return viewportFor(this.viewport(),p,this.zoom(),this.pan());}
  private zoomAround(z:number,focus:Point){
    const p=this.store.project();if(!p)return;const view=this.view(p),next=clamp(z,MIN_ZOOM,MAX_ZOOM);
    const anchor=screenToCanvas(view,focus);
    this.zoom.set(next);this.pan.set(anchoredPan(this.viewport(),p,next,focus,anchor));this.schedule();
  }
  private schedule(){
    if(!this.initialized||this.frame)return;
    this.frame=requestAnimationFrame(()=>{this.frame=0;this.paint();});
  }
  private paint(){
    const canvas=this.surface.nativeElement,dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1)),v=this.viewport();
    const width=Math.max(1,Math.round(v.width*dpr)),height=Math.max(1,Math.round(v.height*dpr));
    if(canvas.width!==width)canvas.width=width;if(canvas.height!==height)canvas.height=height;
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,v.width,v.height);
    const p=(this.comparing()?this.store.hist()?.present:this.store.project()),scratch=this.scratch;if(!p||!scratch)return;
    const view=this.view(p),x=view.origin.x,y=view.origin.y,w=p.width*view.scale,h=p.height*view.scale;
    // Compose at screen resolution bounded to 2 MP. Original pixels stay in ImageBitmaps for export.
    const ratio=Math.min(view.scale*dpr,1800/Math.max(p.width,p.height),Math.sqrt(2_000_000/(p.width*p.height)));
    const sw=Math.max(1,Math.round(ratio*p.width)),sh=Math.max(1,Math.round(ratio*p.height));
    if(scratch.width!==sw)scratch.width=sw;if(scratch.height!==sh)scratch.height=sh;
    const sctx=scratch.getContext('2d');if(!sctx)return;
    drawProject(sctx,p,this.store.bitmaps,sw,sh,undefined,undefined,this.photoCache);
    ctx.save();
    ctx.shadowColor='#15152355';ctx.shadowBlur=14;ctx.fillStyle='#eeeeee';ctx.fillRect(x,y,w,h);ctx.shadowBlur=0;
    ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    if(p.background===null){
      // Draw checker only in the visible intersection, so zoom never allocates huge checkerboards.
      const step=12,startX=Math.max(0,Math.floor(-x/step)),endX=Math.min(Math.ceil(w/step),Math.ceil((v.width-x)/step));
      const startY=Math.max(0,Math.floor(-y/step)),endY=Math.min(Math.ceil(h/step),Math.ceil((v.height-y)/step));
      ctx.fillStyle='#c9cbd2';
      for(let row=startY;row<endY;row++)for(let col=startX;col<endX;col++)if((row+col)%2===0)ctx.fillRect(x+col*step,y+row*step,step,step);
    }
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(scratch,x,y,w,h);ctx.restore();
    ctx.strokeStyle='#73788c';ctx.lineWidth=1;ctx.strokeRect(x-.5,y-.5,w+1,h+1);
    if(this.previewOnly()||this.photoMode())return;
    const selected=this.store.selected();if(selected&&selected.visible&&selected.opacity>0)this.selection(ctx,view,selected);
    const guides=this.guide();ctx.save();ctx.strokeStyle='#00adba';ctx.lineWidth=1;ctx.setLineDash([5,4]);
    for(const gx of guides.x){const s=x+gx*view.scale;ctx.beginPath();ctx.moveTo(s,Math.max(0,y-8));ctx.lineTo(s,Math.min(v.height,y+h+8));ctx.stroke();}
    for(const gy of guides.y){const s=y+gy*view.scale;ctx.beginPath();ctx.moveTo(Math.max(0,x-8),s);ctx.lineTo(Math.min(v.width,x+w+8),s);ctx.stroke();}
    ctx.restore();
  }
  private selection(ctx:CanvasRenderingContext2D,view:View,layer:Layer){
    const points=layerCorners(layer).map(p=>canvasToScreen(view,p));
    ctx.save();ctx.lineWidth=2;ctx.strokeStyle=layer.locked?'#8f929d':'#6551ec';ctx.shadowColor='#ffffffa0';ctx.shadowBlur=2;
    if(layer.locked)ctx.setLineDash([5,4]);
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.stroke();ctx.setLineDash([]);
    if(!layer.locked){
      for(const p of points){ctx.fillStyle='#ffffff';ctx.strokeStyle='#6551ec';ctx.fillRect(p.x-5,p.y-5,10,10);ctx.strokeRect(p.x-5,p.y-5,10,10);}
      const rotation=rotationHandle(layer,view,this.viewport());
      if(rotation){
        const {edge,handle}=rotation;
        ctx.beginPath();ctx.moveTo(edge.x,edge.y);ctx.lineTo(handle.x,handle.y);ctx.stroke();
        ctx.beginPath();ctx.arc(handle.x,handle.y,12,0,Math.PI*2);ctx.fillStyle='#ffffff';ctx.fill();ctx.stroke();
        ctx.shadowBlur=0;ctx.beginPath();ctx.arc(handle.x,handle.y,6,-.8*Math.PI,.8*Math.PI);ctx.stroke();
        ctx.beginPath();ctx.moveTo(handle.x-6,handle.y-5);ctx.lineTo(handle.x-6,handle.y);ctx.lineTo(handle.x-1,handle.y);ctx.stroke();
      }
      if(this.gesture?.kind==='rotate'){
        const angle=String(Math.round(layer.rotation*10)/10)+'°',v=this.viewport();
        ctx.font='600 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowBlur=0;
        const width=ctx.measureText(angle).width+18,x=clamp((rotation?.handle.x??v.width/2),width/2,v.width-width/2);
        const y=clamp((rotation?.handle.y??v.height/2)-33,15,v.height-15);
        ctx.fillStyle='#242039';ctx.fillRect(x-width/2,y-13,width,26);ctx.fillStyle='#ffffff';ctx.fillText(angle,x,y);
      }
    }
    ctx.restore();
  }
  private point(e:PointerEvent|WheelEvent):Point{
    const b=this.surface.nativeElement.getBoundingClientRect();
    return {x:e.clientX-b.left,y:e.clientY-b.top};
  }
  down(e:PointerEvent){
    if(e.button!==0&&e.pointerType==='mouse')return;
    const project=this.store.project();if(!project||this.store.busy())return;
    e.preventDefault();this.surface.nativeElement.focus({preventScroll:true});
    this.surface.nativeElement.setPointerCapture(e.pointerId);
    const point=this.point(e);this.pointers.set(e.pointerId,point);
    if(this.pointers.size===1)this.priorSelection=this.store.selectedId();
    if(this.pointers.size>=2){
      if(this.gesture?.kind==='pinch')return;
      if(!this.photoMode()){this.store.cancelPreview();this.store.selectedId.set(this.priorSelection);}this.clearGuides();
      const pairs=[...this.pointers.entries()],a=pairs[0],b=pairs[1];
      this.gesture={kind:'pinch',first:a[0],second:b[0],startDistance:Math.max(1,distance(a[1],b[1])),anchor:screenToCanvas(this.view(project),midpoint(a[1],b[1])),zoom:this.zoom()};return;
    }
    if(this.photoMode()){this.gesture={kind:'photo',id:e.pointerId,start:point,last:point,axis:null};return;}
    if(this.panMode()||this.previewOnly()){
      this.gesture={kind:'pan',id:e.pointerId,start:point,pan:{...this.pan()}};return;
    }
    const view=this.view(project),selected=this.store.selected(),canvasPoint=screenToCanvas(view,point);
    if(selected?.visible&&!selected.locked&&selected.opacity>0){
      const corner=nearestCorner(selected,view,point),rotation=rotationHandle(selected,view,this.viewport());
      const cornerDistance=corner===null?Infinity:distance(point,canvasToScreen(view,layerCorners(selected)[corner]));
      if(rotation&&distance(point,rotation.handle)<=24&&distance(point,rotation.handle)<cornerDistance){
        this.gesture={kind:'rotate',id:e.pointerId,start:point,layer:{...selected},startCanvas:canvasPoint};return;
      }
      if(corner!==null){
        const handle=layerCorners(selected)[corner];
        this.gesture={kind:'resize',id:e.pointerId,start:point,layer:{...selected},corner,handleOffset:{x:handle.x-canvasPoint.x,y:handle.y-canvasPoint.y}};return;
      }
    }
    // Existing selection has priority over overlapping art, allowing edits after selecting it in the layer list.
    const hit=selected&&pointInLayer(selected,canvasPoint)?selected:[...project.layers].reverse().find(l=>pointInLayer(l,canvasPoint));
    this.store.selectedId.set(hit?.id??null);
    if(hit&&!hit.locked){this.gesture={kind:'move',id:e.pointerId,start:point,layer:{...hit}};}
    else if(!hit&&this.zoom()>1){this.gesture={kind:'pan',id:e.pointerId,start:point,pan:{...this.pan()}};}
    else this.gesture=null;
    this.schedule();
  }
  move(e:PointerEvent){
    if(!this.pointers.has(e.pointerId))return;
    e.preventDefault();const point=this.point(e);this.pointers.set(e.pointerId,point);
    const g=this.gesture,p=this.store.project();if(!g||!p)return;
    if(g.kind==='pinch'){
      const a=this.pointers.get(g.first),b=this.pointers.get(g.second);if(!a||!b)return;
      const zoom=clamp(g.zoom*distance(a,b)/g.startDistance,MIN_ZOOM,MAX_ZOOM);
      this.zoom.set(zoom);this.pan.set(anchoredPan(this.viewport(),p,zoom,midpoint(a,b),g.anchor));this.schedule();return;
    }
    if(g.id!==e.pointerId||distance(point,g.start)<2&&!this.store.preview())return;
    if(g.kind==='photo'){
      const dx=point.x-g.start.x,dy=point.y-g.start.y;
      if(!g.axis&&Math.hypot(dx,dy)>=8)g.axis=Math.abs(dx)>=Math.abs(dy)?'x':'y';
      if(g.axis==='x'){const delta=Math.trunc((point.x-g.last.x)/2);if(delta){this.photoGesture.emit({axis:'x',delta});g.last.x+=delta*2;}}
      if(g.axis==='y'){const delta=Math.trunc((point.y-g.last.y)/36);if(delta){this.photoGesture.emit({axis:'y',delta});g.last.y+=delta*36;}}
      return;
    }
    if(g.kind==='pan'){
      this.pan.set(clampPan(this.viewport(),p,this.zoom(),{x:g.pan.x+point.x-g.start.x,y:g.pan.y+point.y-g.start.y}));this.schedule();return;
    }
    const view=this.view(p);
    if(g.kind==='rotate'){
      // Freeze near the center instead of producing an undefined angle or a jump.
      const mapped=screenToCanvas(view,point);
      if(distance(point,canvasToScreen(view,{x:g.layer.x,y:g.layer.y}))>=8){
        const rotation=rotationFromPointer(g.layer,g.startCanvas,mapped,this.snapping());
        if(rotation!==null)this.store.previewLayer(g.layer.id,{rotation});
      }
    }else if(g.kind==='resize'){
      const mapped=screenToCanvas(view,point),patch=resizeFromCorner(g.layer,g.corner,{x:mapped.x+g.handleOffset.x,y:mapped.y+g.handleOffset.y});
      // Font size is independent for numeric box edits; proportional corner drag scales text visually.
      if(g.layer.kind==='text')this.store.previewLayer(g.layer.id,{...patch,fontSize:clamp(g.layer.fontSize*patch.width/g.layer.width,1,4096)});
      else this.store.previewLayer(g.layer.id,patch);
    }else{
      let position={x:clamp(g.layer.x+(point.x-g.start.x)/view.scale,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),y:clamp(g.layer.y+(point.y-g.start.y)/view.scale,-LIMITS.maxCoordinate,LIMITS.maxCoordinate)};
      if(this.snapping()){
        const snap=snapPosition(g.layer,position,p,p.layers.filter(l=>l.id!==g.layer.id),7/view.scale);
        position={x:snap.x,y:snap.y};this.guide.set({x:snap.guidesX,y:snap.guidesY});
      }
      this.store.previewLayer(g.layer.id,position);
    }
    this.schedule();
  }
  up(e:PointerEvent){
    if(!this.pointers.has(e.pointerId))return;
    const g=this.gesture;this.pointers.delete(e.pointerId);
    if(g?.kind==='pinch'){
      if(g.first===e.pointerId||g.second===e.pointerId){
        const remaining=[...this.pointers.entries()][0];
        this.gesture=remaining?{kind:'pan',id:remaining[0],start:remaining[1],pan:{...this.pan()}}:null;
      }
    }else if(g?.id===e.pointerId){
      if(g.kind==='move'||g.kind==='resize'||g.kind==='rotate')this.store.commitPreview();
      this.gesture=null;this.clearGuides();
    }
    if(!this.pointers.size)this.priorSelection=null;
    this.schedule();
  }
  cancel(e:PointerEvent){
    if(!this.pointers.has(e.pointerId))return;
    this.pointers.delete(e.pointerId);this.cancelGesture();this.schedule();
  }
  private clearGuides(){this.guide.set({x:[],y:[]});}
  private cancelGesture(){
    if(this.gesture?.kind==='move'||this.gesture?.kind==='resize'||this.gesture?.kind==='rotate')this.store.cancelPreview();
    this.gesture=null;this.pointers.clear();this.priorSelection=null;this.clearGuides();
  }
  wheel(e:WheelEvent){if(!this.store.project())return;e.preventDefault();this.zoomAround(this.zoom()*Math.exp(-e.deltaY*.0015),this.point(e));}
  key(e:KeyboardEvent){
    if(this.photoMode())return;
    const layer=this.store.selected();if(e.key==='Escape'){this.cancelGesture();this.store.selectedId.set(null);return;}
    if(!layer||layer.locked||this.previewOnly()||this.store.busy())return;
    if(e.key==='['||e.key===']'){e.preventDefault();this.store.edit(layer.id,{rotation:layer.rotation+(e.key===']'?1:-1)*(e.shiftKey?15:1)});return;}
    const amount=e.shiftKey?10:1;
    const delta=({'ArrowLeft':[-1,0],'ArrowRight':[1,0],'ArrowUp':[0,-1],'ArrowDown':[0,1]} as Record<string,number[]>)[e.key];
    if(delta){e.preventDefault();this.store.edit(layer.id,{x:clamp(layer.x+delta[0]*amount,-LIMITS.maxCoordinate,LIMITS.maxCoordinate),y:clamp(layer.y+delta[1]*amount,-LIMITS.maxCoordinate,LIMITS.maxCoordinate)});}
  }
}
