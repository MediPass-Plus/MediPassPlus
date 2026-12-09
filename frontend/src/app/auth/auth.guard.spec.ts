import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router, UrlTree, provideRouter } from '@angular/router';

import {
  adminGuard,
  authGuard,
  doctorGuard,
  guestGuard,
  patientGuard,
  staffGuard,
} from './auth.guard';
import { AuthSession } from './auth-session';

const tokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
};

describe('auth guards', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(AuthSession).clear();
  });

  afterEach(() => {
    TestBed.inject(AuthSession).clear();
    sessionStorage.clear();
  });

  function run(guard: CanActivateFn, url = '/patient'): boolean | UrlTree {
    return TestBed.runInInjectionContext(() => guard({} as never, { url } as never)) as
      boolean | UrlTree;
  }

  function url(result: boolean | UrlTree): string {
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : '';
  }

  it('sends a signed-out visitor to login with the attempted URL', () => {
    expect(url(run(patientGuard, '/patient'))).toBe('/login?returnUrl=%2Fpatient');
    expect(url(run(authGuard, '/profile'))).toBe('/login?returnUrl=%2Fprofile');
  });

  it('lets a patient open the patient area and keeps other areas closed', () => {
    TestBed.inject(AuthSession).start({ ...tokens, roles: ['Patient'] });

    expect(run(patientGuard)).toBe(true);
    expect(url(run(doctorGuard))).toBe('/patient');
    expect(url(run(staffGuard))).toBe('/patient');
    expect(url(run(adminGuard))).toBe('/patient');
  });

  it('lets a doctor open the doctor area and sends a patient away from it', () => {
    TestBed.inject(AuthSession).start({ ...tokens, roles: ['Doctor'] });

    expect(run(doctorGuard)).toBe(true);
    expect(url(run(patientGuard))).toBe('/doctor');
  });

  it('lets staff and admin open their own areas only', () => {
    const session = TestBed.inject(AuthSession);

    session.start({ ...tokens, roles: ['Staff'] });
    expect(run(staffGuard)).toBe(true);
    expect(url(run(adminGuard))).toBe('/staff');

    session.start({ ...tokens, roles: ['Admin'] });
    expect(run(adminGuard)).toBe(true);
    expect(url(run(staffGuard))).toBe('/admin');
  });

  it('lets an expired access token through so the first API call can refresh it', () => {
    TestBed.inject(AuthSession).start({ ...tokens, accessTokenExpiresIn: -1, roles: ['Patient'] });

    expect(run(authGuard, '/profile')).toBe(true);
  });

  it('sends a signed-in account away from login and register', () => {
    TestBed.inject(AuthSession).start({ ...tokens, roles: ['Doctor'] });

    expect(url(run(guestGuard))).toBe('/doctor');
  });

  it('lets a signed-out visitor open login and register', () => {
    expect(run(guestGuard)).toBe(true);
  });
});
