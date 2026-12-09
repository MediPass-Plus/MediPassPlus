import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { ToastKind, ToastService } from '../shared/toast.service';
import { parseProblemDetails, problemMessage, retryAfterSeconds } from './problem-details';
import { SILENT_REQUEST } from './silent-request';

/**
 * Turns a failed API call into one user-friendly toast and rethrows the original error so the caller can
 * still render inline field errors or its own empty state (MP-56, ADR-0010).
 *
 * Background checks and account forms mark their request with `SILENT_REQUEST`, because they render their own
 * refusal. A 401 that reaches this interceptor has already failed the auth interceptor's one refresh attempt, so the
 * generic session message is the honest one (MP-57).
 */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.context.get(SILENT_REQUEST)) {
    return next(request);
  }

  const toast = inject(ToastService);

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        const details = parseProblemDetails(error);
        const retryAfter = retryAfterSeconds(error);

        toast.show(
          messageFor(error, details, retryAfter),
          kindFor(error),
          retryAfter === null ? 6000 : 9000,
        );
      }

      return throwError(() => error);
    }),
  );
};

function messageFor(
  error: HttpErrorResponse,
  details: ReturnType<typeof parseProblemDetails>,
  retryAfter: number | null,
): string {
  if (error.status === 0) {
    return 'Cannot reach the API. Check that the API is running and try again.';
  }

  if (error.status === 429 && retryAfter !== null) {
    return `Too many attempts. Try again in ${retryAfter} ${retryAfter === 1 ? 'second' : 'seconds'}.`;
  }

  if (error.status === 401) {
    return 'Your session is not active. Sign in again.';
  }

  if (details !== null) {
    return problemMessage(details, fallbackFor(error.status));
  }

  return fallbackFor(error.status);
}

function fallbackFor(status: number): string {
  switch (status) {
    case 400:
      return 'The request could not be completed. Check the form and try again.';
    case 403:
      return 'You do not have access to this action.';
    case 404:
      return 'The requested item was not found.';
    case 409:
      return 'The item changed while you were working. Refresh and try again.';
    case 413:
      return 'The file is too large.';
    case 415:
      return 'The file type is not accepted.';
    case 429:
      return 'Too many attempts. Wait a moment and try again.';
    case 500:
    case 502:
    case 503:
    case 504:
      return 'The service is temporarily unavailable. Try again shortly.';
    default:
      return 'Something went wrong. Try again.';
  }
}

function kindFor(error: HttpErrorResponse): ToastKind {
  return error.status === 429 ? 'warning' : 'danger';
}
