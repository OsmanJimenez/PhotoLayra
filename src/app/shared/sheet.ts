import { Component, ChangeDetectionStrategy, input,output,inject,ElementRef,ViewChild,AfterViewInit,OnDestroy,HostListener } from '@angular/core';
import {Icon} from './icon';
import {Store} from '../core/store';
@Component({selector:'lm-sheet',standalone:true,imports:[Icon],changeDetection:ChangeDetectionStrategy.OnPush,template:`
<div class="overlay" (click)="closed.emit()">
<section #panel class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="title()" tabindex="-1" (click)="$event.stopPropagation()">
  <div class="handle" (pointerdown)="start($event)" (pointerup)="end($event)" aria-hidden="true"><span></span></div>
  <header><h2>{{title()}}</h2><button class="icon-btn" type="button" (click)="closed.emit()" aria-label="Cerrar"><lm-icon name="close"/></button></header>
  <div class="sheet-body"><ng-content/></div>
  @if(store.notice();as n){<div class="sheet-notice" role="status"><span>{{n.text}}</span>@if(n.undo){<button type="button" (click)="store.doUndo()">Deshacer</button>}<button type="button" class="icon-btn" aria-label="Cerrar aviso" (click)="store.dismiss()"><lm-icon name="close"/></button></div>}
  <footer class="sheet-footer"><ng-content select="[sheet-footer]"/></footer>
</section></div>`,styles:[`
.overlay{position:fixed;inset:0;background:#08161290;z-index:70;display:grid;align-items:end;justify-items:center;animation:fade 160ms ease both}
.sheet{width:min(100%,560px);max-height:min(94dvh,100%);border-radius:24px 24px 0 0;background:var(--surface);box-shadow:var(--shadow);display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom,0px);animation:slide 240ms cubic-bezier(.2,.8,.25,1) both;overflow:hidden;outline:none}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:0 12px 6px}h2{margin:0;font-size:18px;line-height:1.2}.handle{display:grid;place-items:center;height:14px;touch-action:none}.handle span{width:36px;height:4px;border-radius:9px;background:var(--line-strong)}
.sheet-body{padding:12px;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}.sheet-footer{flex:none;padding:8px 12px;border-top:1px solid var(--line);background:var(--surface)}.sheet-footer:empty{display:none}
.sheet-notice{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 12px 6px;padding:4px 8px 4px 12px;border-radius:10px;background:var(--soft);color:var(--text);font-size:13px;overflow-wrap:anywhere}.sheet-notice span{flex:1;min-width:0}.sheet-notice button{min-width:48px;min-height:48px;border:0;background:transparent;color:var(--primary);font-weight:700}.sheet-notice button.icon-btn{flex:none}
@media(min-width:768px){.overlay{align-items:center;padding:20px}.sheet{border-radius:24px;max-height:90dvh}}
@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes slide{from{transform:translateY(25px);opacity:.6}to{transform:translateY(0);opacity:1}}
@media(prefers-reduced-motion:reduce){.overlay,.sheet{animation:none}}
`]})
export class Sheet implements AfterViewInit,OnDestroy{
 readonly store=inject(Store);readonly title=input.required<string>();readonly closed=output<void>();@ViewChild('panel') panel!:ElementRef<HTMLElement>;
 private previous:HTMLElement|null=null;private y=0;
 ngAfterViewInit(){this.previous=document.activeElement as HTMLElement;document.body.classList.add('sheet-open');queueMicrotask(()=>this.panel?.nativeElement.focus());}
 ngOnDestroy(){queueMicrotask(()=>{if(!document.querySelector('lm-sheet section[role="dialog"]'))document.body.classList.remove('sheet-open');this.previous?.focus();});}
 start(e:PointerEvent){this.y=e.clientY;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);}
 end(e:PointerEvent){if(e.clientY-this.y>65)this.closed.emit();}
 @HostListener('document:keydown',['$event']) key(e:KeyboardEvent){const open=document.querySelectorAll('lm-sheet section[role="dialog"]');if(open.item(open.length-1)!==this.panel?.nativeElement)return;if(e.key==='Escape'){e.preventDefault();this.closed.emit();return;}if(e.key==='Tab'){
  const items=[...this.panel.nativeElement.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]),a[href],textarea:not([disabled]),[tabindex="0"]')].filter(el=>el.offsetParent!==null);
  if(!items.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||!this.panel.nativeElement.contains(document.activeElement)||document.activeElement===this.panel.nativeElement)){e.preventDefault();last.focus();}else if(!e.shiftKey&&(document.activeElement===last||!this.panel.nativeElement.contains(document.activeElement))){e.preventDefault();first.focus();}
 }}
}
