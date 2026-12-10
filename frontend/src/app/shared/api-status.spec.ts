import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { SILENT_REQUEST } from '../core/silent-request';
import { ApiStatus } from './api-status';

describe('ApiStatus', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApiStatus],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('calls the real clinics endpoint through the configured API origin', async () => {
    const fixture = TestBed.createComponent(ApiStatus);

    await fixture.whenStable();

    const request = http.expectOne('http://localhost:5114/api/clinics?page=1&pageSize=1');

    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(SILENT_REQUEST)).toBe(true);

    request.flush({ items: [], page: 1, pageSize: 1, totalCount: 0 });
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('API connected');
  });

  it('shows an offline state and retries', async () => {
    const fixture = TestBed.createComponent(ApiStatus);

    await fixture.whenStable();

    http
      .expectOne('http://localhost:5114/api/clinics?page=1&pageSize=1')
      .flush('down', { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('API unreachable');

    compiled.querySelector<HTMLButtonElement>('.api-status__retry')?.click();
    await fixture.whenStable();

    http
      .expectOne('http://localhost:5114/api/clinics?page=1&pageSize=1')
      .flush({ items: [], page: 1, pageSize: 1, totalCount: 0 });
    await fixture.whenStable();

    expect(compiled.textContent).toContain('API connected');
  });
});
