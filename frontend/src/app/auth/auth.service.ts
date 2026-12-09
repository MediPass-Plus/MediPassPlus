import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap, throwError } from 'rxjs';

import { ApiService } from '../core/api.service';
import { SILENT_REQUEST } from '../core/silent-request';
import { SKIP_AUTH_REFRESH } from './auth-context';
import { AuthSession, AuthTokens } from './auth-session';

/** The editable part of the caller's own profile (FR-ACC-07). Email and role are read-only. */
export interface Profile {
  fullName: string;
  phoneNumber: string | null;
  email: string;
  role: string;
}

/** The API's confirmation body for register and change-password. */
export interface MessageResponse {
  message: string;
}

/**
 * The account calls the Angular app makes: sign in, register, refresh, sign out, profile and password change
 * (ACC-01, FR-ACC-04, FR-ACC-06, FR-ACC-07, FR-ACC-08).
 *
 * Login and refresh store the returned pair in `AuthSession`. Logout clears the local session immediately and asks
 * the server to revoke the refresh token, so a copied token cannot keep the session alive. The sign-in, register,
 * refresh and logout calls are marked `SKIP_AUTH_REFRESH`: a `401` from one of them is the answer, never a reason
 * to start another refresh (MP-57).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly session = inject(AuthSession);

  /** The form owns these errors: no refresh attempt and no toast; the screen renders the refusal inline. */
  private readonly formRequest = new HttpContext()
    .set(SKIP_AUTH_REFRESH, true)
    .set(SILENT_REQUEST, true);

  /** Account screens render their own errors; a 401 may still refresh the session first. */
  private readonly accountRequest = new HttpContext().set(SILENT_REQUEST, true);

  /** Signs in and starts the browser session. A refusal is a ProblemDetails body on the error status. */
  login(email: string, password: string): Observable<AuthTokens> {
    return this.api
      .post<AuthTokens>('/Auth/login', { email, password }, { context: this.formRequest })
      .pipe(tap((tokens) => this.session.start(tokens)));
  }

  /** Creates a patient account (FR-ACC-03). The role is fixed here; the API refuses anything but Patient. */
  register(fullName: string, email: string, password: string): Observable<MessageResponse> {
    return this.api.post<MessageResponse>(
      '/Auth/register',
      { fullName, email, password, role: 'Patient' },
      { context: this.formRequest },
    );
  }

  /**
   * Exchanges the stored refresh token for a new pair and stores it. A missing token is a local `401`-equivalent
   * failure so the interceptor redirects instead of calling the API with a null body.
   */
  refresh(): Observable<AuthTokens> {
    const refreshToken = this.session.refreshToken();

    if (refreshToken === null) {
      return throwError(() => new Error('No refresh token is stored.'));
    }

    return this.api
      .post<AuthTokens>('/Auth/refresh', { refreshToken }, { context: this.formRequest })
      .pipe(tap((tokens) => this.session.start(tokens)));
  }

  /** Clears the local session and revokes the refresh token when one is present. */
  logout(): void {
    const refreshToken = this.session.refreshToken();

    this.session.clear();

    if (refreshToken === null) {
      return;
    }

    // Fire-and-forget: the local session is already over, and the endpoint answers 204 even for an unknown token.
    this.api
      .post<unknown>('/Auth/logout', { refreshToken }, { context: this.formRequest })
      .subscribe({ error: () => undefined });
  }

  /** The caller's own profile; the account always comes from the access token (FR-ACC-07). */
  getProfile(): Observable<Profile> {
    return this.api.get<Profile>('/me/profile', { context: this.accountRequest });
  }

  /** Saves the only two editable fields; a missing phone number clears it. */
  updateProfile(fullName: string, phoneNumber: string | null): Observable<Profile> {
    return this.api.put<Profile>(
      '/me/profile',
      { fullName, phoneNumber },
      { context: this.accountRequest },
    );
  }

  /**
   * Changes the password after the current one is confirmed (FR-ACC-08). The API then revokes every refresh token
   * of the account, so the caller signs in again with the new password.
   */
  changePassword(currentPassword: string, newPassword: string): Observable<MessageResponse> {
    return this.api.post<MessageResponse>(
      '/me/change-password',
      { currentPassword, newPassword },
      { context: this.accountRequest },
    );
  }
}
