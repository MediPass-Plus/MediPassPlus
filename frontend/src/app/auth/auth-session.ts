import { Injectable, computed, signal } from '@angular/core';

/**
 * The token pair a successful login or refresh returns. The API serializes the server's PascalCase record as
 * camelCase, and the roles are the account's current role names (the same values the access token carries).
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAtUtc: string;
  accessTokenExpiresIn: number;
  roles: readonly string[];
}

const ACCESS_TOKEN_KEY = 'medipass.accessToken';
const REFRESH_TOKEN_KEY = 'medipass.refreshToken';
const EXPIRES_AT_KEY = 'medipass.accessTokenExpiresAt';
const ROLES_KEY = 'medipass.roles';

/**
 * The browser-side session: the access token for the Bearer header, the refresh token for rotation and logout, and
 * the role names the shell uses to choose a landing screen (MP-57).
 *
 * The values live in `sessionStorage`, not `localStorage`, so closing the tab ends the client session and a token
 * copied from disk is not readable by another origin. That trade-off is recorded in ADR-0017, because the API
 * issues no httpOnly cookie yet. No token, code or medical value is ever logged (FR-PRV-08).
 */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly accessTokenValue = signal(read(ACCESS_TOKEN_KEY));
  private readonly refreshTokenValue = signal(read(REFRESH_TOKEN_KEY));
  private readonly expiresAtValue = signal(Number(read(EXPIRES_AT_KEY) ?? 0));
  private readonly rolesValue = signal<readonly string[]>(readRoles());

  /** The role names the account holds, as returned by the login response. */
  readonly roles = this.rolesValue.asReadonly();

  /** True while an access token is stored; the shell uses it to choose its links. */
  readonly signedIn = computed(() => this.accessTokenValue() !== null);

  /**
   * True only while the access token is present and has not reached its server-declared lifetime. This check runs on
   * every call, unlike the signal above, because the passage of time is not a reactive change.
   */
  isAuthenticated(): boolean {
    return this.accessTokenValue() !== null && this.expiresAtValue() > Date.now();
  }

  /** The token for the `Authorization: Bearer` header, or null once it expired. */
  accessToken(): string | null {
    return this.isAuthenticated() ? this.accessTokenValue() : null;
  }

  /** The token used to rotate the session and to revoke it at logout; it is never attached to an API request. */
  refreshToken(): string | null {
    return this.refreshTokenValue();
  }

  /** Whether the signed-in account holds the role, compared case-insensitively like Identity does. */
  hasRole(role: string): boolean {
    return this.rolesValue().some((value) => value.toLowerCase() === role.toLowerCase());
  }

  /** Stores a fresh login or refresh response and starts the access-token clock. */
  start(tokens: AuthTokens): void {
    const expiresAt = Date.now() + tokens.accessTokenExpiresIn * 1000;

    this.accessTokenValue.set(tokens.accessToken);
    this.refreshTokenValue.set(tokens.refreshToken);
    this.expiresAtValue.set(expiresAt);
    this.rolesValue.set([...tokens.roles]);

    write(ACCESS_TOKEN_KEY, tokens.accessToken);
    write(REFRESH_TOKEN_KEY, tokens.refreshToken);
    write(EXPIRES_AT_KEY, String(expiresAt));
    write(ROLES_KEY, JSON.stringify(tokens.roles));
  }

  /** Ends the browser session. The server-side refresh token is revoked separately by `AuthService.logout`. */
  clear(): void {
    this.accessTokenValue.set(null);
    this.refreshTokenValue.set(null);
    this.expiresAtValue.set(0);
    this.rolesValue.set([]);

    remove(ACCESS_TOKEN_KEY);
    remove(REFRESH_TOKEN_KEY);
    remove(EXPIRES_AT_KEY);
    remove(ROLES_KEY);
  }
}

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    // A browser that blocks storage starts a fresh session instead of failing the app.
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // The in-memory signal still works for this tab when storage is unavailable.
  }
}

function remove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}

function readRoles(): readonly string[] {
  try {
    const raw = read(ROLES_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);

    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    return [];
  }
}
