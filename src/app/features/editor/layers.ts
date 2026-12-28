import {ChangeDetectionStrategy,Component,computed,inject,output} from '@angular/core';
import {AtralumeButton} from '@osmanjimenez/atralume/button';
import {Store} from '../../core/store';
import {Icon} from '../../shared/icon';
import type {Layer} from '../../domain/index';
import {LayerThumb} from './layer-thumb';
@Component({
  selector:'lm-layers',standalone:true,imports:[Icon,AtralumeButton,LayerThumb],changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./layers.html',styleUrl:'./layers.css',
})
export class Layers{
  readonly store=inject(Store);
  readonly addRequested=output<void>();
  readonly reversed=computed(()=>[...(this.store.project()?.layers??[])].reverse());
  readonly selectedIndex=computed(()=>this.store.project()?.layers.findIndex(l=>l.id===this.store.selectedId())??-1);
  choose(l:Layer){this.store.selectedId.set(l.id);}
  toggleVisibility(l:Layer){this.store.edit(l.id,{visible:!l.visible});}
  toggleLock(l:Layer){this.store.edit(l.id,{locked:!l.locked});this.store.haptic();}
  remove(){
    const selected=this.store.selected();if(!selected||selected.locked)return;
    this.store.deleteSelected();
    const deletion=this.store.hist();
    if(!deletion||deletion.present.layers.some(l=>l.id===selected.id))return;
    this.store.show('Capa eliminada',async()=>{
      if(this.store.hist()!==deletion){this.store.show('Usa Deshacer para volver a la edición anterior.');return;}
      this.store.undo();this.store.selectedId.set(selected.id);
    });
  }
}
