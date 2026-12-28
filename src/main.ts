import {bootstrapApplication} from '@angular/platform-browser';
import {provideAnimationsAsync} from '@angular/platform-browser/animations/async';
import {provideRouter,withHashLocation} from '@angular/router';
import {provideAtralume} from '@osmanjimenez/atralume';
import {AppComponent} from './app/app';
import {routes} from './app/routes';
bootstrapApplication(AppComponent,{providers:[provideAtralume(),provideAnimationsAsync(),provideRouter(routes,withHashLocation())]}).catch(console.error);
