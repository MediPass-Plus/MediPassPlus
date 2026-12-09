import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { REPORT_ACCEPT, ReportMetadata, validateReportFile } from './report.models';
import { ReportService } from './report.service';

/**
 * The F9 report upload control (FR-REC-05, FR-REC-06, FR-REC-08, NFR-SEC-09).
 *
 * The upload accepts PDF, JPEG and PNG up to 10 MB and refuses an invalid file before it leaves the browser. The
 * server checks the bytes as well and answers 413/415/404/403; every refusal is shown as a readable message. The
 * history list (F8) owns the report rows and their View/Download actions; this control only uploads to the record it
 * was given, so the screen never builds a public file URL or sees a storage path (FR-PRV-05, ADR-0015).
 */
@Component({
  selector: 'app-report-upload-view',
  templateUrl: './report-upload-view.html',
  styleUrl: './report-upload-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportUploadView {
  private readonly reportService = inject(ReportService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  /** The record the report is uploaded to. Null until a visit or the patient's record is known. */
  readonly recordId = input<string | null>(null);

  /** Emits after the server stored a file, so the parent can refresh the history list. */
  readonly uploaded = output<ReportMetadata>();

  readonly accept = REPORT_ACCEPT;
  readonly maxSizeLabel = '10 MB';

  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly validationError = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);

  readonly selectedFileName = computed(() => this.selectedFile()?.name ?? null);

  readonly canUpload = computed(
    () => this.recordId() !== null && this.selectedFile() !== null && !this.uploading(),
  );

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

    this.reportService
      .upload(recordId, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => {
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
}
