/**
 * The contracts of the doctor record-write endpoints, and the rules the form enforces before the server validates the
 * same rules again (FR-REC-03, FR-REC-04).
 *
 * The server encrypts every clinical field before it stores it, and the write responses carry identifiers and the
 * server timestamp only: ciphertext never travels back to the browser (ADR-0005). The form therefore shows the text the
 * doctor typed in this session, never a server-returned "description".
 */

/** Mirrors `CreateDiagnosisRequestValidator.DescriptionMaxLength`. */
export const DIAGNOSIS_DESCRIPTION_MAX_LENGTH = 4000;

/** Mirrors `CreatePrescriptionRequestValidator.MedicineNameMaxLength`. */
export const MEDICINE_NAME_MAX_LENGTH = 200;

/** Mirrors `CreatePrescriptionRequestValidator.DosageMaxLength`. */
export const DOSAGE_MAX_LENGTH = 200;

/** Mirrors `CreatePrescriptionRequestValidator.NotesMaxLength`. */
export const NOTES_MAX_LENGTH = 1000;

/** The body of `POST /api/appointments/{appointmentId}/diagnoses`. */
export interface CreateDiagnosisRequest {
  description: string;
}

/** The 201 body of the diagnosis endpoint: identifiers and the server timestamp only (ADR-0005). */
export interface CreateDiagnosisResponse {
  id: string;
  appointmentId: number;
  diagnosedAtUtc: string;
}

/** The body of `POST /api/diagnoses/{diagnosisId}/prescriptions`. */
export interface CreatePrescriptionRequest {
  medicineName: string;
  dosage: string;
  notes?: string | null;
}

/** The 201 body of the prescription endpoint: identifiers only (ADR-0005). */
export interface CreatePrescriptionResponse {
  id: string;
  diagnosisId: string;
}

/** One prescription as a record history response renders it, after the server decrypted it for an authorized caller. */
export interface PrescriptionHistoryItem {
  id: string;
  medicineName: string;
  dosage: string;
  notes: string | null;
}

/** One diagnosis with its prescriptions, newest first, as the record history endpoints return it. */
export interface DiagnosisHistoryItem {
  id: string;
  appointmentId: number;
  description: string;
  diagnosedAtUtc: string;
  prescriptions: PrescriptionHistoryItem[];
}

/** The appointment status names the API serialises (`AppointmentStatus.ToString()`). */
export type AppointmentStatus = 'Booked' | 'CheckedIn' | 'InVisit' | 'Completed' | 'Cancelled';

/** The derived grant status names the access-state endpoint returns. */
export type AccessGrantStatus = 'Active' | 'Ended' | 'Expired';

/**
 * Whether the record form may write right now.
 *
 * This mirrors the server, which re-checks the active grant in the database on every request
 * (`RequireActiveGrant` + `DiagnosisWriteService`) and accepts a write only while the appointment is `InVisit`, or
 * `Completed` while the post-completion grace window keeps the grant alive (FR-REC-03, FR-REC-04, FR-ACS-07).
 * The browser check only prevents a pointless request; it is never proof of access (NFR-SEC-10).
 */
export function isRecordWritable(
  grantStatus: AccessGrantStatus | null,
  appointmentStatus: AppointmentStatus | null,
): boolean {
  return (
    grantStatus === 'Active' &&
    (appointmentStatus === 'InVisit' || appointmentStatus === 'Completed')
  );
}
