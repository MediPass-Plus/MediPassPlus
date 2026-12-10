import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ApiService } from '../core/api.service';
import { SILENT_REQUEST } from '../core/silent-request';
import { ReportMetadata } from './report.models';
import { ReportService } from './report.service';

const metadata: ReportMetadata = {
  id: 'report-1',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  uploadedAtUtc: '2026-12-06T09:00:00Z',
  uploadedByUserId: 'user-1',
};

describe('ReportService', () => {
  let service: ReportService;
  let api: ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(ReportService);
    api = TestBed.inject(ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('uploads the file as the multipart part named file', () => {
    const file = new File(['%PDF-1.7 synthetic'], 'scan.pdf', { type: 'application/pdf' });
    let responseBody: unknown;

    service.upload('record-1', file).subscribe((response) => {
      responseBody = response;
    });

    const request = httpMock.expectOne(
      (request) => request.url === api.url('/records/record-1/reports'),
    );

    expect(request.request.method).toBe('POST');
    expect(request.request.context.get(SILENT_REQUEST)).toBe(true);

    const body = request.request.body as FormData;

    expect(body instanceof FormData).toBe(true);

    const uploaded = body.get('file');

    expect(uploaded).toBeInstanceOf(File);
    expect((uploaded as File).name).toBe('scan.pdf');
    expect((uploaded as File).size).toBe(file.size);

    request.flush(metadata);

    expect(responseBody).toEqual(metadata);
  });

  it('downloads the report as a blob through the checked endpoint', () => {
    const blob = new Blob(['%PDF-1.7 synthetic'], { type: 'application/pdf' });
    let responseBody: Blob | undefined;

    service.download('report-1').subscribe((response) => {
      responseBody = response;
    });

    const request = httpMock.expectOne((request) => request.url === api.url('/reports/report-1'));

    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.context.get(SILENT_REQUEST)).toBe(true);

    request.flush(blob);

    expect(responseBody).toBe(blob);
  });

  it('surfaces a refused download to the caller instead of swallowing it', () => {
    let failed = false;

    service.download('report-1').subscribe({
      error: () => {
        failed = true;
      },
    });

    httpMock
      .expectOne((request) => request.url === api.url('/reports/report-1'))
      .flush(new Blob([JSON.stringify({ title: 'Not found.' })], { type: 'application/json' }), {
        status: 404,
        statusText: 'Not Found',
      });

    expect(failed).toBe(true);
  });
});
