import { Injectable } from '@angular/core';
import { Observable, finalize, shareReplay } from 'rxjs';

import { AuthService } from './auth.service';
import { AuthTokens } from './auth-session';

/**
 * Shares one refresh call between every request that hit a `401` at the same moment (MP-57).
 *
 * Without this, a page that loads two screens at once would send two refreshes; the API treats the second use of
 * an already-rotated token as a leak and ends every session of the account. The in-flight call is cleared on
 * completion or error so the next expired session starts a new one.
 */
@Injectable({ providedIn: 'root' })
export class AuthRefreshCoordinator {
  private inFlight: Observable<AuthTokens> | null = null;

  refresh(auth: AuthService): Observable<AuthTokens> {
    if (this.inFlight === null) {
      this.inFlight = auth.refresh().pipe(
        finalize(() => {
          this.inFlight = null;
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
    }

    return this.inFlight;
  }
}
