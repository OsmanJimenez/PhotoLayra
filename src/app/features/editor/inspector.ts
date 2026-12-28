import {ChangeDetectionStrategy,Component,OnDestroy,inject,signal} from '@angular/core';
import {AtralumeButton} from '@osmanjimenez/atralume/button';
import {Store} from '../../core/store';
import {Icon} from '../../shared/icon';
import {LIMITS,validateColor,validateLayer,alignToCanvas} from '../../domain/index';
import type {Layer,TextLayer,CanvasAlignment,BlendMode} from '../../domain/index';
type Numeric='x'|'y'|'width'|'height'|'rotation'|'fontSize'|'opacityPercent';
@Component({
  selector:'lm-inspector',standalone:true,imports:[Icon,AtralumeButton],changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./inspector.html',styleUrl:'./inspector.css',
})
export class Inspector implements OnDestroy{
  readonly store=inject(Store);readonly keepAspect=signal(true);
  readonly blendModes:{value:BlendMode;label:string}[]=[{value:'source-over',label:'Normal'},{value:'multiply',label:'Multiplicar'},{value:'screen',label:'Trama'},{value:'overlay',label:'Superponer'},{value:'darken',label:'Oscurecer'},{value:'lighten',label:'Aclarar'},{value:'difference',label:'Diferencia'}];
  readonly blendOpen=signal(false);
  blendLabel(value:BlendMode){return this.blendModes.find(m=>m.value===value)?.label??'Normal';}
  blend(layer:Layer,value:BlendMode){if(layer.kind==='raster'&&this.blendModes.some(m=>m.value===value))this.edit(layer,{blend:value});this.blendOpen.set(false);}
  readonly palette=['#FFFFFF','#171923','#FF6B6B','#F2B94B','#5AD2A2','#40B8DE','#7866EE','#B866B5'];
  readonly fields:readonly {key:'x'|'y'|'width'|'height'|'rotation';label:string;unit:string}[]=[
    {key:'x',label:'Centro X',unit:'px'}, {key:'y',label:'Centro Y',unit:'px'}, {key:'width',label:'Ancho',unit:'px'}, {key:'height',label:'Alto',unit:'px'}, {key:'rotation',label:'Rotación',unit:'°'},
  ];
  readonly alignments:readonly {key:CanvasAlignment;label:string;short:string;icon:string}[]=[
    {key:'left',label:'Alinear a la izquierda del lienzo',short:'Izq.',icon:'align-left'},
    {key:'centerX',label:'Centrar horizontalmente en el lienzo',short:'Centro H',icon:'align-center-x'},
    {key:'right',label:'Alinear a la derecha del lienzo',short:'Der.',icon:'align-right'},
    {key:'top',label:'Alinear arriba del lienzo',short:'Arriba',icon:'align-top'},
    {key:'centerY',label:'Centrar verticalmente en el lienzo',short:'Centro V',icon:'align-center-y'},
    {key:'bottom',label:'Alinear abajo del lienzo',short:'Abajo',icon:'align-bottom'},
  ];
  align(layer:Layer,alignment:CanvasAlignment){
    this.finishPreview();const p=this.store.project(),current=this.store.selected();
    if(p&&current?.id===layer.id&&!current.locked&&!this.store.busy()){
      const patch=alignToCanvas(current,p,alignment);
      if(Math.abs(patch.x-current.x)>1e-8||Math.abs(patch.y-current.y)>1e-8){this.store.edit(current.id,patch);this.store.haptic();}
    }
  }
  toggleAspect(){this.keepAspect.update(v=>!v);}
  private previewOwner:{projectId:string;layerId:string}|null=null;
  private textTimer?:ReturnType<typeof setTimeout>;
  value(layer:Layer,field:Numeric):string{
    const v=field==='opacityPercent'?layer.opacity*100:field==='fontSize'?(layer.kind==='text'?layer.fontSize:0):layer[field];
    return String(Math.round(v*100)/100);
  }
  private error(input:HTMLInputElement,layer:Layer,field:Numeric,text='Escribe un valor válido.'){
    input.value=this.value(layer,field);this.store.show(text);
  }
  number(layer:Layer,field:Numeric,e:Event){
    this.finishPreview();
    const input=e.target as HTMLInputElement,current=this.store.selected();
    if(!current||current.id!==layer.id||current.locked||this.store.busy())return;
    const raw=input.value.trim().replace(',','.');
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)){this.error(input,current,field);return;}
    const v=Number(raw);if(!Number.isFinite(v)){this.error(input,current,field);return;}
    if(field==='opacityPercent'){
      if(v<0||v>100){this.error(input,current,field,'La opacidad debe ser de 0 a 100 %.');return;}
      this.store.edit(current.id,{opacity:v/100});
    }else if(field==='fontSize'){
      if(current.kind!=='text'||v<1||v>4096){this.error(input,current,field,'Usa un tamaño entre 1 y 4096 px.');return;}
      this.store.edit(current.id,{fontSize:v});
    }else if(field==='width'||field==='height'){
      const other=field==='width'?'height':'width';
      const companion=current[other]*v/current[field];
      if(v<1||v>LIMITS.maxLayerSize||(this.keepAspect()&&(companion<1||companion>LIMITS.maxLayerSize))){
        this.error(input,current,field,'Las dimensiones deben estar entre 1 y 32768 px.');return;
      }
      this.store.edit(current.id,this.keepAspect()?{[field]:v,[other]:companion}:{[field]:v});
    }else{
      if(field!=='rotation'&&Math.abs(v)>LIMITS.maxCoordinate){this.error(input,current,field,'La posición supera el límite del lienzo.');return;}
      this.store.edit(current.id,{[field]:v});
    }
    const updated=this.store.selected();if(updated?.id===current.id)input.value=this.value(updated,field);
  }
  enter(e:Event){(e.target as HTMLInputElement).blur();}
  name(layer:Layer,e:Event){
    this.finishPreview();
    const input=e.target as HTMLInputElement,value=input.value.trim();
    if(!value){input.value=layer.name;this.store.show('La capa necesita un nombre.');return;}
    this.store.edit(layer.id,{name:value});input.value=this.store.selected()?.name??layer.name;
  }
  color(layer:Layer,e:Event){
    this.finishPreview();const input=e.target as HTMLInputElement;
    if(layer.kind==='raster')return;
    try{const color=validateColor(input.value.trim());this.store.edit(layer.id,{color});input.value=color;}catch{input.value=layer.color;this.store.show('Usa un color hexadecimal como #7866EE.');}
  }
  swatch(layer:Layer,color:string){this.finishPreview();this.store.edit(layer.id,{color});}
  text(layer:TextLayer,e:Event){
    const input=e.target as HTMLTextAreaElement,value=input.value;
    try{validateLayer({...layer,text:value});}catch{input.value=layer.text;this.store.show('El texto contiene caracteres no admitidos.');return;}
    if(this.previewOwner&&this.previewOwner.layerId!==layer.id)this.finishPreview();
    if(!this.store.project())return;
    this.previewOwner={projectId:this.store.project()!.id,layerId:layer.id};
    this.store.previewLayer(layer.id,{text:value});
    if(this.textTimer)clearTimeout(this.textTimer);
    this.textTimer=setTimeout(()=>this.finishPreview(),650);
  }
  slide(layer:Layer,e:Event){
    const value=Number((e.target as HTMLInputElement).value);
    if(!this.store.project())return;
    if(this.previewOwner&&this.previewOwner.layerId!==layer.id)this.finishPreview();
    this.previewOwner={projectId:this.store.project()!.id,layerId:layer.id};this.store.previewLayer(layer.id,{opacity:value/100});
  }
  finishPreview(){
    if(this.textTimer)clearTimeout(this.textTimer);this.textTimer=undefined;
    const owner=this.previewOwner;this.previewOwner=null;
    if(owner&&this.store.project()?.id===owner.projectId)this.store.commitPreview();
  }
  ngOnDestroy(){this.finishPreview();}
  edit(layer:Layer,patch:Partial<Layer>){this.finishPreview();this.store.edit(layer.id,patch);}
  center(layer:Layer){const p=this.store.project();if(p)this.edit(layer,{x:p.width/2,y:p.height/2});}
  resetTransform(layer:Layer){this.edit(layer,{rotation:0,flipX:false,flipY:false,opacity:1});}
}
