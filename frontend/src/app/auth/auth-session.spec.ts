import { TestBed } from '@angular/core/testing';

import { AuthSession, AuthTokens } from './auth-session';

const tokens: AuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
  roles: ['Patient'],
};

describe('AuthSession', () => {
  let session: AuthSession;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    session.clear();
    sessionStorage.clear();
    localStorage.clear();
  });

  it('starts a signed-in session and keeps the roles case-insensitive', () => {
    session.start(tokens);

    expect(session.signedIn()).toBe(true);
    expect(session.isAuthenticated()).toBe(true);
    expect(session.accessToken()).toBe('access-token');
    expect(session.refreshToken()).toBe('refresh-token');
    expect(session.hasRole('patient')).toBe(true);
    expect(session.hasRole('Doctor')).toBe(false);
  });

  it('persists the pair in sessionStorage, not localStorage', () => {
    session.start(tokens);

    expect(sessionStorage.getItem('medipass.accessToken')).toBe('access-token');
    expect(sessionStorage.getItem('medipass.refreshToken')).toBe('refresh-token');
    expect(sessionStorage.getItem('medipass.roles')).toBe('["Patient"]');
    expect(localStorage.getItem('medipass.accessToken')).toBeNull();
    expect(localStorage.getItem('medipass.refreshToken')).toBeNull();
  });

  it('treats an expired access token as unauthenticated but still signed in for a refresh', () => {
    session.start({ ...tokens, accessTokenExpiresIn: -1 });

    expect(session.isAuthenticated()).toBe(false);
    expect(session.accessToken()).toBeNull();
    expect(session.signedIn()).toBe(true);
    expect(session.refreshToken()).toBe('refresh-token');
  });

  it('clears the signals and the browser storage together', () => {
    session.start(tokens);
    session.clear();

    expect(session.signedIn()).toBe(false);
    expect(session.roles()).toEqual([]);
    expect(session.accessToken()).toBeNull();
    expect(session.refreshToken()).toBeNull();
    expect(sessionStorage.getItem('medipass.accessToken')).toBeNull();
  });
});
