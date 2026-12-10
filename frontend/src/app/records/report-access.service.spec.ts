import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { ReportAccessService } from './report-access.service';
import { ReportFileViewer } from './report-file-viewer';
import { ReportMetadata } from './report.models';
import { ReportService } from './report.service';

class ReportServiceStub {
  readonly upload = vi.fn();
  readonly download = vi.fn();
}

class ReportFileViewerStub {
  readonly blankTab = { closed: false, location: { replace: vi.fn() } } as unknown as Window;
  readonly createUrl = vi.fn(() => 'blob:mock');
  readonly revokeUrl = vi.fn();
  readonly openBlankTab = vi.fn(() => this.blankTab);
  readonly showInTab = vi.fn();
  readonly closeTab = vi.fn();
  readonly open = vi.fn();
  readonly download = vi.fn();
}

const metadata: ReportMetadata = {
  id: 'report-1',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  uploadedAtUtc: '2026-12-06T09:00:00Z',
  uploadedByUserId: 'user-1',
};

const pngMetadata: ReportMetadata = {
  ...metadata,
  id: 'report-2',
  contentType: 'image/png',
};

describe('ReportAccessService', () => {
  let service: ReportAccessService;
  let reports: ReportServiceStub;
  let viewer: ReportFileViewerStub;

  beforeEach(() => {
    reports = new ReportServiceStub();
    viewer = new ReportFileViewerStub();

    TestBed.configureTestingModule({
      providers: [
        { provide: ReportService, useValue: reports },
        { provide: ReportFileViewer, useValue: viewer },
      ],
    });

    service = TestBed.inject(ReportAccessService);
  });

  afterEach(() => {
    service.ngOnDestroy();
  });

  it('opens a tab during the click and renders the bytes once they arrive', () => {
    reports.download.mockReturnValue(of(new Blob(['%PDF-1.7 synthetic'])));

    service.view(metadata);

    expect(reports.download).toHaveBeenCalledWith('report-1');
    expect(viewer.openBlankTab).toHaveBeenCalledTimes(1);
    expect(viewer.createUrl).toHaveBeenCalled();
    expect(viewer.showInTab).toHaveBeenCalledWith(viewer.blankTab, 'blob:mock', 'application/pdf');
    expect(service.busyReportId()).toBeNull();
    expect(viewer.open).not.toHaveBeenCalled();
  });

  it('downloads with a file name derived from the validated type', () => {
    reports.download.mockReturnValue(of(new Blob(['png bytes'])));

    service.download(pngMetadata);

    expect(viewer.download).toHaveBeenCalledWith('blob:mock', 'report-report-2.png');
  });

  it('closes the blank tab and names the refused row instead of showing bytes', () => {
    reports.download.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403, statusText: 'Forbidden' })),
    );

    service.view(metadata);

    expect(viewer.showInTab).not.toHaveBeenCalled();
    expect(viewer.closeTab).toHaveBeenCalledWith(viewer.blankTab);
    expect(service.errorReportId()).toBe('report-1');
    expect(service.errorMessage()).toContain('not available to you');
    expect(service.busyReportId()).toBeNull();
  });

  it('refuses a second action while the first report is in flight', () => {
    const pending = new Subject<Blob>();
    reports.download.mockReturnValue(pending.asObservable());

    service.view(metadata);
    service.download(pngMetadata);

    expect(reports.download).toHaveBeenCalledTimes(1);
    expect(viewer.openBlankTab).toHaveBeenCalledTimes(1);
  });

  it('releases the previous blob URL before holding a new one', () => {
    reports.download.mockReturnValue(of(new Blob(['%PDF-1.7 synthetic'])));

    service.view(metadata);
    viewer.createUrl.mockReturnValue('blob:mock-2');
    service.download(pngMetadata);

    expect(viewer.revokeUrl).toHaveBeenCalledWith('blob:mock');
    expect(viewer.download).toHaveBeenCalledWith('blob:mock-2', 'report-report-2.png');
  });

  it('closes a pending tab and releases the current URL when it is destroyed', () => {
    const pending = new Subject<Blob>();
    reports.download.mockReturnValue(pending.asObservable());

    service.view(metadata);
    service.ngOnDestroy();

    expect(viewer.closeTab).toHaveBeenCalledWith(viewer.blankTab);
  });

  it('releases a blob URL when it is destroyed', () => {
    reports.download.mockReturnValue(of(new Blob(['%PDF-1.7 synthetic'])));

    service.view(metadata);
    service.ngOnDestroy();

    expect(viewer.revokeUrl).toHaveBeenCalledWith('blob:mock');
  });

  it('explains an expired session on a refused report', () => {
    reports.download.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' })),
    );

    service.download(metadata);

    expect(service.errorMessage()).toBe('Your session expired. Sign in again.');
  });
});
