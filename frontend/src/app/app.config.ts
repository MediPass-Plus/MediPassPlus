import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './auth/auth.interceptor';
import { errorInterceptor } from './core/error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Order matters: the error interceptor stays outermost so a refreshable 401 is never toasted before the auth
    // interceptor gets its one refresh attempt (MP-56, MP-57).
    provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
    provideRouter(routes, withComponentInputBinding()),
  ],
};
