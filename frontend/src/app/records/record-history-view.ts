import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

import { DEFAULT_PAGE_SIZE, HistoryViewer, RecordHistory } from './record-history.models';
import { RecordHistoryService } from './record-history.service';
import { ReportActions } from './report-actions';

/** A refusal the view renders instead of an empty screen. */
interface HistoryRefusal {
  title: string;
  message: string;
}

/**
 * The F8 history view (FR-REC-01, FR-REC-02, FR-REC-07, NFR-USA-01).
 *
 * One component renders both surfaces: the doctor's current-visit history (an active access grant is required by the
 * server and a refusal is shown clearly) and the patient's own history (available at any time). Diagnoses and reports
 * are paged independently, newest first, exactly as the API returns them (NFR-PRF-04). An empty page says so instead of
 * rendering a blank area.
 */
@Component({
  selector: 'app-record-history-view',
  imports: [DatePipe, ReportActions],
  templateUrl: './record-history-view.html',
  styleUrl: './record-history-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordHistoryView {
  private readonly historyService = inject(RecordHistoryService);
  private readonly destroyRef = inject(DestroyRef);

  /** Which surface is rendered. */
  readonly viewer = input.required<HistoryViewer>();

  /** The appointment the visit history belongs to. Required for a doctor, ignored for a patient. */
  readonly appointmentId = input<number | null>(null);

  /** Emits each record the server returned, so a host can compose the report screen without a second read. */
  readonly loaded = output<RecordHistory>();

  /** The diagnoses page size; the service keeps it within 1..50. */
  readonly pageSize = input(DEFAULT_PAGE_SIZE);

  /** The reports page size; the reports page moves independently of the diagnoses page. */
  readonly reportPageSize = input(DEFAULT_PAGE_SIZE);

  readonly history = signal<RecordHistory | null>(null);
  readonly loading = signal(false);
  readonly refusal = signal<HistoryRefusal | null>(null);

  /** The record id the parent needs to compose the upload view (F9) without fetching the history twice. */
  readonly medicalRecordId = computed(() => this.history()?.medicalRecordId ?? null);

  readonly diagnosisPageCount = computed(() => {
    const diagnoses = this.history()?.diagnoses;

    return diagnoses === undefined ? 1 : this.pageCount(diagnoses.totalCount, diagnoses.pageSize);
  });

  readonly reportPageCount = computed(() => {
    const reports = this.history()?.reports;

    return reports === undefined ? 1 : this.pageCount(reports.totalCount, reports.pageSize);
  });

  readonly emptyDiagnosesMessage = computed(() => 'No diagnoses have been recorded yet.');

  private requestSequence = 0;

  constructor() {
    effect(() => {
      // A routed parent can reuse this component when only the appointment changes; reload so patient A's record is
      // never left on screen for patient B (FR-REC-02, FR-REC-10).
      this.viewer();
      this.appointmentId();
      this.pageSize();
      this.reportPageSize();

      this.history.set(null);
      this.refusal.set(null);
      this.load(1, 1);
    });
  }

  /** Reloads the first page after a refusal, once the grant was renewed or the server recovered. */
  refresh(): void {
    this.history.set(null);
    this.load(1, 1);
  }

  /** Moves the diagnoses page and keeps the reports page where it is. */
  goToDiagnosisPage(page: number): void {
    const record = this.history();

    if (record === null) {
      return;
    }

    const target = Math.min(Math.max(page, 1), this.diagnosisPageCount());

    if (target !== record.diagnoses.page) {
      this.load(target, record.reports.page);
    }
  }

  /** Moves the reports page and keeps the diagnoses page where it is. */
  goToReportPage(page: number): void {
    const record = this.history();

    if (record === null) {
      return;
    }

    const target = Math.min(Math.max(page, 1), this.reportPageCount());

    if (target !== record.reports.page) {
      this.load(record.diagnoses.page, target);
    }
  }

  /** Turns a validated media type into a short label; the stored file name is never part of the contract. */
  contentTypeLabel(contentType: string): string {
    switch (contentType) {
      case 'application/pdf':
        return 'PDF';
      case 'image/jpeg':
        return 'JPEG';
      case 'image/png':
        return 'PNG';
      default:
        return contentType;
    }
  }

  /** Renders a byte count in a readable unit without pretending to more precision than it has. */
  formatFileSize(sizeBytes: number): string {
    if (sizeBytes < 1024) {
      return `${sizeBytes} B`;
    }

    if (sizeBytes < 1024 * 1024) {
      return `${(sizeBytes / 1024).toFixed(1)} KB`;
    }

    return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private load(page: number, reportPage: number): void {
    const requestSequence = ++this.requestSequence;
    const viewer = this.viewer();

    let request: Observable<RecordHistory>;

    if (viewer === 'doctor') {
      const appointmentId = this.appointmentId();

      if (appointmentId === null) {
        this.history.set(null);
        this.loading.set(false);
        this.refusal.set({
          title: 'No visit selected',
          message: 'Open a visit first: the visit history needs the appointment it belongs to.',
        });

        return;
      }

      request = this.historyService.getForAppointment(
        appointmentId,
        page,
        reportPage,
        this.pageSize(),
        this.reportPageSize(),
      );
    } else {
      request = this.historyService.getForPatient(
        page,
        reportPage,
        this.pageSize(),
        this.reportPageSize(),
      );
    }

    this.loading.set(true);
    this.refusal.set(null);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (record) => {
        if (requestSequence !== this.requestSequence) {
          return;
        }

        this.history.set(record);
        this.loading.set(false);
        this.loaded.emit(record);
      },
      error: (error: HttpErrorResponse) => {
        if (requestSequence !== this.requestSequence) {
          return;
        }

        this.history.set(null);
        this.loading.set(false);
        this.refusal.set(this.toRefusal(error));
      },
    });
  }

  private pageCount(totalCount: number, pageSize: number): number {
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }

  private toRefusal(error: HttpErrorResponse): HistoryRefusal {
    switch (error.status) {
      case 401:
        return {
          title: 'Session expired',
          message: 'Sign in again to continue.',
        };
      case 403:
        return {
          title: 'Access is not active',
          message:
            this.viewer() === 'doctor'
              ? 'You cannot access this record for this visit. If the visit is still in progress, ask the patient to approve access again.'
              : 'You cannot access this record.',
        };
      case 409:
        return {
          title: 'Record unavailable',
          message:
            this.viewer() === 'patient'
              ? 'Your permanent record could not be found.'
              : "The patient's permanent record could not be found.",
        };
      case 400:
        return {
          title: 'Invalid request',
          message: 'The requested page is not valid.',
        };
      default:
        return {
          title: 'Could not load the record',
          message: 'Something went wrong while loading the record. Try again.',
        };
    }
  }
}
