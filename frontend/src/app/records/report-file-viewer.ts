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

  /**
   * Opens an empty tab while the click that asked for the report is still the user's gesture.
   *
   * A tab opened after the HTTP response loses that gesture and is treated as a popup, so the caller opens the tab
   * first and hands it to {@link showInTab}. The opener link is severed because the tab will render medical bytes.
   */
  openBlankTab(): Window | null {
    const tab = window.open('', '_blank');

    if (tab !== null) {
      tab.opener = null;
    }

    return tab;
  }

  /** Shows the downloaded bytes in the tab opened by the click, replacing its empty history entry. */
  showInTab(tab: Window | null, url: string): void {
    if (tab === null || tab.closed) {
      // The browser blocked the blank tab; try once more now that the bytes are here.
      this.open(url);
      return;
    }

    tab.location.replace(url);
  }

  /** Closes a blank tab that will not receive bytes, so a refusal does not leave an empty window behind. */
  closeTab(tab: Window | null): void {
    if (tab !== null && !tab.closed) {
      tab.close();
    }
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
    link.style.display = 'none';

    // A detached anchor is ignored by Safari, so it is attached for the click and removed right after.
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}
