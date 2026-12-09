import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  DEFAULT_PAGE_SIZE,
  RecordHistory,
  clampPage,
  clampPageSize,
} from './record-history.models';

/**
 * The two record-history reads (FR-REC-01, FR-REC-02, FR-REC-07).
 *
 * The doctor read goes to the appointment-scoped endpoint, so the active access grant is re-checked in the database on
 * every request and a refused grant answers 403. The patient read takes no identifier: the server resolves the patient
 * from the token. Both reads are audited by the server (ADR-0004).
 */
@Injectable({ providedIn: 'root' })
export class RecordHistoryService {
  private readonly http = inject(HttpClient);

  /** Reads the record of the patient the active grant points at. The appointment comes from the route. */
  getForAppointment(
    appointmentId: number,
    page: number,
    reportPage: number,
    pageSize: number = DEFAULT_PAGE_SIZE,
    reportPageSize: number = DEFAULT_PAGE_SIZE,
  ): Observable<RecordHistory> {
    return this.http.get<RecordHistory>(`/api/appointments/${appointmentId}/history`, {
      params: this.buildParams(page, reportPage, pageSize, reportPageSize),
    });
  }

  /** Reads the authenticated patient's own record. No grant is required, and no patient identifier is sent. */
  getForPatient(
    page: number,
    reportPage: number,
    pageSize: number = DEFAULT_PAGE_SIZE,
    reportPageSize: number = DEFAULT_PAGE_SIZE,
  ): Observable<RecordHistory> {
    return this.http.get<RecordHistory>('/api/me/history', {
      params: this.buildParams(page, reportPage, pageSize, reportPageSize),
    });
  }

  private buildParams(
    page: number,
    reportPage: number,
    pageSize: number,
    reportPageSize: number,
  ): HttpParams {
    return new HttpParams()
      .set('page', clampPage(page))
      .set('pageSize', clampPageSize(pageSize))
      .set('reportPage', clampPage(reportPage))
      .set('reportPageSize', clampPageSize(reportPageSize));
  }
}
