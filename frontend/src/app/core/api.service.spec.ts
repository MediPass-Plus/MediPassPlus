import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';

describe('ApiService', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('builds every request from the configured API origin', () => {
    api.get('/clinics?page=1&pageSize=1').subscribe();

    const request = http.expectOne('http://localhost:5114/api/clinics?page=1&pageSize=1');

    expect(request.request.method).toBe('GET');
    request.flush({ items: [], page: 1, pageSize: 1, totalCount: 0 });
  });

  it('accepts a path without a leading slash', () => {
    expect(api.url('clinics')).toBe('http://localhost:5114/api/clinics');
  });

  it('parses a ProblemDetails refusal and its Retry-After header', () => {
    let failure: HttpErrorResponse | null = null;

    api.get('/protected').subscribe({
      error: (error: HttpErrorResponse) => {
        failure = error;
      },
    });

    http.expectOne('http://localhost:5114/api/protected').flush(
      {
        title: 'Too many attempts',
        detail: 'Wait before trying again.',
        status: 429,
      },
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '30' },
      },
    );

    expect(failure).not.toBeNull();
    expect(api.toProblemDetails(failure)).toEqual({
      title: 'Too many attempts',
      detail: 'Wait before trying again.',
      status: 429,
    });
    expect(api.retryAfterSeconds(failure)).toBe(30);
  });
});
