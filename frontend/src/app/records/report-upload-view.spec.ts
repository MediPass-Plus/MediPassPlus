import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ReportFileViewer } from './report-file-viewer';
import { REPORT_ACCEPT, ReportMetadata } from './report.models';
import { ReportService } from './report.service';
import { ReportUploadView } from './report-upload-view';

class ReportServiceStub {
  readonly upload = vi.fn();
  readonly download = vi.fn();
}

class ReportFileViewerStub {
  readonly createUrl = vi.fn(() => 'blob:mock');
  readonly revokeUrl = vi.fn();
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
  sizeBytes: 512,
};

function pdfFile(): File {
  return new File(['%PDF-1.7 synthetic'], 'scan.pdf', { type: 'application/pdf' });
}

describe('ReportUploadView', () => {
  let fixture: ComponentFixture<ReportUploadView>;
  let component: ReportUploadView;
  let service: ReportServiceStub;
  let viewer: ReportFileViewerStub;

  beforeEach(async () => {
    service = new ReportServiceStub();
    viewer = new ReportFileViewerStub();

    await TestBed.configureTestingModule({
      imports: [ReportUploadView],
      providers: [
        { provide: ReportService, useValue: service },
        { provide: ReportFileViewer, useValue: viewer },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportUploadView);
    component = fixture.componentInstance;
  });

  async function render(
    recordId: string | null = 'record-1',
    reports: ReportMetadata[] = [],
  ): Promise<void> {
    fixture.componentRef.setInput('recordId', recordId);
    fixture.componentRef.setInput('initialReports', reports);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function element<T extends Element>(selector: string): T {
    const found = fixture.nativeElement.querySelector(selector) as T | null;

    if (found === null) {
      throw new Error(`Element not found: ${selector}`);
    }

    return found;
  }

  function text(selector: string): string {
    return element<HTMLElement>(selector).textContent?.trim() ?? '';
  }

  function selectFile(file: File): void {
    component.onFileSelected({
      target: { files: [file], value: '' },
    } as unknown as Event);
    fixture.detectChanges();
  }

  it('restricts the picker to PDF, JPEG and PNG and keeps upload disabled until a valid file is chosen', async () => {
    await render();

    expect(element<HTMLInputElement>('#report-file').accept).toBe(REPORT_ACCEPT);
    expect(element<HTMLButtonElement>('.upload .button').disabled).toBe(true);

    selectFile(pdfFile());

    expect(component.selectedFile()).not.toBeNull();
    expect(element<HTMLButtonElement>('.upload .button').disabled).toBe(false);
    expect(text('.selected')).toContain('scan.pdf');
  });

  it('accepts an image/jpg alias for a JPEG', async () => {
    await render();

    selectFile({ name: 'photo.jpg', type: 'image/jpg', size: 1024 } as File);

    expect(component.selectedFile()).not.toBeNull();
    expect(component.validationError()).toBeNull();
  });

  it('rejects a file whose type is not PDF, JPEG or PNG before uploading', async () => {
    await render();

    selectFile(new File(['notes'], 'notes.txt', { type: 'text/plain' }));

    expect(text('.field-error')).toBe('Only PDF, JPEG and PNG files are accepted.');
    expect(component.selectedFile()).toBeNull();
    expect(element<HTMLButtonElement>('.upload .button').disabled).toBe(true);
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('rejects a file larger than 10 MB before uploading', async () => {
    await render();

    selectFile({ name: 'big.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 1 } as File);

    expect(text('.field-error')).toBe('The file is larger than 10 MB.');
    expect(component.selectedFile()).toBeNull();
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('rejects an empty file before uploading', async () => {
    await render();

    selectFile({ name: 'empty.pdf', type: 'application/pdf', size: 0 } as File);

    expect(text('.field-error')).toBe('The chosen file is empty.');
    expect(component.selectedFile()).toBeNull();
  });

  it('uploads a valid file, appends the metadata and clears the selection', async () => {
    service.upload.mockReturnValue(of(metadata));
    await render();

    selectFile(pdfFile());
    component.upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.upload).toHaveBeenCalledWith('record-1', expect.any(File));
    expect(component.reports()).toEqual([metadata]);
    expect(text('.report-type')).toBe('PDF');
    expect(text('.report-size')).toBe('2.0 KB');
    expect(text('.alert-success')).toBe('Report uploaded.');
    expect(component.selectedFile()).toBeNull();
    expect(element<HTMLButtonElement>('.upload .button').disabled).toBe(true);
  });

  it('keeps the chosen file when the server refuses it as a mismatched type', async () => {
    service.upload.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 415, statusText: 'Unsupported Media Type' }),
      ),
    );
    await render();

    selectFile(pdfFile());
    component.upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('.alert-error')).toContain('content must match its type');
    expect(component.selectedFile()).not.toBeNull();
    expect(component.reports()).toHaveLength(0);
  });

  it('explains a missing grant on an upload refusal', async () => {
    service.upload
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' })),
      )
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 403, statusText: 'Forbidden' })),
      );
    await render();

    selectFile(pdfFile());
    component.upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('.alert-error')).toContain('active access grant');

    component.upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('.alert-error')).toContain('active access grant');
  });

  it('explains a server-side size refusal', async () => {
    service.upload.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 413, statusText: 'Payload Too Large' })),
    );
    await render();

    selectFile(pdfFile());
    component.upload();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('.alert-error')).toContain('larger than 10 MB');
  });

  it('refuses to upload without a record and says why', async () => {
    await render(null);

    selectFile(pdfFile());
    component.upload();
    fixture.detectChanges();

    expect(service.upload).not.toHaveBeenCalled();
    expect(text('.notice')).toContain('Open a visit first');
    expect(text('.alert-error')).toContain('Open a visit first');
  });

  it('renders stored report metadata and an empty state without a public file URL', async () => {
    await render('record-1', []);

    expect(text('.empty')).toBe('No reports have been uploaded.');
    expect(fixture.nativeElement.querySelector('a[href]')).toBeNull();

    fixture.componentRef.setInput('initialReports', [metadata, pngMetadata]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.report')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('a[href]')).toBeNull();
  });

  it('views a report through the checked endpoint as a blob URL', async () => {
    service.download.mockReturnValue(of(new Blob(['%PDF-1.7 synthetic'])));
    await render('record-1', [metadata]);

    element<HTMLButtonElement>('.report .view').click();
    fixture.detectChanges();

    expect(service.download).toHaveBeenCalledWith('report-1');
    expect(viewer.createUrl).toHaveBeenCalled();
    expect(viewer.open).toHaveBeenCalledWith('blob:mock');
  });

  it('downloads a report with a file name derived from its validated type', async () => {
    service.download.mockReturnValue(of(new Blob(['png bytes'])));
    await render('record-1', [pngMetadata]);

    element<HTMLButtonElement>('.report .download').click();
    fixture.detectChanges();

    expect(viewer.download).toHaveBeenCalledWith('blob:mock', 'report-report-2.png');
  });

  it('shows a refusal instead of opening a report the caller may not read', async () => {
    service.download.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' })),
    );
    await render('record-1', [metadata]);

    element<HTMLButtonElement>('.report .view').click();
    fixture.detectChanges();

    expect(viewer.open).not.toHaveBeenCalled();
    expect(text('.alert-error')).toContain('not available to you');
  });

  it('releases every temporary blob URL when the view is destroyed', async () => {
    service.download.mockReturnValue(of(new Blob(['%PDF-1.7 synthetic'])));
    await render('record-1', [metadata]);

    element<HTMLButtonElement>('.report .view').click();
    fixture.detectChanges();

    fixture.destroy();

    expect(viewer.revokeUrl).toHaveBeenCalledWith('blob:mock');
  });
});
