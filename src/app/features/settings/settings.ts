import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { Store } from '../../core/store';
import { OtaService } from '../../core/ota';
import { Icon } from '../../shared/icon';
import type { Settings as SettingsModel } from '../../core/db';
import metadata from '../../../../app-factory.json';

@Component({
  selector: 'lm-settings',
  standalone: true,
  imports: [AtralumeButton,Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page settings">
      <header class="top"><h1>Ajustes</h1></header>
      @if(!store.ready()){
        <section class="empty" role="status">
          <lm-icon name="settings"/><p>{{store.loadError() || 'Cargando tus preferencias…'}}</p>
          @if(store.loadError()){<button atrButton class="primary" (click)="store.initialize()">Reintentar</button>}
        </section>
      } @else {
        <section class="setting-section">
          <h2>Apariencia</h2>
          <div class="theme-options" role="group" aria-label="Tema de la aplicación">
            @for(t of themes;track t.value){
              <button class="theme" type="button" [class.active]="store.settings().theme===t.value" [attr.aria-pressed]="store.settings().theme===t.value" (click)="setTheme(t.value)">
                <span class="theme-sample" [class]="t.value" aria-hidden="true">
                  <span class="sample-header"><i></i><i></i></span><span class="sample-body"><i></i><span><i></i><i></i></span></span>
                </span>
                <strong>{{t.label}}</strong>
                <span class="theme-check"><lm-icon name="check"/></span>
              </button>
            }
          </div>
          <p class="help">Sistema utiliza el tema de tu teléfono.</p>
        </section>
        <section class="setting-section">
          <h2>Exportación</h2>
          <div class="setting-card">
            <div class="row-between">
              <div><h3>Calidad JPEG predeterminada</h3><p class="help">Puedes cambiarla antes de exportar.</p></div>
              <output class="quality" for="jpeg-quality">{{quality()}}%</output>
            </div>
            <input id="jpeg-quality" type="range" min="50" max="100" step="1" [value]="quality()" (change)="setQuality($event)" aria-label="Calidad JPEG predeterminada"/>
            <div class="range-labels"><span>Menor tamaño</span><span>Mayor calidad</span></div>
            <p class="help">PNG conserva la transparencia. JPEG usa un fondo sólido.</p>
          </div>
        </section>
        <section class="setting-section">
          <h2>Datos y privacidad</h2>
          <div class="setting-card info-card">
            <lm-icon name="lock"/><div><h3>Almacenamiento local</h3><p>Tus composiciones e imágenes se guardan en este dispositivo. PhotoLayra funciona sin cuenta ni conexión y no añade seguimiento ni publicidad.</p><a href="privacidad/index.html" class="help">Política de privacidad</a></div>
          </div>
          <div class="setting-card info-card">
            <lm-icon name="folder"/><div><h3>Respalda tus proyectos</h3><p>Exporta un respaldo editable desde cada proyecto. Puedes importarlo desde la biblioteca en otro dispositivo. Borrar los datos de la aplicación o desinstalarla puede eliminar las composiciones locales.</p></div>
          </div>
        </section>
        @if(ota.enabled()){
          <section class="setting-section" aria-labelledby="updates-title">
            <h2 id="updates-title">Actualizaciones</h2>
            <div class="setting-card ota-card">
              <p>Consulta nuevas versiones web de PhotoLayra. Necesitas Internet solo para verificar y descargar el paquete; tus fotos y proyectos permanecen en el dispositivo.</p>
              <small class="help">Versión web {{ota.webVersion() || version}} · Android {{ota.state()?.version || version}}</small>
              @if(ota.state()?.pending){
                <p>Hay una actualización verificada lista. Conserva un respaldo editable de tus proyectos y reinicia cuando termines de editar.</p>
                <button atrButton class="primary" type="button" data-ota-activate [disabled]="!!ota.busy() || ota.activationLocked()" [loading]="ota.busy()==='activating'" (click)="ota.activate()">Reiniciar y actualizar</button>
              }@else if(ota.update();as u){
                <p>Disponible <strong>{{u.version}}</strong> · {{(u.bytes/1048576).toFixed(1)}} MB</p>
                <button atrButton class="primary" type="button" data-ota-download [disabled]="!!ota.busy()" [loading]="ota.busy()==='downloading'" (click)="ota.download()">Descargar actualización</button>
              }@else{
                <button atrButton class="secondary" type="button" data-ota-check [disabled]="!!ota.busy()" [loading]="ota.busy()==='checking'" (click)="ota.check()">Buscar actualizaciones</button>
              }
              @if(ota.message()){<p class="help" role="status">{{ota.message()}}</p>}
            </div>
          </section>
        }
        <section class="setting-section">
          <h2>Cómo funciona</h2>
          <div class="setting-card mini-guide">
            <div><span>01</span><p><strong>Crea.</strong> Abre una foto o define un lienzo.</p></div>
            <div><span>02</span><p><strong>Compón.</strong> Agrega capas de imágenes, texto y formas, ajusta sus propiedades y orden.</p></div>
            <div><span>03</span><p><strong>Guarda.</strong> Exporta PNG para mantener transparencia o JPEG para compartir una imagen más ligera.</p></div>
          </div>
        </section>
        <footer><img src="icon.svg" alt="" width="32" height="32"/><span>PhotoLayra <small>{{ota.webVersion() || version}}</small></span></footer>
      }
    </div>
  `,
  styles: [`
    :host{display:block;min-width:0}.settings{display:grid;gap:20px;align-content:start}
    .top{min-height:52px;padding-bottom:0}.setting-section{display:grid;gap:9px;min-width:0}
    .setting-section h2{font-size:16px;letter-spacing:0}.theme-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
    .theme{display:grid;justify-items:center;gap:8px;background:var(--surface);color:var(--text);padding:10px 5px 7px;border:1px solid var(--line);border-radius:12px;min-height:108px;min-width:0;position:relative}
    .theme.active{border-color:var(--primary);background:var(--soft);color:var(--primary);box-shadow:inset 0 0 0 1px var(--primary)}
    .theme strong{font-size:12px}.theme-check{position:absolute;right:5px;top:5px;display:none;width:19px;height:19px;border-radius:50%;background:var(--primary);color:var(--on-primary);place-items:center}.theme-check lm-icon{width:13px;height:13px}.theme.active .theme-check{display:grid}
    .theme-sample{width:min(64px,100%);aspect-ratio:1.35;display:grid;gap:3px;grid-template-rows:9px 1fr;padding:5px;border-radius:6px;box-shadow:0 2px 8px #1112;background:#eeeef4;border:1px solid #c4c5d4}
    .sample-header,.sample-body{display:flex;align-items:center;gap:3px}.sample-header i{width:7px;height:5px;border-radius:2px;background:#8b7cd4}.sample-header i+ i{width:19px;background:#c1bdca}.sample-body>i{height:100%;width:43%;border-radius:2px;background:#b1a6ed}.sample-body>span{display:grid;gap:3px;align-content:center;flex:1}.sample-body>span i{height:4px;background:#c1bdca;border-radius:2px}.sample-body>span i+ i{width:70%}
    .theme-sample.dark{background:#232637;border-color:#555970}.theme-sample.dark .sample-body>i{background:#6959b6}.theme-sample.dark .sample-header i+ i,.theme-sample.dark .sample-body>span i{background:#62667e}
    .theme-sample.system{background:linear-gradient(90deg,#eeeef4 50%,#232637 50%);border-color:#8a8b9f}
    .setting-card{padding:15px 12px;background:var(--surface);border:1px solid var(--line);border-radius:12px;display:grid;gap:10px;min-width:0}
    .quality{display:grid;place-items:center;padding:6px 9px;min-width:55px;font-size:15px;font-weight:750;color:var(--primary);background:var(--soft);border-radius:8px}
    input[type=range]{width:100%;min-height:44px;margin:0;appearance:none;-webkit-appearance:none;background:transparent;color:var(--primary);cursor:pointer}
    input[type=range]::-webkit-slider-runnable-track{height:5px;background:var(--line);border-radius:8px}
    input[type=range]::-webkit-slider-thumb{appearance:none;-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:var(--primary);margin-top:-8px;border:3px solid var(--surface);box-shadow:0 0 0 1px var(--primary)}
    input[type=range]::-moz-range-track{height:5px;background:var(--line);border-radius:8px}input[type=range]::-moz-range-thumb{width:20px;height:20px;border-radius:50%;border:2px solid var(--surface);background:var(--primary)}
    .range-labels{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);gap:4px;margin-top:-7px}
    .help{font-size:12px;color:var(--muted);line-height:1.5}
    .info-card{display:grid;grid-template-columns:36px minmax(0,1fr);align-items:start;gap:10px}.info-card>lm-icon{width:36px;height:36px;background:var(--soft);color:var(--primary);border-radius:9px}.info-card p{font-size:13px;color:var(--muted);margin-top:4px;line-height:1.5}
    .mini-guide>div{display:grid;grid-template-columns:30px minmax(0,1fr);align-items:start;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)}
    .mini-guide>div:last-child{border:0}.mini-guide span{font-size:12px;font-weight:800;color:var(--primary)}.mini-guide p{font-size:13px;color:var(--muted)}.mini-guide strong{color:var(--text)}
    footer{display:flex;align-items:center;justify-content:center;gap:7px;color:var(--muted);padding:8px 0;font-size:13px;font-weight:650}footer small{display:block;font-weight:400}
    @media(min-width:720px){.settings{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}.top,footer{grid-column:1/-1}.theme{min-height:124px;padding:14px 9px 10px}.theme-sample{width:80px}.setting-card{padding:18px}.info-card,.mini-guide{min-height:105px}.setting-section h2{font-size:18px}}
  `]
})
export class Settings {
  readonly store=inject(Store);
  readonly ota=inject(OtaService);
  readonly version=metadata.version;
  readonly themes=[{value:'system',label:'Sistema'},{value:'light',label:'Claro'},{value:'dark',label:'Oscuro'}] as const;
  readonly quality=computed(()=>Math.round(this.store.settings().jpegQuality*100));
  setTheme(theme:SettingsModel['theme']):void{void this.store.saveSettings({theme});}
  setQuality(event:Event):void{const value=(event.target as HTMLInputElement).valueAsNumber;if(Number.isFinite(value))void this.store.saveSettings({jpegQuality:Math.min(1,Math.max(.5,value/100))});}
}
