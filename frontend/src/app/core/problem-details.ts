import { HttpErrorResponse } from '@angular/common/http';

/** The shared error envelope the API returns (ADR-0010). */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
}

/**
 * Reads a ProblemDetails body from a failed HTTP response.
 *
 * A body that is not an object, or that carries none of the known fields, is not treated as ProblemDetails.
 * The API never puts medical content in an error body (FR-PRV-08), so the parsed values are safe to show.
 */
export function parseProblemDetails(error: unknown): ProblemDetails | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }

  const body: unknown = error.error;

  if (body === null || typeof body !== 'object') {
    return null;
  }

  const source = body as Record<string, unknown>;
  const details: ProblemDetails = {};

  const type = stringValue(source['type']);
  const title = stringValue(source['title']);
  const detail = stringValue(source['detail']);
  const instance = stringValue(source['instance']);
  const status = numberValue(source['status']);
  const errors = errorBag(source['errors']);

  if (type !== undefined) {
    details.type = type;
  }

  if (title !== undefined) {
    details.title = title;
  }

  if (detail !== undefined) {
    details.detail = detail;
  }

  if (instance !== undefined) {
    details.instance = instance;
  }

  if (status !== undefined) {
    details.status = status;
  }

  if (errors !== undefined) {
    details.errors = errors;
  }

  return Object.keys(details).length > 0 ? details : null;
}

/**
 * The most useful user-facing line from a ProblemDetails body. A specific `detail` wins, then the first
 * validation error, then `title`, then the supplied fallback.
 */
export function problemMessage(details: ProblemDetails | null, fallback: string): string {
  if (details?.detail) {
    return details.detail;
  }

  if (details?.errors) {
    for (const messages of Object.values(details.errors)) {
      const first = messages.find((message) => message.trim().length > 0);

      if (first) {
        return first;
      }
    }
  }

  if (details?.title) {
    return details.title;
  }

  return fallback;
}

/**
 * The server's `Retry-After` delay in seconds, or null when the header is absent or unreadable.
 *
 * The API exposes this header to the Angular origin through CORS (MP-51), so a `429` can back off for exactly
 * the reported delay instead of retrying immediately.
 */
export function retryAfterSeconds(error: unknown): number | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }

  const value = error.headers.get('Retry-After');

  if (value === null || value.trim().length === 0) {
    return null;
  }

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds);
  }

  const date = Date.parse(value);

  if (Number.isNaN(date)) {
    return null;
  }

  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function errorBag(value: unknown): Record<string, string[]> | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const result: Record<string, string[]> = {};

  for (const [field, messages] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(messages)) {
      continue;
    }

    const strings = messages.filter(
      (message): message is string => typeof message === 'string' && message.trim().length > 0,
    );

    if (strings.length > 0) {
      result[field] = strings;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}
