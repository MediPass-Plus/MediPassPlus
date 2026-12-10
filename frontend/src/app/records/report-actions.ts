import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { ReportMetadata } from './report.models';
import { ReportAccessService } from './report-access.service';

/**
 * The View and Download actions of one stored report (FR-REC-06, FR-PRV-05).
 *
 * The history list owns the row and supplies the metadata; this component only asks the shared access service for the
 * checked bytes, so a long list never duplicates the download logic or holds more than one blob URL (ADR-0015).
 */
@Component({
  selector: 'app-report-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="report-actions">
      <button
        type="button"
        class="button secondary view"
        [disabled]="anyBusy()"
        [attr.aria-describedby]="'report-summary-' + report().id"
        (click)="view()"
      >
        View
      </button>
      <button
        type="button"
        class="button secondary download"
        [disabled]="anyBusy()"
        [attr.aria-describedby]="'report-summary-' + report().id"
        (click)="download()"
      >
        Download
      </button>
    </div>

    @if (errorMessage(); as message) {
      <p class="report-error" role="alert">{{ message }}</p>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }

    .report-actions {
      display: inline-flex;
      gap: 0.5rem;
    }

    .button {
      padding: 0.25rem 0.75rem;
      border: 1px solid #b8bec6;
      border-radius: 0.25rem;
      background: #ffffff;
      color: #111827;
      font: inherit;
      cursor: pointer;
    }

    .button:disabled {
      color: #9ca3af;
      cursor: not-allowed;
    }

    .report-error {
      flex-basis: 100%;
      margin: 0;
      color: #b42318;
      font-size: 0.875rem;
    }
  `,
})
export class ReportActions {
  private readonly access = inject(ReportAccessService);

  readonly report = input.required<ReportMetadata>();

  readonly anyBusy = computed(() => this.access.busyReportId() !== null);

  readonly errorMessage = computed(() =>
    this.access.errorReportId() === this.report().id ? this.access.errorMessage() : null,
  );

  view(): void {
    this.access.view(this.report());
  }

  download(): void {
    this.access.download(this.report());
  }
}
