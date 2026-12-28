import {photoSource} from '../../core/photo-render';
import {AfterViewInit,ChangeDetectionStrategy,Component,ElementRef,ViewChild,effect,inject,input} from '@angular/core';
import {Store} from '../../core/store';
import type {Layer} from '../../domain/index';

@Component({
  selector:'lm-layer-thumb',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
  template:'<canvas #surface width="68" height="68" aria-hidden="true"></canvas>',
  styles:[`
    :host{display:block;width:34px;height:34px;flex:none;overflow:hidden;border:1px solid var(--line);border-radius:7px;background:var(--raised)}
    canvas{display:block;width:100%;height:100%}
  `],
})
export class LayerThumb implements AfterViewInit{
  readonly layer=input.required<Layer>();
  private readonly store=inject(Store);
  @ViewChild('surface',{static:true}) surface!:ElementRef<HTMLCanvasElement>;
  private ready=false;
  constructor(){effect(()=>{const layer=this.layer();this.store.bitmapsRevision();if(this.ready)this.paint(layer);});}
  ngAfterViewInit(){this.ready=true;this.paint(this.layer());}
  private paint(layer:Layer){
    const ctx=this.surface.nativeElement.getContext('2d');if(!ctx)return;
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#eeeeee';ctx.fillRect(0,0,68,68);
    ctx.fillStyle='#c6c8d1';for(let row=0;row<8;row++)for(let col=0;col<8;col++)if((row+col)%2===0)ctx.fillRect(row*9,col*9,9,9);
    ctx.save();
    if(layer.kind==='raster'){
      const image=this.store.bitmaps.get(layer.assetId);
      if(image){const scale=Math.min(68/image.width,68/image.height),width=image.width*scale,height=image.height*scale;
        ctx.translate(34,34);ctx.scale(layer.flipX?-1:1,layer.flipY?-1:1);const source=photoSource(image,layer.edits,width,height);ctx.drawImage(source,-width/2,-height/2,width,height);if(source instanceof HTMLCanvasElement){source.width=1;source.height=1;}
      }
    }else if(layer.kind==='shape'){
      const scale=Math.min(52/layer.width,52/layer.height),w=layer.width*scale,h=layer.height*scale;
      ctx.fillStyle=layer.color;ctx.strokeStyle='#727388';ctx.lineWidth=1.5;ctx.beginPath();
      if(layer.shape==='ellipse')ctx.ellipse(34,34,w/2,h/2,0,0,Math.PI*2);else ctx.rect(34-w/2,34-h/2,w,h);
      ctx.fill();ctx.stroke();
    }else{
      const preview=layer.text.trim().slice(0,2)||'T';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 34px system-ui,sans-serif';
      ctx.fillStyle=layer.color;ctx.strokeStyle='#78798b';ctx.lineWidth=2;
      ctx.strokeText(preview,34,35,56);ctx.fillText(preview,34,35,56);
    }
    ctx.restore();
  }
}
