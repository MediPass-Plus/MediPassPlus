import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ReportFileViewer } from './report-file-viewer';
import {
  REPORT_ACCEPT,
  ReportMetadata,
  formatFileSize,
  reportFileExtension,
  reportTypeLabel,
  validateReportFile,
} from './report.models';
import { ReportService } from './report.service';

/**
 * The F9 report upload and view screen (FR-REC-05, FR-REC-06, FR-REC-08, NFR-SEC-09).
 *
 * The upload control accepts PDF, JPEG and PNG up to 10 MB and refuses an invalid file before it leaves the browser.
 * The server checks the bytes as well and answers 413/415/404/403; every refusal is shown as a readable message. A stored
 * report is shown by metadata only, and View/Download fetch it through the checked endpoint as a blob: the view never
 * builds a public file URL and never sees a storage path (FR-PRV-05, ADR-0015).
 */
@Component({
  selector: 'app-report-upload-view',
  imports: [DatePipe],
  templateUrl: './report-upload-view.html',
  styleUrl: './report-upload-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportUploadView implements OnDestroy {
  private readonly reportService = inject(ReportService);
  private readonly fileViewer = inject(ReportFileViewer);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  /** The record the report is uploaded to. Null until a visit or the patient's record is known. */
  readonly recordId = input<string | null>(null);

  /** The reports the parent already loaded, newest first, so the list starts in sync. */
  readonly initialReports = input<readonly ReportMetadata[]>([]);

  /** Emits after the server stored a file, so the parent can refresh its own list. */
  readonly uploaded = output<ReportMetadata>();

  readonly accept = REPORT_ACCEPT;
  readonly maxSizeLabel = '10 MB';

  readonly reports = linkedSignal(() => [...this.initialReports()]);
  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly busyReportId = signal<string | null>(null);
  readonly validationError = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);

  readonly selectedFileName = computed(() => this.selectedFile()?.name ?? null);

  readonly canUpload = computed(
    () => this.recordId() !== null && this.selectedFile() !== null && !this.uploading(),
  );

  /** The blob URL for the report that is currently shown; at most one is alive, so a long visit cannot fill memory. */
  private currentUrl: string | null = null;

  ngOnDestroy(): void {
    this.releaseCurrentUrl();
  }

  /** Checks a chosen file and keeps it only when the browser-side rules pass. */
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (this.uploading()) {
      // The input is disabled while a request is in flight; refuse a programmatic change instead of losing the
      // already-uploading selection when the success callback clears it.
      input.value = '';
      return;
    }

    this.selectedFile.set(null);
    this.validationError.set(null);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    if (file === null) {
      return;
    }

    const validation = validateReportFile(file);

    if (!validation.valid) {
      this.validationError.set(this.validationMessage(validation.reason));
      input.value = '';
      return;
    }

    this.selectedFile.set(file);
  }

  upload(): void {
    const recordId = this.recordId();
    const file = this.selectedFile();

    if (recordId === null) {
      this.errorMessage.set(
        'A report is uploaded to a medical record. Choose a visit or your record first.',
      );
      return;
    }

    if (file === null) {
      this.validationError.set('Choose a PDF, JPEG or PNG file first.');
      return;
    }

    if (this.uploading()) {
      return;
    }

    this.uploading.set(true);
    this.validationError.set(null);
    this.errorMessage.set(null);
    this.statusMessage.set(null);

    this.reportService.upload(recordId, file).subscribe({
      next: (report) => {
        // The server returns the stored metadata newest first, so the local list uses the same order.
        this.reports.update((reports) => [report, ...reports]);
        this.uploaded.emit(report);
        this.selectedFile.set(null);
        this.clearFileInput();
        this.uploading.set(false);
        this.statusMessage.set('Report uploaded.');
      },
      error: (error: HttpErrorResponse) => {
        // The selected file stays chosen so a transient failure does not make the user pick it again.
        this.uploading.set(false);
        this.errorMessage.set(this.uploadErrorMessage(error));
      },
    });
  }

  /** Fetches the report and opens it in a tab that was already opened by the click. Nothing is written to disk. */
  view(report: ReportMetadata): void {
    if (this.busyReportId() !== null) {
      return;
    }

    // Open the tab inside the click handler: a window opened after the HTTP response is no longer the user's gesture
    // and browsers block it as a popup.
    const tab = this.fileViewer.openBlankTab();

    this.fetchReport(
      report,
      (url) => this.fileViewer.showInTab(tab, url),
      () => this.fileViewer.closeTab(tab),
    );
  }

  /** Fetches the report and saves it under a name derived from its validated type. */
  download(report: ReportMetadata): void {
    this.fetchReport(report, (url) =>
      this.fileViewer.download(
        url,
        `report-${report.id}.${reportFileExtension(report.contentType)}`,
      ),
    );
  }

  reportType(report: ReportMetadata): string {
    return reportTypeLabel(report.contentType);
  }

  reportSize(report: ReportMetadata): string {
    return formatFileSize(report.sizeBytes);
  }

  private fetchReport(
    report: ReportMetadata,
    useUrl: (url: string) => void,
    onFailure?: () => void,
  ): void {
    if (this.busyReportId() !== null) {
      return;
    }

    this.busyReportId.set(report.id);
    this.errorMessage.set(null);

    this.reportService.download(report.id).subscribe({
      next: (blob) => {
        // Keep one temporary URL alive at a time; the previous report has already been handed to its tab or download.
        this.releaseCurrentUrl();

        // The URL points at bytes this tab already received; it is never a public report address.
        const url = this.fileViewer.createUrl(blob);

        this.currentUrl = url;
        useUrl(url);
        this.busyReportId.set(null);
      },
      error: (error: HttpErrorResponse) => {
        this.busyReportId.set(null);
        this.errorMessage.set(this.downloadErrorMessage(error));
        onFailure?.();
      },
    });
  }

  private releaseCurrentUrl(): void {
    if (this.currentUrl === null) {
      return;
    }

    this.fileViewer.revokeUrl(this.currentUrl);
    this.currentUrl = null;
  }

  private clearFileInput(): void {
    const input = this.fileInput()?.nativeElement;

    if (input !== undefined) {
      input.value = '';
    }
  }

  private validationMessage(reason: 'empty' | 'too-large' | 'unsupported-type'): string {
    switch (reason) {
      case 'empty':
        return 'The chosen file is empty.';
      case 'too-large':
        return `The file is larger than ${this.maxSizeLabel}.`;
      case 'unsupported-type':
        return 'Only PDF, JPEG and PNG files are accepted.';
    }
  }

  private uploadErrorMessage(error: HttpErrorResponse): string {
    switch (error.status) {
      case 401:
        return 'Your session expired. Sign in again.';
      case 403:
      case 404:
        return 'You cannot upload to this record. The visit may not have an active access grant.';
      case 413:
        return `The file is larger than ${this.maxSizeLabel}.`;
      case 415:
        return 'Only PDF, JPEG and PNG are accepted, and the file content must match its type.';
      case 400:
        return 'Choose a file before uploading.';
      default:
        return 'The report could not be uploaded. Try again.';
    }
  }

  private downloadErrorMessage(error: HttpErrorResponse): string {
    switch (error.status) {
      case 401:
        return 'Your session expired. Sign in again.';
      case 403:
      case 404:
        return 'This report is not available to you. The access grant may have ended.';
      default:
        return 'The report could not be opened. Try again.';
    }
  }
}
