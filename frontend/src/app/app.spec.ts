import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { App } from './app';
import { AuthSession } from './auth/auth-session';
import { AuthService } from './auth/auth.service';
import { ApiService } from './core/api.service';

const tokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
};

describe('App', () => {
  const auth = { logout: vi.fn() };

  beforeEach(async () => {
    sessionStorage.clear();
    auth.logout.mockClear();

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get: () => of({}) } },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(AuthSession).clear();
    sessionStorage.clear();
  });

  it('creates the app', () => {
    const fixture = TestBed.createComponent(App);

    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders the shell and the signed-out actions', async () => {
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const nav = compiled.querySelector('.app-nav');

    expect(compiled.querySelector('.app-brand')?.textContent).toContain('MediPass+');
    expect(nav?.textContent).toContain('Home');
    expect(nav?.textContent).toContain('Design system');
    expect(nav?.textContent).toContain('Sign in');
    expect(nav?.textContent).toContain('Create account');
    expect(nav?.textContent).not.toContain('Patient');
    expect(nav?.textContent).not.toContain('Doctor');
    expect(nav?.textContent).not.toContain('Profile');
    expect(compiled.querySelector('app-toast-host')).not.toBeNull();
    expect(compiled.querySelector('.app-footer')?.textContent).toContain(
      'Privacy-first medical history',
    );
    expect(compiled.querySelector('.skip-link')?.getAttribute('href')).toBe('#main-content');
  });

  it('only offers the area of the signed-in role, plus profile and sign out', async () => {
    TestBed.inject(AuthSession).start({ ...tokens, roles: ['Patient'] });

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    const nav = (fixture.nativeElement as HTMLElement).querySelector('.app-nav');

    expect(nav?.textContent).toContain('Patient');
    expect(nav?.textContent).toContain('Profile');
    expect(nav?.textContent).toContain('Sign out');
    expect(nav?.textContent).not.toContain('Doctor');
    expect(nav?.textContent).not.toContain('Staff');
    expect(nav?.textContent).not.toContain('Admin');
    expect(nav?.textContent).not.toContain('Create account');
  });

  it('signs out through the auth service and returns to login', () => {
    TestBed.inject(AuthSession).start({ ...tokens, roles: ['Doctor'] });

    const fixture = TestBed.createComponent(App);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    fixture.componentInstance.signOut();

    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
