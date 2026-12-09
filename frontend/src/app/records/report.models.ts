/**
 * The contract of the report upload and download endpoints and the browser-side file rules (FR-REC-05, FR-REC-06,
 * FR-REC-08, FR-PRV-05, NFR-SEC-09).
 *
 * The server decides what a report is: PDF, JPEG or PNG up to 10 MB, and the leading bytes must match the declared
 * type. The browser check here is only a courtesy that saves a wasted upload; it is never proof that a file is safe.
 * The stored file name and the storage path are never part of any contract, and a report is only reachable through the
 * checked download endpoint (ADR-0015).
 */

/** The largest accepted report: 10 MB (10,485,760 bytes), matching `ReportFileValidator.MaxSizeBytes`. */
export const REPORT_MAX_SIZE_BYTES = 10 * 1024 * 1024;

/** The value of the file input's `accept` attribute; it filters the picker but is not a security control. */
export const REPORT_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

/** The media types the server accepts and normalises to. */
export const ALLOWED_REPORT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

/** One of the three media types a report may have. */
export type AllowedReportContentType = (typeof ALLOWED_REPORT_CONTENT_TYPES)[number];

/**
 * The metadata the server returns for a stored report; the file bytes and stored name are not included.
 *
 * Ownership: the history views (F8, MP-63) own the record list and its paging; this upload screen owns choosing and
 * sending a file and acting on a stored row. Both copies are deliberately kept structurally identical to
 * `ReportMetadataResponse` until the two screens are composed, at which point the history model becomes the single
 * source of this shape (review on PR #87).
 */
export interface ReportMetadata {
  id: string;
  contentType: string;
  sizeBytes: number;
  uploadedAtUtc: string;
  uploadedByUserId: string;
}

/** The outcome of the browser-side check of a chosen file. */
export type ReportFileValidation =
  | { valid: true; contentType: AllowedReportContentType }
  | { valid: false; reason: 'empty' | 'too-large' | 'unsupported-type' };

/** The server's storage extension for an accepted media type; the client never chooses an extension itself. */
export function reportFileExtension(contentType: string): string {
  switch (normalizeContentType(contentType)) {
    case 'application/pdf':
      return 'pdf';
    case 'image/png':
      return 'png';
    default:
      return 'jpg';
  }
}

/** A short label for a media type. */
export function reportTypeLabel(contentType: string): string {
  switch (normalizeContentType(contentType)) {
    case 'application/pdf':
      return 'PDF';
    case 'image/png':
      return 'PNG';
    case 'image/jpeg':
      return 'JPEG';
    default:
      return contentType;
  }
}

/** Renders a byte count in a readable unit without pretending to more precision than it has. */
export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`;
  }

  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`;
  }

  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Checks the declared type and the reported size before a byte leaves the browser. The bytes themselves are checked
 * by the server, which is the only side able to trust them (NFR-SEC-09).
 */
export function validateReportFile(file: File): ReportFileValidation {
  if (file.size <= 0) {
    return { valid: false, reason: 'empty' };
  }

  if (file.size > REPORT_MAX_SIZE_BYTES) {
    return { valid: false, reason: 'too-large' };
  }

  const contentType = normalizeContentType(file.type);

  if (!isAllowedContentType(contentType)) {
    return { valid: false, reason: 'unsupported-type' };
  }

  return { valid: true, contentType };
}

function normalizeContentType(contentType: string): string {
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';

  // Browsers commonly report image/jpg for a JPEG; the server accepts it as an alias for the canonical type.
  return mediaType === 'image/jpg' ? 'image/jpeg' : mediaType;
}

function isAllowedContentType(contentType: string): contentType is AllowedReportContentType {
  return (ALLOWED_REPORT_CONTENT_TYPES as readonly string[]).includes(contentType);
}
