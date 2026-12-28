import {Component,ChangeDetectionStrategy,input} from '@angular/core';
@Component({selector:'lm-icon',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">@switch(name()){
@case('tune-photo'){<path d="M3 6h18M3 12h18M3 18h18"/><rect x="7" y="4" width="4" height="4" rx="1" fill="var(--surface)"/><rect x="15" y="10" width="4" height="4" rx="1" fill="var(--surface)"/><rect x="5" y="16" width="4" height="4" rx="1" fill="var(--surface)"/>}
@case('white-balance'){<circle cx="12" cy="12" r="5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2M12 7v10"/>}
@case('selective'){<circle cx="12" cy="12" r="7" stroke-dasharray="2 3"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>}
@case('transform'){<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M2 2h6M2 2v6M22 2h-6m6 0v6M2 22h6m-6 0v-6m20 6h-6m6 0v-6"/>}
@case('layer-add'){<path d="m3 7 9-4 9 4-9 5-9-5zm0 6 9 5 3-1.5M18 14v8m-4-4h8"/>}
@case('rotate-left'){<path d="M20 4v6h-6m6 0a8 8 0 1 0-1 7"/>}
@case('flip-vertical'){<path d="M3 12h18M5 10l7-7 7 7H5Zm0 4 7 7 7-7H5Z"/>}
@case('crop'){<path d="M6 3v15h15M3 6h15v15M6 18 18 6"/>}
@case('detail'){<path d="M3 18 8 6l4 9 3-6 6 9M3 21h18"/>}
@case('curve'){<path d="M4 3v17h17M5 18c6 0 4-13 14-13"/><circle cx="11" cy="12" r="1.5"/>}
@case('vignette'){<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>}
@case('plus'){<path d="M12 5v14M5 12h14"/>}
@case('back'){<path d="m15 6-6 6 6 6"/>}
@case('undo'){<path d="m9 7-5 5 5 5M4 12h10a5 5 0 0 1 5 5"/>}
@case('redo'){<path d="m15 7 5 5-5 5M20 12H10a5 5 0 0 0-5 5"/>}
@case('export'){<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>}
@case('image'){<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>}
@case('layers'){<path d="m3 7 9-4 9 4-9 5-9-5zm0 5 9 5 9-5M3 17l9 5 9-5"/>}
@case('adjust'){<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--surface)"/><circle cx="15" cy="17" r="2.5" fill="var(--surface)"/>}
@case('eye'){<path d="M2 12c4-7 16-7 20 0-4 7-16 7-20 0Z"/><circle cx="12" cy="12" r="3"/>}
@case('hidden'){<path d="M3 3 21 21M2 12c2-3 4-5 8-5m5 1c3 1 5 2 7 4-2 3-4 4-6 5m-5 0c-4 0-7-2-9-5"/>}
@case('lock'){<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>}
@case('unlock'){<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2"/>}
@case('close'){<path d="m6 6 12 12M18 6 6 18"/>}
@case('check'){<path d="m5 12 4 4 10-10"/>}
@case('settings'){<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>}
@case('search'){<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6"/>}
@case('dots'){<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>}
@case('copy'){<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>}
@case('trash'){<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6M10 10v7m4-7v7"/>}
@case('up'){<path d="m7 14 5-5 5 5"/>}
@case('down'){<path d="m7 10 5 5 5-5"/>}
@case('text'){<path d="M4 5h16M12 5v14m-4 0h8M4 5v4m16-4v4"/>}
@case('shape'){<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><circle cx="12" cy="12" r="5"/>}
@case('folder'){<path d="M3 6h7l2 3h9v11H3z"/>}
@case('fit'){<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>}
@case('pan'){<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3m3-12 3 3-3 3M6 9l-3 3 3 3"/>}
@case('minus'){<path d="M5 12h14"/>}
@case('flip'){<path d="M12 3v18m-2-16-7 7 7 7V5Zm4 0 7 7-7 7V5Z"/>}
@case('align-left'){<path d="M4 3v18"/><rect x="7" y="5" width="12" height="5" rx="1"/><rect x="7" y="14" width="8" height="5" rx="1"/>}
@case('align-center-x'){<path d="M12 2v3m0 5v4m0 5v3"/><rect x="5" y="5" width="14" height="5" rx="1"/><rect x="8" y="14" width="8" height="5" rx="1"/>}
@case('align-right'){<path d="M20 3v18"/><rect x="5" y="5" width="12" height="5" rx="1"/><rect x="9" y="14" width="8" height="5" rx="1"/>}
@case('align-top'){<path d="M3 4h18"/><rect x="5" y="7" width="5" height="12" rx="1"/><rect x="14" y="7" width="5" height="8" rx="1"/>}
@case('align-center-y'){<path d="M2 12h3m5 0h4m5 0h3"/><rect x="5" y="5" width="5" height="14" rx="1"/><rect x="14" y="8" width="5" height="8" rx="1"/>}
@case('align-bottom'){<path d="M3 20h18"/><rect x="5" y="5" width="5" height="12" rx="1"/><rect x="14" y="9" width="5" height="8" rx="1"/>}
@case('rotate'){<path d="m4 4 0 6h6M4 10a8 8 0 1 1 1 7"/>}
@default{<rect x="4" y="4" width="16" height="16" rx="3"/>}
}</svg>`,styles:[`:host{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}svg{max-width:100%;max-height:100%}`]})
export class Icon{readonly name=input.required<string>();}
