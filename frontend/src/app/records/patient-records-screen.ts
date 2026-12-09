import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';

import { RecordHistory } from './record-history.models';
import { RecordHistoryView } from './record-history-view';
import { ReportUploadView } from './report-upload-view';

/**
 * The patient's routed report screen (F8 + F9, FR-REC-01, FR-REC-05, FR-REC-06).
 *
 * The history view reads `GET api/me/history` and owns the diagnoses, the paged report list and the per-report
 * actions. The upload control gets the record id from that read, so it never asks for a patient identifier and never
 * uploads to a record the token does not own (ADR-0015). A successful upload refreshes the history, so the new report
 * appears in the list and its read is audited with the rest (FR-PRV-02).
 */
@Component({
  selector: 'app-patient-records-screen',
  imports: [RecordHistoryView, ReportUploadView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patient-records-screen.html',
  styleUrl: './records-screen.scss',
})
export class PatientRecordsScreen {
  private readonly historyView = viewChild(RecordHistoryView);

  readonly medicalRecordId = signal<string | null>(null);

  onHistoryLoaded(record: RecordHistory): void {
    this.medicalRecordId.set(record.medicalRecordId);
  }

  onUploaded(): void {
    this.historyView()?.refresh();
  }
}
