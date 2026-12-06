import { Injectable } from '@angular/core';

/**
 * The browser plumbing that shows or saves a downloaded report.
 *
 * It is a tiny injectable instead of direct `URL`/`document` calls so the view stays testable without real blob URLs or
 * navigation. Every URL is created from a blob the checked endpoint returned; no report is ever addressed by a public
 * URL or a storage path (FR-PRV-05, ADR-0015).
 */
@Injectable({ providedIn: 'root' })
export class ReportFileViewer {
  /** Creates a temporary URL for the downloaded bytes. */
  createUrl(blob: Blob): string {
    return URL.createObjectURL(blob);
  }

  /** Releases a temporary URL once the view no longer needs it. */
  revokeUrl(url: string): void {
    URL.revokeObjectURL(url);
  }

  /** Opens the report in a new tab, where the browser renders a PDF or an image; nothing is written to disk. */
  open(url: string): void {
    window.open(url, '_blank', 'noopener');
  }

  /** Saves the report with a derived name; the stored file name is never used or exposed. */
  download(url: string, fileName: string): void {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    link.click();
  }
}
