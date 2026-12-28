import {Routes} from '@angular/router';
import {inject} from '@angular/core';
import {Store} from './core/store';
export const routes:Routes=[
{path:'',loadComponent:()=>import('./features/gallery/gallery').then(m=>m.Gallery)},
{path:'editor/:id',loadComponent:()=>import('./features/editor/editor').then(m=>m.Editor),canDeactivate:[async()=>{const store=inject(Store);if(store.busy()||store.loading()){store.show('Espera a que termine la operación.');return false;}store.commitPreview();if(await store.close())return true;store.show('Hay cambios sin guardar. Reintenta antes de salir.');return false;}]},
{path:'settings',loadComponent:()=>import('./features/settings/settings').then(m=>m.Settings)},
{path:'**',redirectTo:''}
];
