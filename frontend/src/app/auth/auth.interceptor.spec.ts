import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { authInterceptor } from './auth.interceptor';
import { AuthSession } from './auth-session';

const tokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
  roles: ['Patient'],
};

const api = 'http://localhost:5114/api';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let session: AuthSession;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', children: [] },
          { path: 'profile', children: [] },
        ]),
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    session = TestBed.inject(AuthSession);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    session.clear();
    sessionStorage.clear();
    httpMock.verify();
  });

  it('attaches the access token to an API request', () => {
    session.start(tokens);

    http.get(`${api}/me/history`).subscribe();

    const request = httpMock.expectOne(`${api}/me/history`);

    expect(request.request.headers.get('Authorization')).toBe('Bearer access-token');

    request.flush({});
  });

  it('does not touch a non-API request', () => {
    session.start(tokens);

    http.get('/assets/synthetic.json').subscribe();

    const request = httpMock.expectOne('/assets/synthetic.json');

    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush({});
  });

  it('refreshes once on 401 and retries with the new access token', () => {
    session.start(tokens);

    http.get(`${api}/me/history`).subscribe({ error: () => undefined });

    httpMock
      .expectOne(`${api}/me/history`)
      .flush({ title: 'Unauthorized.' }, { status: 401, statusText: 'Unauthorized' });

    const refresh = httpMock.expectOne(`${api}/Auth/refresh`);

    expect(refresh.request.body).toEqual({ refreshToken: 'refresh-token' });

    refresh.flush({ ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' });

    const retried = httpMock.expectOne(`${api}/me/history`);

    expect(retried.request.headers.get('Authorization')).toBe('Bearer new-access');

    retried.flush({ ok: true });

    expect(session.accessToken()).toBe('new-access');
    expect(session.refreshToken()).toBe('new-refresh');
  });

  it('shares one refresh between two requests that expire together', () => {
    session.start(tokens);

    http.get(`${api}/me/a`).subscribe({ error: () => undefined });
    http.get(`${api}/me/b`).subscribe({ error: () => undefined });

    httpMock.expectOne(`${api}/me/a`).flush({}, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(`${api}/me/b`).flush({}, { status: 401, statusText: 'Unauthorized' });

    // Both 401s wait on the same rotation; a second use of the old token would end every session.
    const refresh = httpMock.expectOne(`${api}/Auth/refresh`);

    refresh.flush({ ...tokens, accessToken: 'shared-access' });

    const a = httpMock.expectOne(`${api}/me/a`);
    const b = httpMock.expectOne(`${api}/me/b`);

    expect(a.request.headers.get('Authorization')).toBe('Bearer shared-access');
    expect(b.request.headers.get('Authorization')).toBe('Bearer shared-access');

    a.flush({});
    b.flush({});
  });

  it('clears the session and returns to login when the refresh is refused', () => {
    vi.spyOn(router, 'url', 'get').mockReturnValue('/profile');
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    let failed = false;

    session.start(tokens);

    http.get(`${api}/me/profile`).subscribe({ error: () => (failed = true) });

    httpMock.expectOne(`${api}/me/profile`).flush({}, { status: 401, statusText: 'Unauthorized' });

    httpMock
      .expectOne(`${api}/Auth/refresh`)
      .flush(
        { title: 'Invalid or expired refresh token.' },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(failed).toBe(true);
    expect(session.signedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/profile', expired: '1' },
    });
  });
});
