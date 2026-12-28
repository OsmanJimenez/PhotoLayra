import {AfterViewInit,ChangeDetectionStrategy,Component,ElementRef,ViewChild,effect,inject,input} from '@angular/core';
import {Store} from '../../core/store';
import {photoSource} from '../../core/photo-render';
import type {RasterLayer,PhotoEdits} from '../../domain/index';
@Component({selector:'lm-look-preview',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:'<canvas #surface width="152" height="124" aria-hidden="true"></canvas>',
 styles:[':host{display:block;width:76px;height:62px;overflow:hidden;border-radius:5px;background:var(--raised)}canvas{width:100%;height:100%;display:block}']})
export class LookPreview implements AfterViewInit{
 readonly layer=input.required<RasterLayer|null>();readonly edits=input.required<PhotoEdits>();private store=inject(Store);
 @ViewChild('surface',{static:true}) surface!:ElementRef<HTMLCanvasElement>;private ready=false;
 constructor(){effect(()=>{const l=this.layer(),e=this.edits();this.store.bitmapsRevision();if(this.ready)this.paint(l,e);});}
 ngAfterViewInit(){this.ready=true;this.paint(this.layer(),this.edits());}
 private paint(l:RasterLayer|null,e:PhotoEdits){
  const ctx=this.surface.nativeElement.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,152,124);
  const b=l?this.store.bitmaps.get(l.assetId):null;if(!b)return;
  const scale=Math.max(152/b.width,124/b.height),w=b.width*scale,h=b.height*scale,source=photoSource(b,e,w,h);
  ctx.drawImage(source,(152-w)/2,(124-h)/2,w,h);if(source instanceof HTMLCanvasElement){source.width=1;source.height=1;}
 }
}
