import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../core/api.service';
import { silentContext } from '../core/silent-request';
import { ReportMetadata } from './report.models';

/**
 * The report upload and download calls (FR-REC-05, FR-REC-08).
 *
 * Upload posts the file as a multipart part named `file` to the record-scoped endpoint; the server derives the caller,
 * the patient and the grant, and rejects a file that is too large or whose bytes do not match the declared type. The
 * download is streamed as a blob so the view can open it or save it without ever knowing a storage path or a public
 * URL (FR-PRV-05, ADR-0015). Both calls go through `ApiService`, so the configured origin and the Bearer/refresh
 * interceptor from F1/F2 apply (`environment.apiBaseUrl`, ADR-0017).
 */
@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly api = inject(ApiService);

  /** Uploads one file to the record. The Content-Type header is left to the browser so the multipart boundary is set. */
  upload(recordId: string, file: File): Observable<ReportMetadata> {
    const body = new FormData();
    body.append('file', file, file.name);

    return this.api.post<ReportMetadata>(`/records/${recordId}/reports`, body, {
      context: silentContext(),
    });
  }

  /** Downloads a report through the checked endpoint; a refusal is a `ProblemDetails` body on an error status. */
  download(reportId: string): Observable<Blob> {
    return this.api.getBlob(`/reports/${reportId}`, { context: silentContext() });
  }
}
