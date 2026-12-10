import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';

import { parseProblemDetails, problemMessage, retryAfterSeconds } from './problem-details';

describe('ProblemDetails', () => {
  it('reads the shared envelope', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
        title: 'One or more validation errors occurred.',
        status: 400,
        detail: 'The request is not valid.',
        instance: '/api/test',
        errors: { page: ['The page must be at least 1.'] },
      },
    });

    expect(parseProblemDetails(error)).toEqual({
      type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
      title: 'One or more validation errors occurred.',
      status: 400,
      detail: 'The request is not valid.',
      instance: '/api/test',
      errors: { page: ['The page must be at least 1.'] },
    });
  });

  it('rejects a body that is not ProblemDetails', () => {
    expect(parseProblemDetails(new HttpErrorResponse({ status: 500, error: 'boom' }))).toBeNull();
    expect(parseProblemDetails(new Error('boom'))).toBeNull();
  });

  it('prefers detail, then the first validation error, then title, then the fallback', () => {
    expect(problemMessage({ detail: 'Specific.' }, 'Fallback')).toBe('Specific.');
    expect(problemMessage({ errors: { email: ['Enter a valid email.'] } }, 'Fallback')).toBe(
      'Enter a valid email.',
    );
    expect(problemMessage({ title: 'Bad request' }, 'Fallback')).toBe('Bad request');
    expect(problemMessage(null, 'Fallback')).toBe('Fallback');
  });

  it('reads Retry-After as seconds or as an HTTP date', () => {
    const seconds = new HttpErrorResponse({
      status: 429,
      headers: new HttpHeaders({ 'Retry-After': '30' }),
    });
    const httpDate = new HttpErrorResponse({
      status: 429,
      headers: new HttpHeaders({
        'Retry-After': new Date(Date.now() + 30_000).toUTCString(),
      }),
    });

    expect(retryAfterSeconds(seconds)).toBe(30);
    expect(retryAfterSeconds(httpDate)).toBeGreaterThanOrEqual(29);
    expect(retryAfterSeconds(httpDate)).toBeLessThanOrEqual(31);
    expect(retryAfterSeconds(new HttpErrorResponse({ status: 429 }))).toBeNull();
  });
});
