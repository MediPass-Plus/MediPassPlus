import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { ProblemDetails, parseProblemDetails, retryAfterSeconds } from './problem-details';

/** The request options the shared API service forwards to `HttpClient`. */
export interface ApiOptions {
  params?: HttpParams;
  context?: HttpContext;
}

/**
 * The single browser-to-API path (MP-56).
 *
 * `environment.apiBaseUrl` is the only place the API origin is configured; the development value points at
 * http://localhost:5114 and the API's CORS policy names the Angular origin. Feature services call these methods
 * instead of hard-coding an origin, so a deployment changes one environment file and no screen.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  /** The configured API origin, without a trailing slash. */
  readonly baseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  get<T>(path: string, options: ApiOptions = {}): Observable<T> {
    return this.http.get<T>(this.url(path), options);
  }

  getBlob(path: string, options: ApiOptions = {}): Observable<Blob> {
    return this.http.get(this.url(path), { ...options, responseType: 'blob' as const });
  }

  post<T>(path: string, body: unknown, options: ApiOptions = {}): Observable<T> {
    return this.http.post<T>(this.url(path), body, options);
  }

  put<T>(path: string, body: unknown, options: ApiOptions = {}): Observable<T> {
    return this.http.put<T>(this.url(path), body, options);
  }

  delete<T>(path: string, options: ApiOptions = {}): Observable<T> {
    return this.http.delete<T>(this.url(path), options);
  }

  /** The absolute URL for an API path such as `/clinics`. */
  url(path: string): string {
    const normalized = path.startsWith('/') ? path : `/${path}`;

    return `${this.baseUrl}/api${normalized}`;
  }

  /** Reads the shared ProblemDetails envelope from a failed response (ADR-0010). */
  toProblemDetails(error: unknown): ProblemDetails | null {
    return parseProblemDetails(error);
  }

  /** The server's Retry-After delay in seconds, when the response carries it (MP-51). */
  retryAfterSeconds(error: unknown): number | null {
    return retryAfterSeconds(error);
  }
}
