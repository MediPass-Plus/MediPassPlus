import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ToastService } from '../shared/toast.service';
import { errorInterceptor } from './error.interceptor';
import { SILENT_REQUEST } from './silent-request';

describe('errorInterceptor', () => {
  let http: HttpTestingController;
  let toast: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    toast.clear();
    http.verify();
  });

  it('shows the ProblemDetails detail and rethrows the original error', () => {
    const onError = vi.fn();

    TestBed.inject(HttpClient).get('/api/test').subscribe({ error: onError });

    http.expectOne('/api/test').flush(
      { title: 'Bad request', detail: 'The page number is not valid.' },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(onError).toHaveBeenCalledTimes(1);

    const failure = onError.mock.calls[0][0] as HttpErrorResponse;

    expect(failure.status).toBe(400);
    expect(toast.toasts()).toHaveLength(1);
    expect(toast.toasts()[0].message).toBe('The page number is not valid.');
    expect(toast.toasts()[0].kind).toBe('danger');
  });

  it('uses Retry-After on a 429', () => {
    TestBed.inject(HttpClient).get('/api/test').subscribe({ error: () => undefined });

    http.expectOne('/api/test').flush(
      { title: 'Too many requests' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '30' } },
    );

    expect(toast.toasts()[0].message).toBe('Too many attempts. Try again in 30 seconds.');
    expect(toast.toasts()[0].kind).toBe('warning');
  });

  it('explains an unreachable API', () => {
    TestBed.inject(HttpClient).get('/api/test').subscribe({ error: () => undefined });

    http.expectOne('/api/test').error(new ProgressEvent('error'));

    expect(toast.toasts()[0].message).toContain('Cannot reach the API');
  });

  it('does not toast a silent request', () => {
    TestBed.inject(HttpClient)
      .get('/api/status', { context: new HttpContext().set(SILENT_REQUEST, true) })
      .subscribe({ error: () => undefined });

    http.expectOne('/api/status').flush(
      { title: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(toast.toasts()).toHaveLength(0);
  });
});
