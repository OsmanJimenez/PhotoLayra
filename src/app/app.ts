import {Component,ChangeDetectionStrategy,inject,OnInit,OnDestroy} from '@angular/core';
import {Router,RouterLink,RouterOutlet,RouterLinkActive,NavigationEnd} from '@angular/router';
import {Capacitor,type PluginListenerHandle} from '@capacitor/core';
import {App as NativeApp} from '@capacitor/app';
import {Store} from './core/store';import {OtaService} from './core/ota';import {Icon} from './shared/icon';import {Sheet} from './shared/sheet';
import {signal} from '@angular/core';
@Component({selector:'lm-root',standalone:true,imports:[RouterOutlet,RouterLink,RouterLinkActive,Icon,Sheet],changeDetection:ChangeDetectionStrategy.OnPush,template:`
<div class="app-shell" [class.workbench]="editing()">
 @if(!editing()){<aside class="rail"><a routerLink="/" class="brand"><img src="icon.svg" width="36" height="36" alt=""/><strong>PhotoLayra</strong></a><a routerLink="/" routerLinkActive="selected" [routerLinkActiveOptions]="{exact:true}"><lm-icon name="folder"/>Proyectos</a><a routerLink="/settings" routerLinkActive="selected"><lm-icon name="settings"/>Ajustes</a></aside>}
 <main class="main"><router-outlet/></main>
 @if(!editing()){<nav class="mobile-nav" aria-label="Navegación"><a routerLink="/" routerLinkActive="selected" [routerLinkActiveOptions]="{exact:true}"><lm-icon name="folder"/>Proyectos</a><a routerLink="/settings" routerLinkActive="selected"><lm-icon name="settings"/>Ajustes</a></nav>}
</div>
@if(store.notice();as n){<div class="snackbar" role="status"><span>{{n.text}}</span>@if(n.undo){<button (click)="store.doUndo()">Deshacer</button>}<button class="icon-btn" aria-label="Cerrar aviso" (click)="store.dismiss()"><lm-icon name="close"/></button></div>}
@if(saveBlocked()){<lm-sheet title="El proyecto aún no se guardó" (closed)="saveBlocked.set(false)"><p>Intenta guardar otra vez antes de salir. Tu edición seguirá abierta.</p><button class="primary full" (click)="store.retry();saveBlocked.set(false)">Reintentar guardado</button><button class="secondary full" (click)="saveBlocked.set(false)">Seguir editando</button></lm-sheet>}
`})
export class AppComponent implements OnInit,OnDestroy{
 readonly store=inject(Store);private readonly ota=inject(OtaService);private router=inject(Router);readonly editing=signal(false);readonly saveBlocked=signal(false);private handles:PluginListenerHandle[]=[];
 private onUnload=(event:BeforeUnloadEvent)=>{if(this.editing()&&this.store.saveState()!=='saved'){event.preventDefault();event.returnValue='';}};private media=window.matchMedia('(prefers-color-scheme: dark)');private onTheme=()=>this.store.applyTheme();
 private routeSub=this.router.events.subscribe(event=>{if(event instanceof NavigationEnd)this.editing.set(event.urlAfterRedirects.startsWith('/editor/'));});
 async ngOnInit(){this.ota.start();window.addEventListener('beforeunload',this.onUnload);this.media.addEventListener('change',this.onTheme);if(Capacitor.isNativePlatform()){this.handles.push(await NativeApp.addListener('backButton',()=>void this.back()));this.handles.push(await NativeApp.addListener('appStateChange',e=>{if(!e.isActive&&this.store.saveState()==='error')this.store.retry();}));}}
 ngOnDestroy(){window.removeEventListener('beforeunload',this.onUnload);this.routeSub.unsubscribe();this.media.removeEventListener('change',this.onTheme);this.handles.forEach(h=>void h.remove());}
 async back(){
 const active=document.activeElement;if((active instanceof HTMLInputElement||active instanceof HTMLTextAreaElement)&&window.visualViewport&&window.innerHeight-window.visualViewport.height>100){active.blur();return;}
 const sheets=document.querySelectorAll('lm-sheet section[role="dialog"]');const close=sheets.item(sheets.length-1)?.querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]');if(close){close.click();return;}
 const photoCancel=document.querySelector<HTMLButtonElement>('[data-photo-cancel]');if(photoCancel){photoCancel.click();return;}
 if(this.editing()){if(this.store.busy()||this.store.loading()){this.store.show('Espera a que termine la operación.');return;}this.store.commitPreview();if(!await this.store.close()){this.saveBlocked.set(true);return;}await this.router.navigateByUrl('/');return;}
 if(this.router.url!=='/'){await this.router.navigateByUrl('/');return;}
 if(Capacitor.isNativePlatform())await NativeApp.minimizeApp();
 }
}
