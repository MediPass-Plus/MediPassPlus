import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { AuthService } from './auth.service';
import { AuthSession, AuthTokens } from './auth-session';

const tokens: AuthTokens = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAtUtc: '2026-12-16T21:00:00Z',
  accessTokenExpiresIn: 900,
  roles: ['Patient'],
};

const api = 'http://localhost:5114/api';

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let session: AuthSession;

  beforeEach(() => {
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    session.clear();
    sessionStorage.clear();
    http.verify();
  });

  it('signs in with the API contract and starts the session', () => {
    service.login('patient@example.com', 'Secret1!').subscribe();

    const request = http.expectOne(`${api}/Auth/login`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'patient@example.com',
      password: 'Secret1!',
    });

    request.flush(tokens);

    expect(session.accessToken()).toBe('access-token');
    expect(session.hasRole('Patient')).toBe(true);
  });

  it('registers a patient without offering any other role', () => {
    service.register('Mona Ali', 'mona@example.com', 'Secret1!').subscribe();

    const request = http.expectOne(`${api}/Auth/register`);

    expect(request.request.body).toEqual({
      fullName: 'Mona Ali',
      email: 'mona@example.com',
      password: 'Secret1!',
      role: 'Patient',
    });

    request.flush({ message: 'Patient registered successfully.' });
  });

  it('rotates the stored refresh token and replaces the pair', () => {
    session.start(tokens);

    service.refresh().subscribe();

    const request = http.expectOne(`${api}/Auth/refresh`);

    expect(request.request.body).toEqual({ refreshToken: 'refresh-token' });

    request.flush({ ...tokens, accessToken: 'new-access', refreshToken: 'new-refresh' });

    expect(session.accessToken()).toBe('new-access');
    expect(session.refreshToken()).toBe('new-refresh');
  });

  it('fails a refresh locally when no refresh token is stored, without calling the API', async () => {
    await expect(firstValueFrom(service.refresh())).rejects.toThrow('No refresh token is stored.');

    http.expectNone(`${api}/Auth/refresh`);
  });

  it('clears the session before revoking the refresh token', () => {
    session.start(tokens);

    service.logout();

    expect(session.signedIn()).toBe(false);

    const request = http.expectOne(`${api}/Auth/logout`);

    expect(request.request.body).toEqual({ refreshToken: 'refresh-token' });

    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('reads and updates only the caller profile fields', () => {
    const profile = {
      fullName: 'Mona Ali',
      phoneNumber: '+201234567890',
      email: 'mona@example.com',
      role: 'Patient',
    };

    service.getProfile().subscribe();
    http.expectOne(`${api}/me/profile`).flush(profile);

    service.updateProfile('Mona Ali', '+201234567890').subscribe();

    const update = http.expectOne(`${api}/me/profile`);

    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({
      fullName: 'Mona Ali',
      phoneNumber: '+201234567890',
    });

    update.flush(profile);
  });

  it('changes the password through the self-service endpoint', () => {
    service.changePassword('Old1!pass', 'New1!pass').subscribe();

    const request = http.expectOne(`${api}/me/change-password`);

    expect(request.request.body).toEqual({
      currentPassword: 'Old1!pass',
      newPassword: 'New1!pass',
    });

    request.flush({ message: 'Password changed successfully.' });
  });
});
