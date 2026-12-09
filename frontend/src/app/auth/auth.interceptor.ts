import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';

import { ApiService } from '../core/api.service';
import { SKIP_AUTH_REFRESH } from './auth-context';
import { AuthRefreshCoordinator } from './auth-refresh.coordinator';
import { AuthService } from './auth.service';
import { AuthSession } from './auth-session';

/**
 * Attaches the access token and refreshes an expired session once on `401` (MP-57, FR-ACC-04).
 *
 * The retry uses the new access token; a failed refresh clears the session and returns the caller to the login
 * screen with its current URL, so an expired session never leaves a half-rendered screen behind. Sign-in, register,
 * refresh and logout are marked `SKIP_AUTH_REFRESH`, because their own `401` is the answer. A refresh that is
 * already running is shared by every waiting request (`AuthRefreshCoordinator`), so a rotated token is never
 * presented twice and does not end the account's other sessions.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const api = inject(ApiService);

  if (!request.url.startsWith(api.baseUrl)) {
    return next(request);
  }

  const session = inject(AuthSession);
  const router = inject(Router);
  const auth = inject(AuthService);
  const coordinator = inject(AuthRefreshCoordinator);

  const skipRefresh = request.context.get(SKIP_AUTH_REFRESH);
  const token = skipRefresh ? null : session.accessToken();
  const authorized = token === null ? request : withToken(request, token);

  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (skipRefresh || !(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      if (session.refreshToken() === null) {
        return refuse(error, session, router);
      }

      return coordinator.refresh(auth).pipe(
        catchError(() => refuse(error, session, router)),
        switchMap((tokens) => next(withToken(request, tokens.accessToken))),
      );
    }),
  );
};

function withToken(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

/** Ends the local session and sends the caller to login, keeping the screen they tried to open as `returnUrl`. */
function refuse(error: unknown, session: AuthSession, router: Router) {
  session.clear();

  if (!router.url.startsWith('/login')) {
    void router.navigate(['/login'], {
      queryParams: { returnUrl: router.url, expired: '1' },
    });
  }

  return throwError(() => error);
}
