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
   * first and hands it to {@link showInTab}. Navigation to the finished `blob:` URL is deliberately not used: some
   * Chromium builds treat a script-opened tab as a separate origin and leave the tab blank (observed in Brave), so
   * the bytes are rendered inside the document this tab already has. The opener link is severed because the tab will
   * render medical bytes.
   */
  openBlankTab(): Window | null {
    return window.open('', '_blank');
  }

  /**
   * Shows the downloaded bytes in the tab opened by the click. A PDF is embedded; a JPEG or PNG is displayed as an
   * image. The tab keeps its single empty history entry, and the opener is severed once the viewer exists.
   */
  showInTab(tab: Window | null, url: string, contentType: string): void {
    if (tab === null || tab.closed) {
      // The browser blocked the blank tab; try once more now that the bytes are here.
      this.open(url);
      return;
    }

    try {
      const document = tab.document;
      const body = document.body ?? document.documentElement;

      body.replaceChildren();
      document.title = 'Report';
      body.style.margin = '0';

      const viewer =
        contentType === 'application/pdf'
          ? document.createElement('iframe')
          : document.createElement('img');

      viewer.setAttribute('src', url);
      viewer.setAttribute('title', 'Report preview');
      viewer.style.cssText =
        'position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff';

      if (viewer instanceof HTMLImageElement) {
        viewer.alt = 'Report preview';
        viewer.style.objectFit = 'contain';
      }

      body.appendChild(viewer);
      tab.opener = null;
    } catch {
      // A browser that does not allow the opener to touch the new document can still try the blob navigation.
      try {
        tab.location.replace(url);
        tab.opener = null;
      } catch {
        this.open(url);
      }
    }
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
