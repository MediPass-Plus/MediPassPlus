import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ReportMetadata } from './report.models';

/**
 * The report upload and download calls (FR-REC-05, FR-REC-08).
 *
 * Upload posts the file as a multipart part named `file` to the record-scoped endpoint; the server derives the caller,
 * the patient and the grant, and rejects a file that is too large or whose bytes do not match the declared type. The
 * download is streamed as a blob so the view can open it or save it without ever knowing a storage path or a public
 * URL (FR-PRV-05, ADR-0015).
 */
@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly http = inject(HttpClient);

  /** Uploads one file to the record. The Content-Type header is left to the browser so the multipart boundary is set. */
  upload(recordId: string, file: File): Observable<ReportMetadata> {
    const body = new FormData();
    body.append('file', file, file.name);

    return this.http.post<ReportMetadata>(`/api/records/${recordId}/reports`, body);
  }

  /** Downloads a report through the checked endpoint; a refusal is a `ProblemDetails` body on an error status. */
  download(reportId: string): Observable<Blob> {
    return this.http.get(`/api/reports/${reportId}`, { responseType: 'blob' });
  }
}
