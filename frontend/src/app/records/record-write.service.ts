import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  CreateDiagnosisRequest,
  CreateDiagnosisResponse,
  CreatePrescriptionRequest,
  CreatePrescriptionResponse,
} from './record-write.models';

/**
 * The doctor record-write calls (FR-REC-03, FR-REC-04).
 *
 * Both requests go to the protected endpoints, so the caller is authenticated by the bearer token the API expects.
 * The server re-checks the active access grant in the database on every request and ignores any caller-supplied
 * appointment or patient identifier for the prescription path (ADR-0005, NFR-SEC-10); this service never sends one.
 */
@Injectable({ providedIn: 'root' })
export class RecordWriteService {
  private readonly http = inject(HttpClient);

  /** Records one diagnosis for the appointment. The body carries the plaintext text only. */
  createDiagnosis(
    appointmentId: number,
    request: CreateDiagnosisRequest,
  ): Observable<CreateDiagnosisResponse> {
    return this.http.post<CreateDiagnosisResponse>(
      `/api/appointments/${appointmentId}/diagnoses`,
      request,
    );
  }

  /** Adds one prescription to an existing diagnosis. The diagnosis id selects the visit and the patient on the server. */
  createPrescription(
    diagnosisId: string,
    request: CreatePrescriptionRequest,
  ): Observable<CreatePrescriptionResponse> {
    return this.http.post<CreatePrescriptionResponse>(
      `/api/diagnoses/${diagnosisId}/prescriptions`,
      request,
    );
  }
}
