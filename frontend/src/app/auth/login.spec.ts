import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Login } from './login';
import { AuthSession } from './auth-session';

const api = 'http://localhost:5114/api';

const tokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
  roles: ['Patient'],
};

describe('Login', () => {
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    sessionStorage.clear();

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    TestBed.inject(AuthSession).clear();
    sessionStorage.clear();
    http.verify();
  });

  async function create() {
    const fixture = TestBed.createComponent(Login);

    await fixture.whenStable();

    return fixture;
  }

  function fill(fixture: Awaited<ReturnType<typeof create>>, email: string, password: string) {
    const compiled = fixture.nativeElement as HTMLElement;
    const emailInput = compiled.querySelector<HTMLInputElement>('#login-email')!;
    const passwordInput = compiled.querySelector<HTMLInputElement>('#login-password')!;

    emailInput.value = email;
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = password;
    passwordInput.dispatchEvent(new Event('input'));
  }

  function submit(fixture: Awaited<ReturnType<typeof create>>) {
    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
  }

  it('shows the session-expired notice and keeps the returnUrl', async () => {
    const fixture = TestBed.createComponent(Login);

    fixture.componentRef.setInput('expired', '1');
    fixture.componentRef.setInput('returnUrl', '/profile');
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.mp-alert--info')?.textContent,
    ).toContain('session expired');
  });

  it('signs in and opens the role area', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = await create();

    fill(fixture, 'patient@example.com', 'Secret1!');
    submit(fixture);

    const request = http.expectOne(`${api}/Auth/login`);

    expect(request.request.body).toEqual({
      email: 'patient@example.com',
      password: 'Secret1!',
    });

    request.flush(tokens);

    expect(navigate).toHaveBeenCalledWith('/patient');
  });

  it('opens the saved returnUrl instead of the role landing screen', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Login);

    fixture.componentRef.setInput('returnUrl', '/profile');
    await fixture.whenStable();

    fill(fixture, 'patient@example.com', 'Secret1!');
    submit(fixture);

    http.expectOne(`${api}/Auth/login`).flush(tokens);

    expect(navigate).toHaveBeenCalledWith('/profile');
  });

  it('renders an invalid-credentials refusal inline', async () => {
    const fixture = await create();

    fill(fixture, 'patient@example.com', 'wrong-password');
    submit(fixture);

    http
      .expectOne(`${api}/Auth/login`)
      .flush(
        { title: 'Invalid email or password.', detail: 'Check your credentials and try again.' },
        { status: 401, statusText: 'Unauthorized' },
      );

    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.mp-alert--danger')?.textContent,
    ).toContain('incorrect');
  });

  it('does not call the API when the fields are empty', async () => {
    const fixture = await create();

    submit(fixture);
    await fixture.whenStable();

    http.expectNone(`${api}/Auth/login`);

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.mp-alert--danger')?.textContent,
    ).toContain('valid email');
  });
});
