import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ApiService } from '../core/api.service';
import { SILENT_REQUEST } from '../core/silent-request';
import { RecordHistoryService } from './record-history.service';

describe('RecordHistoryService', () => {
  let service: RecordHistoryService;
  let api: ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(RecordHistoryService);
    api = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the visit history from the appointment-scoped endpoint with both pages', () => {
    service.getForAppointment(7, 2, 3, 25, 10).subscribe();

    const request = httpMock.expectOne(
      (request) => request.url === api.url('/appointments/7/history'),
    );

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('25');
    expect(request.request.params.get('reportPage')).toBe('3');
    expect(request.request.params.get('reportPageSize')).toBe('10');
    expect(request.request.context.get(SILENT_REQUEST)).toBe(true);

    request.flush(emptyHistory());
  });

  it("reads the patient's own record without sending an identifier", () => {
    service.getForPatient(1, 1).subscribe();

    const request = httpMock.expectOne((request) => request.url === api.url('/me/history'));

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('20');
    expect(request.request.params.get('reportPage')).toBe('1');
    expect(request.request.params.get('reportPageSize')).toBe('20');
    expect(request.request.context.get(SILENT_REQUEST)).toBe(true);

    request.flush(emptyHistory());
  });

  it('keeps the paging values inside the server rules instead of trusting them', () => {
    service.getForAppointment(7, 0, -4, 900, 0).subscribe();

    const request = httpMock.expectOne(
      (request) => request.url === api.url('/appointments/7/history'),
    );

    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('50');
    expect(request.request.params.get('reportPage')).toBe('1');
    expect(request.request.params.get('reportPageSize')).toBe('1');

    request.flush(emptyHistory());
  });

  it('surfaces a refused read to the caller instead of swallowing it', () => {
    let failed = false;

    service.getForAppointment(7, 1, 1).subscribe({
      error: () => {
        failed = true;
      },
    });

    httpMock
      .expectOne((request) => request.url === api.url('/appointments/7/history'))
      .flush({ title: 'You cannot access this record.' }, { status: 403, statusText: 'Forbidden' });

    expect(failed).toBe(true);
  });
});

function emptyHistory() {
  return {
    medicalRecordId: 'record-1',
    recordCreatedAtUtc: '2026-01-01T00:00:00Z',
    diagnoses: { items: [], totalCount: 0, page: 1, pageSize: 20 },
    reports: { items: [], totalCount: 0, page: 1, pageSize: 20 },
  };
}
