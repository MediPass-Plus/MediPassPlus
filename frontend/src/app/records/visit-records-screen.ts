import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { RecordHistory } from './record-history.models';
import { RecordHistoryView } from './record-history-view';
import { ReportUploadView } from './report-upload-view';

/**
 * The doctor's routed visit screen (F8 + F9, FR-REC-01, FR-REC-05, FR-REC-06).
 *
 * `/doctor/visits` asks for the appointment id, `/doctor/visits/:appointmentId` opens that visit. The history view reads
 * `GET api/appointments/{appointmentId}/history` and owns the paged report list and its actions; the server checks the
 * visit-scoped access grant in the database on every read, so this screen cannot widen a doctor's scope by changing
 * the id (FR-ACS-02, NFR-PRI-02). An upload goes through the record-scoped endpoint under the same grant and refreshes
 * the list afterwards.
 */
@Component({
  selector: 'app-visit-records-screen',
  imports: [RecordHistoryView, ReportUploadView, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './visit-records-screen.html',
  styleUrl: './records-screen.scss',
})
export class VisitRecordsScreen {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly historyView = viewChild(RecordHistoryView);

  readonly appointmentId = signal<number | null>(null);
  readonly appointmentInput = signal('');
  readonly inputError = signal<string | null>(null);
  readonly medicalRecordId = signal<string | null>(null);

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const raw = params.get('appointmentId');
      const parsed = raw === null ? null : Number(raw);

      this.appointmentId.set(
        parsed !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null,
      );
      this.medicalRecordId.set(null);
    });
  }

  onAppointmentInput(event: Event): void {
    this.appointmentInput.set((event.target as HTMLInputElement).value);
    this.inputError.set(null);
  }

  openVisit(event: Event): void {
    event.preventDefault();

    const parsed = Number(this.appointmentInput().trim());

    if (!Number.isInteger(parsed) || parsed <= 0) {
      this.inputError.set('Enter the numeric appointment id from the doctor schedule.');
      return;
    }

    this.inputError.set(null);
    void this.router.navigate(['/doctor/visits', parsed]);
  }

  onHistoryLoaded(record: RecordHistory): void {
    this.medicalRecordId.set(record.medicalRecordId);
  }

  onUploaded(): void {
    this.historyView()?.refresh();
  }
}
