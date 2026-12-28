import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { Store } from '../../core/store';
import { pickImage } from '../../core/files';
import { onboardingSeen, completeOnboarding, photoPickerIssue } from './onboarding';
import type { PhotoPickerIssue } from './onboarding';
import { LIMITS } from '../../domain/index';
import { Icon } from '../../shared/icon';
import { Sheet } from '../../shared/sheet';

type SheetMode = 'canvas' | 'actions' | 'rename' | 'delete' | null;
const PAGE_SIZE = 18;
const PRESETS = [
  { name: 'Cuadrado', width: 1080, height: 1080, shape: 'square', detail: 'Publicación' },
  { name: 'Vertical', width: 1080, height: 1920, shape: 'portrait', detail: 'Historia' },
  { name: 'Horizontal', width: 1920, height: 1080, shape: 'landscape', detail: 'Portada' },
] as const;
const dateFormat = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
const numberFormat = new Intl.NumberFormat('es-CO');

@Component({
  selector: 'lm-gallery',
  standalone: true,
  imports: [AtralumeButton, Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page gallery">
      <header class="top">
        <div class="home-heading"><h1>Proyectos</h1><span class="home-brand">PhotoLayra</span></div>
        @if(store.items().length){<button atrButton type="button" class="primary top-create" [disabled]="!store.ready() || store.busy()" (click)="openCanvas()">
          <lm-icon name="plus"/>Nuevo lienzo
        </button>}
      </header>
      <input #photo class="hidden-input" aria-hidden="true" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" tabindex="-1" (change)="pickFile($event,'photo')"/>
      <input #backup class="hidden-input" aria-hidden="true" type="file" accept=".json,application/json" tabindex="-1" (change)="pickFile($event,'backup')"/>
      @if(!store.ready()){
        @if(store.loadError()){
          <section class="empty" role="alert">
            <lm-icon name="folder"/><h2>No pudimos abrir la biblioteca</h2><p>{{store.loadError()}}</p>
            <button atrButton class="primary" (click)="store.initialize()">Reintentar</button>
          </section>
        } @else {
          <div class="loading-state" role="status"><span class="spinner"></span>Abriendo tus proyectos…</div>
        }
      } @else {
        @if(!onboardingComplete()){
          <section class="first-use" aria-labelledby="first-use-title">
            <div class="first-use-intro">
              <span class="first-use-badge"><lm-icon name="lock"/> Edición local</span>
              <h2 id="first-use-title">Tus fotos, bajo tu control</h2>
              <p>Empieza cuando quieras. No necesitas dar acceso a toda tu galería.</p>
            </div>
            <ul class="first-use-list">
              <li><lm-icon name="image"/><div><strong>Fotos</strong><p>Elige una imagen desde el selector de tu dispositivo. Solo usamos el archivo que seleccionas.</p></div></li>
              <li><lm-icon name="export"/><div><strong>Guardar y compartir</strong><p>Exporta una imagen o una copia editable de tu proyecto. Conserva una copia antes de desinstalar la aplicación.</p></div></li>
              <li><lm-icon name="settings"/><div><strong>Internet</strong><p>{{native ? 'Editar no requiere conexión. Las actualizaciones en vivo, cuando estén habilitadas, necesitan Internet para consultar y descargar versiones.' : 'La web se carga desde Internet; la edición y tus proyectos permanecen en este dispositivo.'}}</p></div></li>
            </ul>
            <div class="first-use-actions">
              <button atrButton type="button" class="primary" [disabled]="store.busy() || picking()" (click)="openPhoto(photo)"><lm-icon name="image"/>Abrir una foto</button>
              <button atrButton type="button" appearance="text" class="first-use-skip" (click)="finishOnboarding()">Ahora no</button>
            </div>
          </section>
        }
        <section class="quick-start" aria-label="Crear o importar proyecto">
          <button type="button" class="quick-photo" [disabled]="store.busy() || picking()" (click)="openPhoto(photo)">
            <span class="quick-icon"><lm-icon name="image"/></span>
            <span><strong>Desde una foto</strong><small>Abre y mejora una imagen · PNG, JPG, WebP</small></span><span class="arrow" aria-hidden="true">›</span>
          </button>
          <button type="button" class="quick-backup" [disabled]="store.busy()" (click)="backup.click()">
            <span class="quick-icon"><lm-icon name="folder"/></span>
            <span><strong>Importar respaldo</strong><small>Proyecto editable</small></span><span class="arrow" aria-hidden="true">›</span>
          </button>
        </section>
        @if(photoIssue();as issue){
          <section class="photo-issue" aria-label="No se pudo abrir la imagen">
            <div><strong>{{issue.title}}</strong><p>{{issue.detail}}</p></div>
            <div class="photo-issue-actions">
              <button atrButton appearance="outlined" type="button" [disabled]="store.busy() || picking()" (click)="openPhoto(photo)">Reintentar selección</button>
              <button atrButton appearance="text" type="button" (click)="photoIssue.set(null)">Continuar sin foto</button>
            </div>
          </section>
        }
        @if(store.busy() || picking()){<div class="processing" role="status"><span class="spinner"></span>{{picking()?'Seleccionando imagen…':'Preparando proyecto…'}}</div>}
        @if(store.items().length === 0){
          <section class="welcome compact-welcome">
            <lm-icon name="layers"/><h2>Un lienzo, muchas posibilidades</h2>
            <p>Edita una foto o crea una composición con varias capas, texto y transparencia.</p>
            <button atrButton class="primary" [disabled]="store.busy()" (click)="openCanvas()"><lm-icon name="plus"/>Nuevo lienzo</button>
          </section>
        } @else {
          <section class="library">
            <div class="section-title"><h2>Tu biblioteca</h2><small aria-live="polite">{{number(total())}} {{total()===1?'proyecto':'proyectos'}}</small></div>
            <label class="search">
              <lm-icon name="search" aria-hidden="true"/>
              <input aria-label="Buscar proyectos" placeholder="Buscar por nombre" type="search" autocomplete="off" [value]="query()" (input)="search($event)"/>
              @if(query()){<button class="clear-search" aria-label="Limpiar búsqueda" (click)="resetSearch()"><lm-icon name="close"/></button>}
            </label>
            @if(filtered().length === 0){
              <section class="no-results"><lm-icon name="search"/><h3>No encontramos proyectos</h3><p>Prueba otro nombre.</p><button atrButton appearance="text" (click)="resetSearch()">Limpiar búsqueda</button></section>
            } @else {
              <div class="project-grid">
                @for(item of visible(); track item.id){
                  <article class="project-card">
                    <button type="button" class="open-project" [attr.aria-label]="'Abrir '+item.project.name" [disabled]="store.busy()" (click)="open(item.id)">
                      <div class="thumb">
                        @if(thumbnails().get(item.id); as url){<img [src]="url" alt="" loading="lazy" decoding="async"/>}
                        @else {
                          <div class="blank-preview" [style.background-color]="item.project.background" [style.aspect-ratio]="item.project.width+'/'+item.project.height"><lm-icon name="layers"/></div>
                        }
                      </div>
                      <span class="project-name">{{item.project.name}}</span>
                      <span class="dimension">{{item.project.width}} × {{item.project.height}} px</span>
                      <span class="date">{{date(item.updatedAt)}}</span>
                    </button>
                    <button type="button" class="project-menu icon-btn" [attr.aria-label]="'Opciones de '+item.project.name" [disabled]="store.busy()" (click)="actions(item.id)"><lm-icon name="dots"/></button>
                  </article>
                }
              </div>
              @if(pageCount()>1){
                <nav class="pagination" aria-label="Páginas de proyectos">
                  <button atrButton appearance="outlined" [disabled]="pageIndex()===0" (click)="setPage(pageIndex()-1)"><lm-icon name="back"/>Anterior</button>
                  <small aria-current="page">{{pageIndex()+1}} / {{pageCount()}}</small>
                  <button atrButton appearance="outlined" [disabled]="pageIndex()===pageCount()-1" (click)="setPage(pageIndex()+1)">Siguiente<span class="next-arrow">›</span></button>
                </nav>
              }
            }
          </section>
        }
      }
    </div>
    @if(mode()==='canvas'){
      <lm-sheet title="Nuevo lienzo" (closed)="close()">
        <form class="stack" (submit)="createCanvas($event)">
          <label class="label">Nombre<input class="input" placeholder="Composición nueva" [value]="name()" maxlength="70" (input)="name.set(value($event))" autocomplete="off"/></label>
          <div class="field-caption">Formato</div>
          <div class="presets" role="group" aria-label="Formato del lienzo">
            @for(p of presets; track p.name){
              <button class="preset" type="button" [class.active]="format()===p.name" [attr.aria-pressed]="format()===p.name" (click)="selectPreset(p)">
                <span class="format-icon" [class]="p.shape"></span><strong>{{p.name}}</strong><small>{{p.width}} × {{p.height}}</small>
              </button>
            }
            <button class="preset" type="button" [class.active]="format()==='Personalizado'" [attr.aria-pressed]="format()==='Personalizado'" (click)="format.set('Personalizado')"><span class="format-icon custom"><lm-icon name="fit"/></span><strong>Personalizado</strong><small>En píxeles</small></button>
          </div>
          @if(format()==='Personalizado'){
            <div class="dimensions">
              <label class="label">Ancho (px)<input class="input" type="number" inputmode="numeric" min="1" [max]="limits.side" required [value]="width()" (input)="width.set(+value($event))"/></label>
              <label class="label">Alto (px)<input class="input" type="number" inputmode="numeric" min="1" [max]="limits.side" required [value]="height()" (input)="height.set(+value($event))"/></label>
            </div>
            @if(!validSize()){<small class="error" role="alert">Usa enteros de 1 a 8192 px, máximo 20 megapíxeles.</small>}
          }
          <div class="field-caption">Fondo</div>
          <div class="backgrounds" role="group" aria-label="Color de fondo">
            @for(option of backgrounds;track option.label){
              <button class="bg-option" type="button" [class.active]="background()===option.color" [attr.aria-pressed]="background()===option.color" (click)="background.set(option.color)">
                <span class="swatch" [style.background-color]="option.color" [class.transparent]="!option.color"></span>{{option.label}}
              </button>
            }
          </div>
          <button atrButton class="primary full" type="submit" [disabled]="!validSize() || store.busy()">Crear lienzo</button>
        </form>
      </lm-sheet>
    }
    @if(mode()==='actions' && active(); as item){
      <lm-sheet [title]="item.project.name" (closed)="close()">
        <div class="action-list">
          <button type="button" (click)="open(item.id)"><lm-icon name="image"/>Abrir proyecto</button>
          <button type="button" (click)="name.set(item.project.name); mode.set('rename')"><lm-icon name="text"/>Cambiar nombre</button>
          <button type="button" (click)="duplicate(item.id)"><lm-icon name="copy"/>Duplicar</button>
          <button type="button" class="delete-action" (click)="mode.set('delete')"><lm-icon name="trash"/>Eliminar proyecto</button>
        </div>
      </lm-sheet>
    }
    @if(mode()==='rename' && active(); as item){
      <lm-sheet title="Cambiar nombre" (closed)="close()">
        <form class="stack" (submit)="rename($event,item.id)">
          <label class="label">Nombre del proyecto<input class="input" [value]="name()" (input)="name.set(value($event))" maxlength="70" required/></label>
          <button atrButton class="primary full" type="submit" [disabled]="!name().trim()">Guardar nombre</button>
        </form>
      </lm-sheet>
    }
    @if(mode()==='delete' && active(); as item){
      <lm-sheet title="¿Eliminar proyecto?" (closed)="close()">
        <div class="stack"><p>Se eliminarán las capas y las imágenes de <strong>{{item.project.name}}</strong> de este dispositivo. Podrás deshacerlo durante unos segundos.</p>
          <button class="danger full" type="button" (click)="remove(item.id)">Eliminar proyecto</button>
          <button atrButton appearance="outlined" class="secondary full" type="button" (click)="close()">Conservar proyecto</button>
        </div>
      </lm-sheet>
    }
  `,
  styles: [`
    :host {display:block;min-width:0}
    .gallery {display:grid;gap:16px;align-content:start}
    .top {padding-bottom:0;min-height:52px}.home-heading{display:grid;gap:1px;min-width:0}.home-brand{font-size:13px;font-weight:700;color:var(--primary)}@media(min-width:900px){.home-brand{display:none}}
    .top-create {white-space:nowrap;font-size:13px;padding-inline:10px}
    .top-create lm-icon {width:20px;height:20px}
    .first-use{display:grid;gap:14px;padding:16px;border:1px solid var(--line);border-radius:16px;background:var(--surface);box-shadow:var(--shadow)}
    .first-use-intro{display:grid;gap:5px}.first-use-intro h2{font-size:20px;line-height:1.2;margin:0;color:var(--text)}.first-use-intro p,.first-use-list p,.photo-issue p{font-size:13px;color:var(--muted);line-height:1.45;margin:0}
    .first-use-badge{display:flex;align-items:center;gap:5px;font-weight:700;font-size:12px;color:var(--primary);margin-bottom:3px}.first-use-badge lm-icon{width:17px;height:17px}
    .first-use-list{list-style:none;display:grid;gap:10px;padding:0;margin:0}
    .first-use-list li{display:grid;grid-template-columns:34px minmax(0,1fr);gap:9px;align-items:start}.first-use-list lm-icon{width:34px;height:34px;background:var(--soft);color:var(--primary);border-radius:8px}.first-use-list lm-icon svg{max-width:21px;max-height:21px}.first-use-list strong{font-size:13px;display:block;margin-bottom:2px;color:var(--text)}
    .first-use-actions,.photo-issue-actions{display:flex;flex-wrap:wrap;gap:8px}.first-use-actions button,.photo-issue-actions button{min-height:48px;white-space:normal}.first-use-actions .primary{flex:1;justify-content:center}.first-use-skip{color:var(--muted)}
    .photo-issue{display:grid;gap:10px;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}.photo-issue strong{display:block;font-size:14px;margin-bottom:4px}
    .quick-start {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .quick-start button {position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:10px;text-align:left;padding:12px 10px;border-radius:12px;min-height:108px;background:var(--surface);color:var(--text);border:1px solid var(--line);overflow:hidden}
    .quick-start .quick-photo {background:var(--soft);border-color:color-mix(in srgb,var(--primary) 17%,var(--line))}
    .quick-icon {display:grid;place-items:center;background:var(--surface);color:var(--primary);border:1px solid var(--line);border-radius:9px;width:38px;height:38px}
    .quick-start strong,.quick-start small {display:block;line-height:1.25}
    .quick-start strong {font-size:13px}.quick-start small {font-size:11px;margin-top:3px}
    .arrow {position:absolute;right:12px;top:12px;color:var(--muted);font-size:25px;line-height:1}
    .welcome {min-height:300px;display:grid;justify-items:center;align-content:center;gap:12px;text-align:center;padding:20px 14px}
    .welcome p {max-width:310px;color:var(--muted);font-size:14px}.welcome h2 {font-size:20px}
    .art {width:180px;height:126px;position:relative;isolation:isolate;margin-block:8px}
    .art-guide {position:absolute;inset:12px 20px;border:1px dashed var(--line);border-radius:14px}
    .art-back {position:absolute;background:var(--soft);border:1px solid var(--line);width:91px;height:106px;left:42px;top:11px;transform:rotate(-15deg);border-radius:8px}
    .art-paper {position:absolute;background:var(--surface);border:1px solid var(--line);width:91px;height:106px;left:46px;top:4px;transform:rotate(9deg);border-radius:8px;overflow:hidden;box-shadow:var(--shadow)}
    .art-sun {position:absolute;width:22px;height:22px;background:#c5a9ff;border-radius:50%;right:14px;top:13px}
    .art-mountain {position:absolute;left:0;right:0;top:39px;height:36px;background:var(--primary);clip-path:polygon(0 100%,30% 18%,53% 64%,72% 40%,100% 100%);opacity:.75}
    .art-line {position:absolute;left:14px;right:14px;bottom:18px;border-radius:20px;height:4px;background:var(--line)}
    .art-front {position:absolute;bottom:1px;right:14px;transform:rotate(-5deg);width:68px;height:38px;border-radius:9px;background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow);display:flex;align-items:center;justify-content:space-evenly}
    .art-front span {width:12px;height:12px;border-radius:3px;background:#b8afff}.art-front span:nth-child(2){background:#ecb769}.art-front span:nth-child(3){background:#94b7d1}
    .library {display:grid;gap:10px}.section-title{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
    .section-title small {white-space:nowrap}.section-title h2 {font-size:18px}
    .search lm-icon {color:var(--muted);flex-shrink:0;width:20px}.search input::-webkit-search-cancel-button{display:none}
    .search input:focus-visible {outline:none}.search:focus-within{outline:2px solid var(--primary);outline-offset:2px}
    .clear-search {border:0;background:none;display:grid;place-items:center;color:var(--muted);min-width:44px;min-height:44px}
    .project-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .project-card {position:relative;background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden;min-width:0}
    .open-project {display:block;text-align:left;width:100%;padding:0 0 10px;color:var(--text);background:none;border:0}
    .thumb {display:grid;place-items:center;aspect-ratio:1.25;overflow:hidden;background:var(--stage);border-bottom:1px solid var(--line);position:relative}
    .thumb:before {content:'';position:absolute;inset:0;opacity:.25;background:repeating-conic-gradient(var(--line) 0% 25%,transparent 0% 50%) 0 0/16px 16px}
    .thumb img {position:relative;display:block;max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain}
    .blank-preview {position:relative;max-width:65%;max-height:72%;width:60%;display:grid;place-items:center;border:1px solid var(--line);border-radius:3px;box-shadow:var(--shadow);background:var(--surface);color:var(--muted)}
    .project-name {display:block;margin:10px 40px 2px 10px;font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .dimension,.date {display:block;padding-inline:10px;font-size:11px;color:var(--muted);line-height:1.5}
    .project-menu {position:absolute;right:3px;bottom:40px;min-width:44px;width:44px;height:44px;background:transparent}
    .pagination {display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px}.pagination button{font-size:12px;min-height:48px;padding:6px 10px;white-space:nowrap}.pagination lm-icon{width:18px}.next-arrow{font-size:20px}
    .no-results {padding:25px 12px;display:grid;justify-items:center;gap:6px;text-align:center;color:var(--muted)}.no-results h3{color:var(--text)}
    .processing,.loading-state {display:flex;justify-content:center;align-items:center;gap:9px;padding:16px;font-size:13px;color:var(--muted)}
    .spinner {width:18px;height:18px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--primary);animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
    .field-caption {font-size:13px;font-weight:700;color:var(--muted);margin-top:4px}
    .presets {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .preset {min-width:0;min-height:94px;color:var(--text);border:1px solid var(--line);border-radius:10px;background:var(--raised);display:grid;align-content:center;justify-items:center;gap:3px;padding:9px 4px}.preset strong{font-size:12px}
    .preset small{font-size:10px;white-space:nowrap}
    .preset.active,.bg-option.active {color:var(--primary);background:var(--soft);border-color:var(--primary);box-shadow:inset 0 0 0 1px var(--primary)}
    .format-icon {border:1.5px solid currentColor;display:grid;place-items:center;border-radius:3px;width:25px;height:25px;opacity:.9}
    .format-icon.portrait {width:18px;height:29px}.format-icon.landscape {width:31px;height:18px}.format-icon.custom{border:0}
    .dimensions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.error{color:var(--danger)}
    .backgrounds {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
    .bg-option {border:1px solid var(--line);background:var(--raised);color:var(--text);display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 3px;border-radius:9px;font-size:10px;font-weight:650;min-height:52px}
    .swatch{width:22px;height:22px;border-radius:5px;border:1px solid var(--line)}.swatch.transparent{background:repeating-conic-gradient(#aaa 0% 25%,#fff 0% 50%) 0 0/10px 10px}
    .action-list{display:grid;gap:4px}.action-list button{display:flex;align-items:center;gap:12px;color:var(--text);background:var(--surface);border:0;border-radius:9px;min-height:52px;width:100%;text-align:left;padding:10px}.action-list button:active{background:var(--raised)}.action-list .delete-action{color:var(--danger)}
    @media(min-width:600px){.gallery{gap:20px}.quick-start button{flex-direction:row;align-items:center;min-height:82px;padding:12px 18px}.quick-start strong{font-size:15px}.quick-start small{font-size:13px}.arrow{top:50%;transform:translateY(-50%);right:18px}.project-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.project-name{font-size:15px}.dimension,.date{font-size:12px}.presets{grid-template-columns:repeat(4,minmax(0,1fr))}}
    @media(min-width:1080px){.project-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.gallery{padding-inline:32px}.welcome{min-height:390px}}
    @media(min-width:1400px){.project-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}
    @media(prefers-reduced-motion:reduce){.spinner{animation:none}}
  
.compact-welcome{padding:20px 14px;gap:8px;border:0;background:transparent}.compact-welcome>lm-icon{width:46px;height:46px;border-radius:12px;background:var(--soft);color:var(--primary)}.compact-welcome h2{font-size:20px}.compact-welcome p{font-size:13px;margin:0}.compact-welcome .primary{min-height:48px}.quick-start{gap:8px}.quick-photo,.quick-backup{min-height:64px}
@media(max-width:599px){.quick-start{grid-template-columns:1fr}.quick-start button{flex-direction:row;align-items:center;padding:12px 14px;min-height:62px}.quick-start .quick-photo{min-height:102px;gap:13px;border-color:var(--primary)}.quick-photo .quick-icon{width:52px;height:52px;flex:none}.quick-photo .quick-icon lm-icon{width:30px;height:30px}.quick-photo strong{font-size:18px}.quick-photo small{font-size:12px;max-width:210px;padding-right:12px}.arrow{top:50%;transform:translateY(-50%)}.compact-welcome{min-height:180px}}

`]
})
export class Gallery implements OnDestroy {
  readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly limits = LIMITS;
  readonly presets = PRESETS;
  readonly backgrounds = [{label:'Transparente', color:null},{label:'Blanco',color:'#ffffff'},{label:'Negro',color:'#000000'}] as const;
  readonly native = Capacitor.isNativePlatform();
  readonly onboardingComplete = signal(onboardingSeen());
  readonly picking = signal(false);
  readonly photoIssue = signal<PhotoPickerIssue | null>(null);
  readonly query = signal('');
  readonly page = signal(0);
  readonly mode = signal<SheetMode>(null);
  readonly selected = signal<string | null>(null);
  readonly active = computed(() => this.store.items().find(item => item.id === this.selected()));
  readonly name = signal('');
  readonly width = signal(1080);
  readonly height = signal(1080);
  readonly format = signal<string>('Cuadrado');
  readonly background = signal<string | null>(null);
  readonly validSize = computed(() => Number.isInteger(this.width()) && Number.isInteger(this.height()) &&
    this.width() > 0 && this.height() > 0 && this.width() <= LIMITS.side && this.height() <= LIMITS.side &&
    this.width() * this.height() <= LIMITS.canvasPixels);
  readonly filtered = computed(() => {
    const q = this.normalize(this.query().trim());
    return q ? this.store.items().filter(item => this.normalize(item.project.name).includes(q)) : this.store.items();
  });
  readonly total = computed(() => this.filtered().length);
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  readonly pageIndex = computed(() => Math.min(this.page(), this.pageCount() - 1));
  readonly visible = computed(() => this.filtered().slice(this.pageIndex() * PAGE_SIZE, (this.pageIndex() + 1) * PAGE_SIZE));
  readonly thumbnails = signal(new Map<string,string>());
  private readonly thumbCache = new Map<string,{blob:Blob;url:string}>();

  constructor() {
    effect(() => {
      const visible = this.visible(), ids = new Set(visible.map(item => item.id));
      for (const [id, thumb] of this.thumbCache) {
        if (!ids.has(id) || visible.find(item=>item.id===id)?.thumbnail !== thumb.blob) {
          URL.revokeObjectURL(thumb.url); this.thumbCache.delete(id);
        }
      }
      for (const item of visible) {
        if (item.thumbnail && !this.thumbCache.has(item.id)) this.thumbCache.set(item.id,{blob:item.thumbnail,url:URL.createObjectURL(item.thumbnail)});
      }
      this.thumbnails.set(new Map([...this.thumbCache].map(([id,value])=>[id,value.url])));
    });
  }
  ngOnDestroy(): void { for (const entry of this.thumbCache.values()) URL.revokeObjectURL(entry.url); this.thumbCache.clear(); }
  private normalize(value:string):string { return value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es-CO'); }
  date(timestamp:number):string { return dateFormat.format(timestamp); }
  number(value:number):string { return numberFormat.format(value); }
  value(event:Event):string { return (event.target as HTMLInputElement).value; }
  search(event:Event):void { this.query.set(this.value(event));this.page.set(0); }
  resetSearch():void { this.query.set('');this.page.set(0); }
  setPage(page:number):void { this.page.set(page);document.querySelector('.section-title')?.scrollIntoView({block:'start'}); }
  open(id:string):void { this.close();void this.router.navigate(['/editor',id]); }
  openCanvas():void { this.name.set('');this.selectPreset(PRESETS[0]);this.background.set(null);this.mode.set('canvas'); }
  selectPreset(p:(typeof PRESETS)[number]):void { this.format.set(p.name);this.width.set(p.width);this.height.set(p.height); }
  close():void { this.mode.set(null);this.selected.set(null); }
  actions(id:string):void { this.selected.set(id);this.mode.set('actions'); }
  async createCanvas(event:Event):Promise<void> {
    event.preventDefault();if(!this.validSize())return;
    const id=await this.store.create(this.name(),this.width(),this.height(),this.background());if(id)this.open(id);
  }
  finishOnboarding():void { completeOnboarding();this.onboardingComplete.set(true); }
  async openPhoto(input:HTMLInputElement):Promise<void> {
    if(this.store.busy() || this.picking())return;
    this.finishOnboarding();
    this.photoIssue.set(null);
    if(!this.native){input.click();return;}
    this.picking.set(true);
    try {
      const file=await pickImage();
      if(!file)return; // Returning from the selector without a file is cancellation, not denial.
      const id=await this.store.createFromFile(file);if(id)this.open(id);
    } catch(error) {
      const issue=photoPickerIssue(error);
      this.photoIssue.set(issue);this.store.show(issue.title);
    } finally {this.picking.set(false);}
  }
  async pickFile(event:Event,kind:'photo'|'backup'):Promise<void> {
    const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
    if(kind==='photo'){this.finishOnboarding();this.photoIssue.set(null);}
    const id=kind==='photo'?await this.store.createFromFile(file):await this.store.importProject(file);if(id)this.open(id);
  }
  async rename(event:Event,id:string):Promise<void> { event.preventDefault();if(!this.name().trim())return;await this.store.rename(id,this.name());this.close(); }
  async duplicate(id:string):Promise<void> { this.close();await this.store.duplicate(id); }
  async remove(id:string):Promise<void> { this.close();await this.store.deleteProject(id);this.store.haptic(); }
}
