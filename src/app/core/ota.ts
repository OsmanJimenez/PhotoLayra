import {Injectable,effect,inject,signal} from '@angular/core';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {Store} from './store';
import {db,assetKey} from './db';
import {validateProject} from '../domain/index';
import {mayUnlockAfterActivationFailure,otaWebVersion} from './ota-lifecycle';

interface OtaStatus {enabled:boolean;version?:string;revision:number;pending:boolean;quarantined?:boolean;scheduledRevision?:number;activationRequested?:boolean;reason?:string}
interface Available {available:true;version:string;revision:number;bytes:number;token:string}
type CheckResult=Available|{available:false;reason?:string};
interface PhotoLayraOtaPlugin {
 status():Promise<OtaStatus>;
 check():Promise<CheckResult>;
 downloadAndSchedule(options:{revision:number;token:string}):Promise<{scheduled:boolean;revision:number}>;
 activate():Promise<{activated:boolean;revision:number}>;
}
interface NativeUpdater {notifyAppReady():Promise<unknown>;reload():Promise<void>;current():Promise<{bundle?:{version?:string}}>}
const ota=registerPlugin<PhotoLayraOtaPlugin>('PhotoLayraOta');
const updater=registerPlugin<NativeUpdater>('CapacitorUpdater');

@Injectable({providedIn:'root'})
export class OtaService{
 private readonly store=inject(Store);
 readonly enabled=signal(false);
 readonly webVersion=signal<string|null>(null);
 readonly activationLocked=signal(false);
 readonly state=signal<OtaStatus|null>(null);
 readonly update=signal<Available|null>(null);
 readonly busy=signal<'checking'|'downloading'|'activating'|null>(null);
 readonly message=signal('');
 private started=false;private readySent=false;private healthRunning=false;
 private readonly onVisible=()=>{if(!document.hidden){void this.refreshStatus();this.tryHealth();}};
 constructor(){
  // React only to local health state; never check a network automatically.
  effect(()=>{if(this.enabled()&&this.store.ready()&&!this.store.loading()&&!this.store.loadError())this.tryHealth();});
 }
 start(){
  if(this.started)return;this.started=true;
  if(!Capacitor.isNativePlatform()||!Capacitor.isPluginAvailable('PhotoLayraOta')||!Capacitor.isPluginAvailable('CapacitorUpdater'))return;
  document.addEventListener('visibilitychange',this.onVisible);
  void this.refreshStatus();
 }
 private async refreshStatus(){
  for(let attempt=0;attempt<4;attempt++){
   try{const state=await ota.status();if(state.reason==='OTA_STATE_UNAVAILABLE'&&attempt<3){await new Promise(r=>setTimeout(r,250));continue;}
    this.enabled.set(state.enabled===true);this.state.set(state);if(state.pending)this.update.set(null);
    if(state.enabled){try{const current=await updater.current();this.webVersion.set(otaWebVersion(current.bundle?.version));}catch{this.webVersion.set(null);}}
    return;}
   catch{if(attempt<3){await new Promise(r=>setTimeout(r,250));continue;}this.enabled.set(false);this.state.set(null);}
  }
 }
 private healthyView(){
  if(document.hidden||!this.store.ready()||this.store.loading()||this.store.busy()||this.store.loadError()||this.store.saveState()==='error')return false;
  return !!document.querySelector('lm-gallery h1,lm-settings h1,lm-editor .project-title');
 }
 /** Acknowledges native readiness only after the actual editor/gallery DB and DOM
  * have loaded, the transaction queue is clean, and a read-only sanity transaction
  * completes. Never acknowledges a broken bundle or a synthetic HTML shell. */
 private tryHealth(){
  if(!this.enabled()||this.readySent||this.healthRunning||document.hidden||!this.store.ready()||this.store.loadError())return;
  this.healthRunning=true;
  void this.health().finally(()=>{this.healthRunning=false;});
 }
 private async health(){
  try{
   const deadline=performance.now()+25000;
   while(!this.healthyView()&&performance.now()<deadline)await new Promise(r=>setTimeout(r,100));
   if(!this.healthyView()||!await this.store.flush())return;
   const healthy=await db.transaction('r',db.settings,db.projects,db.assets,async()=>{
    const settings=await db.settings.get('settings');
    if(!settings||settings.id!=='settings'||!['system','light','dark'].includes(settings.theme)||!Number.isFinite(settings.jpegQuality))return false;
    // Read tables without scanning image contents; a representative existing
    // project's metadata and asset references must actually remain readable.
    const first=await db.projects.orderBy('updatedAt').reverse().first();
    await db.assets.count();
    if(first){
     const project=validateProject(first.project);
     if(project.id!==first.id)return false;
     for(const asset of project.assets){const row=await db.assets.get(assetKey(first.id,asset.id));
      if(!row||row.blob.size!==asset.bytes)return false;}
    }
    return true;
   });
   if(!healthy||!this.healthyView())return;
   await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   if(!this.healthyView())return;
   await updater.notifyAppReady();
   this.readySent=true;
   await this.refreshStatus();
  }catch{/* Native watchdog rolls back: do not acknowledge an unhealthy bundle. */}
 }
 async check(){
  if(!this.enabled()||this.busy()||this.state()?.pending)return;
  this.busy.set('checking');this.update.set(null);this.message.set('');
  try{
   const result=await ota.check();
   if(result.available){this.update.set(result);this.message.set('Hay una actualización disponible. Puedes descargarla cuando quieras.');}
   else this.message.set(result.reason==='OTA_CHECK_FAILED'?'No pudimos verificar la actualización. Puedes intentar de nuevo.':result.reason==='OTA_PENDING_RESTART'?'Ya hay una actualización lista para reiniciar.':'No hay una actualización firmada compatible más reciente.');
  }catch{this.message.set('No pudimos verificar una actualización segura. Tu edición sigue disponible sin conexión.');}
  finally{this.busy.set(null);}
 }
 async download(){
  const update=this.update();if(!this.enabled()||!update||this.busy())return;
  this.busy.set('downloading');this.message.set('');
  try{
   const result=await ota.downloadAndSchedule({revision:update.revision,token:update.token});
   if(!result.scheduled)throw Error('not staged');
   this.update.set(null);this.message.set('Actualización verificada. Reinicia cuando hayas guardado tus cambios.');await this.refreshStatus();
  }catch{this.update.set(null);this.message.set('No se pudo descargar o validar la actualización. Puedes volver a buscarla.');await this.refreshStatus();}
  finally{this.busy.set(null);}
 }
 async activate(){
  if(this.activationLocked()){this.message.set('Hay un reinicio pendiente. Cierra y vuelve a abrir PhotoLayra sin editar.');return;}
  if(!this.enabled()||!this.state()?.pending||this.busy()||this.store.busy()||this.store.loading()||this.store.project()){
   this.message.set('Vuelve a Proyectos y termina cualquier edición antes de reiniciar.');return;
  }
  this.busy.set('activating');this.store.busy.set(true);
  let attempted=false,unlock=true;
  try{
   if(!await this.store.flush()||this.store.saveState()!=='saved')throw Error('unsaved');
   this.message.set('Reiniciando PhotoLayra…');
   attempted=true;
   const result=await ota.activate();if(!result.activated)throw Error('activation not scheduled');
   await updater.reload();
  }catch{
   await this.refreshStatus();
   // Once native scheduling may have occurred, never let new project edits
   // resume unless native state proves that no activation remains pending.
   unlock=mayUnlockAfterActivationFailure(attempted,this.state());
   if(!unlock){this.activationLocked.set(true);this.message.set('Hay un reinicio pendiente. Cierra y vuelve a abrir PhotoLayra sin editar. Tus cambios anteriores quedaron guardados.');}
   else this.message.set('No se pudo reiniciar de forma segura. Tus proyectos siguen disponibles.');
  }
  finally{if(unlock)this.store.busy.set(false);this.busy.set(null);}
 }
}
