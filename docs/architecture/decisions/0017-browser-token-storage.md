# ADR-0017: Browser token storage and refresh behaviour

- **Status:** **Accepted** (2026-12-10). Approved with the MP-57 plan by the project lead, who reviews every
  frontend PR.
- **Date:** 2026-12-10
- **Affects:** `frontend/src/app/auth/`, every frontend screen that calls an authorized endpoint, the F2 / MP-57 PR,
  and the client half of ADR-0003 decision 4

## Context

MP-31 and ADR-0003 decision 4 settled the server side of the session: a 15-minute signed JWT access token and a
single-use, rotating refresh token that the API stores only as a SHA-256 hash. `POST api/Auth/login` and
`POST api/Auth/refresh` return both values in the JSON body. The API has no httpOnly cookie endpoint, so the browser
has to keep the pair somewhere and attach the access token itself.

The ticket (MP-57) requires login, refresh and logout to work from the UI, and explicitly says token storage is an
open decision that must be confirmed. The threat to weigh is XSS: any script that runs in the origin can read
whatever storage the application uses. No browser storage is safe against XSS; the choice is about lifetime and
exposure, not about making a stolen token harmless.

The alternatives:

- **`localStorage`** survives a tab close, so a token left on a shared or lost machine stays usable for up to the
  refresh-token lifetime (7 days, capped at 30 days per session). Rejected.
- **In-memory only** removes the on-disk copy, but the refresh token still has to survive a page reload or every
  reload signs the user out; the ticket asks for a working refresh flow. Rejected as the sole store.
- **httpOnly, Secure, SameSite cookie** would keep both tokens away from JavaScript and is the preferred design once
  the API exposes a cookie-based refresh endpoint. It does not exist today, and MP-57 must not invent a new API
  contract. Recorded as the future direction.

## Decision

1. The access token and the refresh token live in **`sessionStorage`**, under the namespaced keys
   `medipass.accessToken`, `medipass.refreshToken`, `medipass.accessTokenExpiresAt` and `medipass.roles`.
   `localStorage` is never used for a token. Closing the tab therefore ends the client session; the server-side
   refresh token remains valid until it expires or is revoked, which is accepted and does not extend the browser
   session.
2. `AuthSession` is the only component that reads or writes those keys. It keeps the same values in Angular signals
   so the shell and guards update without a storage event; a blocked or full storage falls back to the in-memory
   signals for the tab instead of failing the app.
3. The auth interceptor attaches `Authorization: Bearer <access token>` only to requests whose URL starts with
   `environment.apiBaseUrl`. The refresh token is never attached to a normal API request and is sent only to
   `POST api/Auth/refresh` and `POST api/Auth/logout`.
4. A `401` from an API request triggers **one** refresh. The retry uses the new access token. Every request that
   expires at the same moment shares the in-flight refresh (`AuthRefreshCoordinator`), because presenting an
   already-rotated refresh token makes the API treat it as a leak and revoke every session of the account.
5. When the refresh is refused, the interceptor clears the session and navigates to `/login` with the attempted URL
   as `returnUrl` and `expired=1`. The login screen explains the expiry and returns to that URL after a successful
   sign-in. A page therefore never stays half-rendered on a dead session.
6. Sign-in, registration, refresh and logout are marked `SKIP_AUTH_REFRESH`; their own `401` is the answer, not a
   reason to refresh again. Account screens mark their requests silent and render the refusal inline instead of
   relying on the global toast.
7. A successful password change revokes every live refresh token of the account on the server. The profile screen
   clears the local pair immediately and returns to login with a notice, so the tab cannot keep a session that can
   never refresh.
8. No token, password, code or medical value is written to a log, a toast or a URL. The `returnUrl` carries a route
   only.
9. If the API later adds an httpOnly refresh cookie, a new ADR supersedes this one: the refresh token moves to the
   cookie, the access token may stay in memory, and this document is not edited in place.

## Consequences

- An XSS defect in the Angular origin can read both tokens for as long as the tab is open. The server mitigations
  still apply: short access-token lifetime, single-use rotation, replay detection, revocation on password change and
  deactivation, and the two-hour grant cap on medical access.
- The session does not follow the user into a new tab or survive a browser restart. That is the intended trade-off
  and it is visible in the UI: a new tab starts signed out.
- Refresh must remain single-flight. A future feature that calls `POST api/Auth/refresh` directly would bypass the
  coordinator and must not be added.
- The storage keys are an internal contract. A rename requires clearing old keys on startup or a migration in
  `AuthSession`.

## Review checklist

- No `localStorage` read or write of a token; the only keys are the four `medipass.*` names in `AuthSession`.
- The auth interceptor skips non-API URLs and the four `SKIP_AUTH_REFRESH` calls.
- A concurrent-expiry test proves one refresh request, not two.
- A refused refresh clears the session and lands on `/login` with `expired=1`.
- No token appears in a spec snapshot, a toast string or a log line.
