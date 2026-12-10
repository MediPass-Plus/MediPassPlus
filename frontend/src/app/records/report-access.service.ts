import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, OnDestroy, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ReportFileViewer } from './report-file-viewer';
import { ReportMetadata, reportFileExtension } from './report.models';
import { ReportService } from './report.service';

/**
 * The one checked way to open or save a stored report (FR-REC-06, FR-PRV-05, ADR-0015).
 *
 * The history list owns the rows and their paging; this service owns the per-report actions, so the list does not
 * duplicate the download logic and only one temporary blob URL and one pending tab exist at a time. It is a root
 * service so the cap holds across every report row on the screen. A refusal is rendered next to the row that asked
 * for the report (FR-REC-08).
 */
@Injectable({ providedIn: 'root' })
export class ReportAccessService implements OnDestroy {
  private readonly reportService = inject(ReportService);
  private readonly fileViewer = inject(ReportFileViewer);
  private readonly destroyRef = inject(DestroyRef);

  /** The report whose bytes are in flight; every action is disabled while it is set. */
  readonly busyReportId = signal<string | null>(null);

  /** The row that should render the last refusal, or null when there is no refusal. */
  readonly errorReportId = signal<string | null>(null);

  /** A safe message for the refused row; the server detail is never echoed. */
  readonly errorMessage = signal<string | null>(null);

  private currentUrl: string | null = null;
  private pendingTab: Window | null = null;

  ngOnDestroy(): void {
    this.releaseCurrentUrl();
    this.closePendingTab();
  }

  /** Fetches the report and shows it in a tab opened during the click; nothing is written to disk. */
  view(report: ReportMetadata): void {
    if (!this.begin(report)) {
      return;
    }

    // Open the tab inside the click handler: a window opened after the HTTP response is no longer the user's gesture
    // and browsers block it as a popup.
    const tab = this.fileViewer.openBlankTab();

    this.pendingTab = tab;

    this.fetch(
      report,
      (url) => {
        this.pendingTab = null;
        this.fileViewer.showInTab(tab, url, report.contentType);
      },
      () => {
        this.pendingTab = null;
        this.fileViewer.closeTab(tab);
      },
    );
  }

  /** Fetches the report and saves it under a name derived from its validated media type. */
  download(report: ReportMetadata): void {
    if (!this.begin(report)) {
      return;
    }

    this.fetch(report, (url) =>
      this.fileViewer.download(
        url,
        `report-${report.id}.${reportFileExtension(report.contentType)}`,
      ),
    );
  }

  private begin(report: ReportMetadata): boolean {
    if (this.busyReportId() !== null) {
      return false;
    }

    this.busyReportId.set(report.id);
    this.errorReportId.set(null);
    this.errorMessage.set(null);

    return true;
  }

  private fetch(
    report: ReportMetadata,
    useUrl: (url: string) => void,
    onFailure?: () => void,
  ): void {
    this.reportService
      .download(report.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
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
          this.errorReportId.set(report.id);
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

  private closePendingTab(): void {
    if (this.pendingTab === null) {
      return;
    }

    this.fileViewer.closeTab(this.pendingTab);
    this.pendingTab = null;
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
