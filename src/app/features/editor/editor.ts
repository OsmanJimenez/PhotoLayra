import {ChangeDetectionStrategy,Component,ElementRef,HostListener,OnDestroy,OnInit,ViewChild,computed,inject,signal} from '@angular/core';
import {ActivatedRoute,Router} from '@angular/router';
import {AtralumeButton} from '@osmanjimenez/atralume/button';
import {Store} from '../../core/store';
import {isAndroidFileAccess,pickImage,type SaveDestination} from '../../core/files';
import type {ExportFormat} from '../../core/export-format';
import {Icon} from '../../shared/icon';
import {Sheet} from '../../shared/sheet';
import {LIMITS,validateColor,validateCanvasSize,validateExportSize,PHOTO_DEFAULTS,PHOTO_PRESETS,photoBounds,patchPhoto,photoDefaults,normalizeRotation,type PhotoKey,type PhotoEdits} from '../../domain/index';
import type {Project} from '../../domain/index';
import {Stage} from './stage';
import {Layers} from './layers';
import {Inspector} from './inspector';
import {LookPreview} from './look-preview';

type PhotoTool='light'|'detail'|'curves'|'vignette'|'looks'|'crop'|'selective'|'white'|'rotate';
type Param={key:PhotoKey;name:string};
const PHOTO_TOOLS:Record<PhotoTool,{name:string;params:Param[]}>={
 light:{name:'Mejorar foto',params:[{key:'exposure',name:'Exposición'},{key:'brightness',name:'Brillo'},{key:'contrast',name:'Contraste'},{key:'saturation',name:'Saturación'},{key:'shadows',name:'Sombras'},{key:'highlights',name:'Luces'},{key:'ambiance',name:'Ambiente'}]},
 white:{name:'Balance de blancos',params:[{key:'warmth',name:'Calidez'},{key:'tint',name:'Matiz'}]},
 rotate:{name:'Girar capa',params:[]},
 detail:{name:'Detalle',params:[{key:'structure',name:'Estructura'},{key:'sharpness',name:'Nitidez'}]},
 curves:{name:'Curvas',params:[{key:'curveLow',name:'Sombras'},{key:'curveMid',name:'Medios tonos'},{key:'curveHigh',name:'Luces'}]},
 vignette:{name:'Viñeta',params:[{key:'vignette',name:'Intensidad'},{key:'vignetteRadius',name:'Radio'}]},
 selective:{name:'Luz selectiva',params:[{key:'localExposure',name:'Luz local'},{key:'localX',name:'Centro X'},{key:'localY',name:'Centro Y'},{key:'localRadius',name:'Radio'}]},
 looks:{name:'Estilos',params:[]},crop:{name:'Recortar',params:[]}
};
type Panel='tools'|'add' |'layers'|'inspector'|'canvas'|'export'|'rename'|'zoom'|'save-error'|null;
type Dimension='width'|'height';
@Component({
  selector:'lm-editor',standalone:true,imports:[AtralumeButton,Icon,Sheet,Stage,Layers,Inspector,LookPreview],changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./editor.html',styleUrl:'./editor.css',
})
export class Editor implements OnInit,OnDestroy{
  readonly store=inject(Store);
  readonly nativeFiles=isAndroidFileAccess();readonly picking=signal(false);
  private readonly route=inject(ActivatedRoute);private readonly router=inject(Router);
  readonly photoTool=signal<PhotoTool|null>(null);readonly comparing=signal(false);readonly parameterIndex=signal(0);
  readonly cropValues=signal([0,0,0,0]);readonly cropNames=['Izquierda','Arriba','Derecha','Abajo'];
  readonly photoTools=PHOTO_TOOLS;readonly presets=PHOTO_PRESETS;
  readonly activeParams=computed(()=>this.photoTool()?PHOTO_TOOLS[this.photoTool()!].params:[]);
  readonly parameter=computed(()=>this.activeParams()[this.parameterIndex()]);
  readonly currentPhoto=computed(()=>{const l=this.store.selected();return l?.kind==='raster'?l.edits:photoDefaults();});
  readonly selectedRaster=computed(()=>{const l=this.store.selected();return l?.kind==='raster'?l:null;});
  readonly editableLayer=computed(()=>{const l=this.store.selected();return !!l&&l.visible&&!l.locked;});
  readonly editablePhoto=computed(()=>{const l=this.store.selected();return l?.kind==='raster'&&l.visible&&!l.locked;});
  readonly rotationDisplay=computed(()=>Math.round((this.store.selected()?.rotation??0)*10)/10);
  readonly photoValue=computed(()=>{const p=this.parameter();return p?this.currentPhoto()[p.key]:0;});
  readonly photoLimits=computed(()=>this.parameter()?photoBounds(this.parameter()!.key):[-100,100]);
  readonly curvePoints=computed(()=>{const e=this.currentPhoto();return '0,100 25,'+(100-e.curveLow)+' 50,'+(100-e.curveMid)+' 75,'+(100-e.curveHigh)+' 100,0';});
  readonly sheet=signal<Panel>(null);readonly panMode=signal(false);readonly previewOnly=signal(false);readonly snapping=signal(true);
  readonly canvasWidth=signal(1080);readonly canvasHeight=signal(1080);readonly canvasBackground=signal<string|null>(null);
  readonly exportWidth=signal(1080);readonly exportHeight=signal(1080);readonly exportAspect=signal(true);
  readonly format=signal<ExportFormat>('png');readonly matte=signal('#FFFFFF');readonly quality=signal(92);readonly draftName=signal('');
  readonly canvasValid=computed(()=>this.validSize(this.canvasWidth(),this.canvasHeight(),false));
  readonly exportValid=computed(()=>this.validSize(this.exportWidth(),this.exportHeight(),true));
  readonly palette=['#FFFFFF','#171923','#FFDD9C','#71BFA3','#A69AFF','#B5D8F0'];
  readonly saveLabel=computed(()=>this.store.saveState()==='saved'?'Guardado':this.store.saveState()==='saving'?'Guardando…':'No guardado');
  readonly saveError=computed(()=>this.store.saveState()==='error');
  readonly canAdd=computed(()=>!!this.store.project()&&this.store.project()!.layers.length<LIMITS.maxLayers&&!this.store.busy()&&!this.picking());
  @ViewChild(Stage) stage?:Stage;
  @ViewChild('imagePicker',{static:true}) imagePicker!:ElementRef<HTMLInputElement>;
  private routeSubscription?:ReturnType<ActivatedRoute['paramMap']['subscribe']>;
  private currentId='';
  ngOnInit(){
    this.routeSubscription=this.route.paramMap.subscribe(params=>{
      const id=params.get('id');if(!id){void this.router.navigateByUrl('/');return;}
      this.currentId=id;this.sheet.set(null);this.panMode.set(false);this.previewOnly.set(false);void this.store.open(id).then(()=>this.stage?.resetView());
    });
  }
  ngOnDestroy(){if(this.photoTool())this.finishPhoto(false);this.routeSubscription?.unsubscribe();}
  retryOpen(){if(this.currentId)void this.store.open(this.currentId);}
  async back(){
    if(this.store.busy())return;
    if(this.photoTool()){this.finishPhoto(false);return;}
    this.store.commitPreview();
    if(!await this.store.close()){this.openSheet('save-error');return;}
    await this.router.navigateByUrl('/');
  }
  startPhoto(tool:PhotoTool){
    if(tool!=='crop'&&(tool==='rotate'?!this.editableLayer():!this.editablePhoto())){this.store.show(tool==='rotate'?'Selecciona una capa visible y desbloqueada.':'Selecciona una capa de imagen visible y desbloqueada.');return;}
    this.store.commitPreview();this.sheet.set(null);this.parameterIndex.set(0);this.cropValues.set([0,0,0,0]);this.comparing.set(false);this.photoTool.set(tool);this.previewOnly.set(false);this.panMode.set(false);
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('#photo-slider,#rotation-slider,.photo-controls button')?.focus({preventScroll:true}));
  }
  cropInput(index:number,event:Event){
    const source=this.store.hist()?.present;if(!source)return;const values=[...this.cropValues()];
    const v=Math.max(0,Math.min(49,Math.round(Number((event.target as HTMLInputElement).value))));values[index]=v;this.applyCrop(values);
  }
  private applyCrop(values:number[]){
    const p=this.store.hist()?.present;if(!p)return;
    this.cropValues.set(values);
    const pixels=values.map((v,i)=>Math.floor(v*(i%2===0?p.width:p.height)/100));
    this.store.previewCrop(pixels[0],pixels[1],pixels[2],pixels[3]);
  }
  cropAspect(w:number,h:number){
    const p=this.store.hist()?.present;if(!p)return;const target=w/h;
    const cw=Math.min(p.width,Math.max(1,Math.round(p.height*target))),ch=Math.min(p.height,Math.max(1,Math.round(p.width/target)));
    const left=Math.floor((p.width-cw)/2),top=Math.floor((p.height-ch)/2),right=p.width-cw-left,bottom=p.height-ch-top;
    this.cropValues.set([left/p.width,top/p.height,right/p.width,bottom/p.height].map(v=>Math.round(v*100)));this.store.previewCrop(left,top,right,bottom);
  }
  changePhoto(value:number){
    const p=this.parameter(),l=this.store.selected();if(!p||l?.kind!=='raster'||this.comparing())return;
    this.store.previewLayer(l.id,{edits:patchPhoto(l.edits,p.key,value)});
  }
  photoInput(e:Event){this.changePhoto(Number((e.target as HTMLInputElement).value));}
  rotateBy(delta:number){const l=this.store.selected();if(l)this.rotateTo(l.rotation+delta);}
  rotateTo(degrees:number){const l=this.store.selected();if(!l||!this.editableLayer()||this.comparing())return;this.store.previewLayer(l.id,{rotation:normalizeRotation(degrees),flipX:l.flipX,flipY:l.flipY});}
  rotationInput(e:Event){this.rotateTo(Number((e.target as HTMLInputElement).value));}
  reflectLayer(axis:'x'|'y'){const l=this.store.selected();if(!l||!this.editableLayer()||this.comparing())return;this.store.previewLayer(l.id,{rotation:l.rotation,flipX:axis==='x'?!l.flipX:l.flipX,flipY:axis==='y'?!l.flipY:l.flipY});}
  photoGesture(e:{axis:'x'|'y';delta:number}){
    if(this.comparing())return;
    if(this.photoTool()==='rotate'){if(e.axis==='x')this.rotateBy(e.delta);return;}
    if(!this.parameter())return;
    if(e.axis==='x')this.changePhoto(this.photoValue()+e.delta);
    else {this.parameterIndex.update(i=>Math.max(0,Math.min(this.activeParams().length-1,i+e.delta)));requestAnimationFrame(()=>document.querySelector('.parameter-tabs [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}));}
  }
  chooseLook(edits:PhotoEdits){const l=this.store.selected();if(l?.kind==='raster'&&!this.comparing())this.store.previewLayer(l.id,{edits});}
  activeLook(edits:PhotoEdits){return JSON.stringify(this.currentPhoto())===JSON.stringify(edits);}
  resetPhoto(){const p=this.parameter();if(p)this.changePhoto(PHOTO_DEFAULTS[p.key]);}
  compareStart(e:PointerEvent){e.preventDefault();(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);this.comparing.set(true);}
  finishPhoto(apply:boolean){const tool=this.photoTool();this.comparing.set(false);if(apply){this.store.commitPreview();this.store.haptic();}else this.store.cancelPreview();this.photoTool.set(null);if(tool)requestAnimationFrame(()=>document.querySelector<HTMLElement>(tool==='looks'?'.editor-bottom button:first-child':'.editor-bottom button:nth-child(2)')?.focus({preventScroll:true}));}
  openSheet(panel:Panel){
    if(this.store.busy())return;
    const p=this.store.project();if(!p&&panel!=='save-error')return;
    this.store.commitPreview();
    if(panel==='canvas'&&p){this.canvasWidth.set(p.width);this.canvasHeight.set(p.height);this.canvasBackground.set(p.background);}
    if(panel==='export'&&p){this.exportWidth.set(p.width);this.exportHeight.set(p.height);this.exportAspect.set(true);this.quality.set(Math.round(this.store.settings().jpegQuality*100));this.format.set('png');this.matte.set('#FFFFFF');}
    if(panel==='rename'&&p)this.draftName.set(p.name);
    this.sheet.set(panel);
  }
  closeSheet(){
    // Do not remove an in-flight save/share operation's context, but keep native Back recoverable.
    if(this.store.busy()&&this.sheet()==='export')return;
    this.store.commitPreview();this.sheet.set(null);
  }
  async image(){
    if(!this.canAdd())return;
    this.sheet.set(null);
    if(!this.nativeFiles){this.imagePicker.nativeElement.click();return;}
    this.picking.set(true);
    try{const file=await pickImage();if(file)await this.store.addFile(file);}
    catch(e){this.store.show(e instanceof Error?e.message:'No pudimos abrir la foto. Vuelve a elegirla.');}
    finally{this.picking.set(false);}
  }
  async file(e:Event){
    const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';
    if(file&&this.canAdd())await this.store.addFile(file);
  }
  add(kind:'text'|'rectangle'|'ellipse'){
    if(!this.canAdd())return;
    const before=this.store.project()?.layers.length;
    if(kind==='text')this.store.addText();else this.store.addShape(kind);
    if((this.store.project()?.layers.length??0)>(before??0)){
      this.sheet.set(window.matchMedia('(min-width:900px)').matches?null:'inspector');
      this.store.haptic();
    }
  }
  togglePan(){this.panMode.update(v=>!v);if(this.panMode())this.previewOnly.set(false);}
  togglePreview(){this.previewOnly.update(v=>!v);if(this.previewOnly())this.panMode.set(false);}
  toggleSnapping(){this.snapping.update(v=>!v);}
  toggleExportAspect(){this.exportAspect.update(v=>!v);if(this.exportAspect())this.exportPreset(1);}
  private validSize(width:number,height:number,output:boolean){
    try{(output?validateExportSize:validateCanvasSize)(width,height);return true;}catch{return false;}
  }
  private dimensionValue(e:Event,current:number){
    const input=e.target as HTMLInputElement,text=input.value.trim();
    if(!/^\d{1,4}$/.test(text)||Number(text)<1||Number(text)>LIMITS.side){input.value=String(current);this.store.show('Usa un número entre 1 y 8192 px.');return null;}
    return Number(text);
  }
  canvasDimension(which:Dimension,e:Event){
    const state=which==='width'?this.canvasWidth:this.canvasHeight,v=this.dimensionValue(e,state());
    if(v!==null)state.set(v);
  }
  exportDimension(which:Dimension,e:Event){
    const p=this.store.project();if(!p)return;
    const state=which==='width'?this.exportWidth:this.exportHeight,v=this.dimensionValue(e,state());
    if(v===null)return;
    state.set(v);
    if(this.exportAspect()){
      if(which==='width')this.exportHeight.set(Math.max(1,Math.round(v*p.height/p.width)));
      else this.exportWidth.set(Math.max(1,Math.round(v*p.width/p.height)));
    }
  }
  exportPreset(factor:number){
    const p=this.store.project();if(!p)return;
    this.exportWidth.set(Math.max(1,Math.round(p.width*factor)));this.exportHeight.set(Math.max(1,Math.round(p.height*factor)));
  }
  presetAllowed(factor:number){
    const p=this.store.project();return !!p&&this.validSize(Math.max(1,Math.round(p.width*factor)),Math.max(1,Math.round(p.height*factor)),true);
  }
  canvasPreset(width:number,height:number){this.canvasWidth.set(width);this.canvasHeight.set(height);}
  color(which:'canvas'|'matte',e:Event){
    const field=which==='canvas'?this.canvasBackground:this.matte;
    const input=e.target as HTMLInputElement;
    try{const v=validateColor(input.value.trim());field.set(v);input.value=v;}
    catch{input.value=field()??'';this.store.show('Usa un color hexadecimal como #FFFFFF.');}
  }
  changeCanvas(){
    if(!this.canvasValid())return;
    const w=this.canvasWidth(),h=this.canvasHeight(),background=this.canvasBackground();
    this.store.changeCanvas(w,h,background);
    const p=this.store.project();
    if(p?.width===w&&p.height===h&&p.background===background){this.sheet.set(null);this.stage?.resetView();this.store.haptic();}
  }
  rename(){
    const name=this.draftName().trim();
    if(!name){this.store.show('Escribe un nombre para el proyecto.');return;}
    this.store.renameCurrent(name);this.sheet.set(null);
  }
  async saveImage(destination:SaveDestination='save'){
    if(!this.exportValid()||this.store.busy())return;
    await this.store.exportImage(this.format(),this.exportWidth(),this.exportHeight(),this.matte(),this.quality()/100,destination);
  }
  async backup(){if(!this.store.busy())await this.store.exportProject();}
  updateQuality(e:Event){this.quality.set(Number((e.target as HTMLInputElement).value));}
  renameInput(e:Event){this.draftName.set((e.target as HTMLInputElement).value);}
  blur(e:Event){(e.target as HTMLInputElement).blur();}
  dimensions(p:Project){return p.width+' × '+p.height+' px';}
  @HostListener('document:keydown',['$event']) shortcut(e:KeyboardEvent){
    if(this.photoTool()){if(e.key==='Escape'){e.preventDefault();this.finishPhoto(false);}return;}
    if(!this.store.project()||this.sheet()||this.store.busy()||!(e.ctrlKey||e.metaKey))return;
    const target=e.target as HTMLElement|null;
    if(target?.matches('input,textarea,[contenteditable=true]'))return;
    if(e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)this.store.redo();else this.store.undo();}
    else if(e.key.toLowerCase()==='y'){e.preventDefault();this.store.redo();}
  }
}
