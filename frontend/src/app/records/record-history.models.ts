/**
 * The contract of the two record-history endpoints and the paging rules the view enforces (FR-REC-01, FR-REC-02,
 * FR-REC-07, NFR-PRF-04).
 *
 * Both endpoints return the same shape: the record header, a newest-first page of diagnoses with their prescriptions,
 * and a separately paged list of report metadata. Clinical text arrives decrypted only for an authorized caller, and a
 * report's stored file name is never part of this contract (ADR-0005).
 */

/** One prescription as the history endpoints return it. */
export interface HistoryPrescription {
  id: string;
  medicineName: string;
  dosage: string;
  notes: string | null;
  supersedesPrescriptionId: string | null;
}

/** One diagnosis as the history endpoints return it. A correction keeps the row it supersedes visible. */
export interface HistoryDiagnosis {
  id: string;
  appointmentId: number;
  description: string;
  diagnosedAtUtc: string;
  supersedesDiagnosisId: string | null;
  prescriptions: HistoryPrescription[];
}

/** The metadata of one report; the stored file name and the bytes are never exposed here. */
export interface ReportMetadata {
  id: string;
  contentType: string;
  sizeBytes: number;
  uploadedAtUtc: string;
  uploadedByUserId: string;
}

/** One page of a list: the rows plus the total count and the page that was returned (NFR-PRF-04). */
export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

/** The body of both history endpoints. */
export interface RecordHistory {
  medicalRecordId: string;
  recordCreatedAtUtc: string;
  diagnoses: PagedResult<HistoryDiagnosis>;
  reports: PagedResult<ReportMetadata>;
}

/** Which surface is rendered: the doctor's visit view or the patient's own view. */
export type HistoryViewer = 'doctor' | 'patient';

/** The server's default page size (`PageRequest.DefaultPageSize`). */
export const DEFAULT_PAGE_SIZE = 20;

/** The server's maximum page size (`PageRequest.MaxPageSize`); a larger value is refused with 400. */
export const MAX_PAGE_SIZE = 50;

/** Keeps a requested page at 1 or above so the view never asks for page 0 or a negative page. */
export function clampPage(page: number): number {
  return Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1;
}

/** Keeps a requested page size between 1 and the server maximum instead of trusting the caller. */
export function clampPageSize(pageSize: number): number {
  if (!Number.isFinite(pageSize)) {
    return DEFAULT_PAGE_SIZE;
  }

  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(pageSize)));
}
