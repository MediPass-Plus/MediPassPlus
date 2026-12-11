# Frontend guide

The Angular app lives in `frontend/`. It is a standalone, zoneless Angular 22 application. This guide is the F1 /
MP-56 and F2 / MP-57 handoff: how to add a page or a service without duplicating the shell, the API plumbing or the
session.

## Run it

1. Start the API with the `http` profile (`http://localhost:5114`). Apply migrations and seed the local database
   if the Clinics table is empty.
2. In `frontend/`:

   ```powershell
   npm ci
   npm start
   ```

3. Open `http://localhost:4200`. The footer shows `API connected` when the shell reaches
   `GET /api/clinics?page=1&pageSize=1`.

The development origin mechanism is the environment base URL plus the API's CORS policy. There is no dev-server
proxy. `Cors:AllowedOrigins` in `src/MediPassPlus.Api/appsettings.json` must contain `http://localhost:4200`; if the
port changes, add the new origin or the browser blocks the request.

## API origin and ApiService

`environment.apiBaseUrl` is the only place the API origin is set:

- `src/environments/environment.ts` -> `http://localhost:5114` for `npm start`.
- `src/environments/environment.production.ts` -> `''` (same-origin) by default.

`ApiService` (`src/app/core/api.service.ts`) prefixes `/api` and exposes `get`, `getBlob`, `post`, `put` and
`delete`. Feature services inject it; they do not inject `HttpClient` for a URL that belongs to the API, and they
never hard-code an origin.

```ts
@Injectable({ providedIn: 'root' })
export class ExampleService {
  private readonly api = inject(ApiService);

  list(page = 1, pageSize = 20): Observable<PagedResult<Example>> {
    return this.api.get<PagedResult<Example>>('/examples', {
      params: new HttpParams({ fromObject: { page, pageSize } }),
    });
  }
}
```

`ApiService.url('/examples')` returns `http://localhost:5114/api/examples` in development and `/api/examples` in a
production build.

## Errors and ProblemDetails

`errorInterceptor` (`src/app/core/error.interceptor.ts`) catches every failed API response, reads the shared
`ProblemDetails` body (ADR-0010), and shows one toast. It rethrows the original `HttpErrorResponse`, so a form can
still render field errors from `error.error.errors` or call `ApiService.toProblemDetails(error)`.

- A `429` reads the exposed `Retry-After` header and tells the user how long to wait (MP-51).
- A network failure (`status === 0`) says the API is unreachable.
- A background check, or a screen that renders its own inline error, marks the request silent:
  `this.api.get('/status', { context: silentContext() })`.
- The toast region is rendered once by `App`; do not add another `app-toast-host`.
- Never put medical content, tokens, codes, passwords or request bodies in a toast or a log (FR-PRV-08).

## Add a page

1. Create a standalone component under `src/app/<area>/`.
2. Add a lazy route in `src/app/app.routes.ts`:

   ```ts
   {
     path: 'patient/example',
     loadComponent: () => import('./patient/example').then((m) => m.Example),
     canActivate: [patientGuard],
     title: 'Example - MediPass+',
   }
   ```

   Pick the guard for the area (`patientGuard`, `doctorGuard`, `staffGuard`, `adminGuard`) or `authGuard` for a
   screen any signed-in role may open. A public screen needs no guard.

3. Add a nav link in `src/app/app.html` only if the page is a top-level area.
4. Use the shared classes (`mp-page-header`, `mp-card`, `mp-button`, `mp-field`, `mp-alert`, ...) and the tokens in
   `src/styles/`; do not introduce new colors or spacing values.
5. Use `app-loading-spinner`, `app-empty-state` and `app-confirmation-dialog` instead of copying those states.
6. Add a smoke spec that renders the component and settles with `await fixture.whenStable()`.

## Sessions, auth and guards (F2 / MP-57)

The token pair is kept in `sessionStorage` by `AuthSession` (`src/app/auth/auth-session.ts`). The trade-off, the
rejected alternatives and the future httpOnly-cookie direction are recorded in ADR-0017. Never read or write a token
key outside `AuthSession`, and never put a token in `localStorage`, a URL, a toast or a log (FR-PRV-08).

`AuthService` owns the account calls: login, Patient registration, refresh, logout, profile, profile update and
change-password. It uses `ApiService`; do not inject `HttpClient` for these routes.

Routes and guards (`src/app/auth/auth.guard.ts`):

- `authGuard` protects `/profile`; a signed-out visitor goes to `/login?returnUrl=...`.
- `patientGuard`, `doctorGuard`, `staffGuard` and `adminGuard` protect the four areas and send a signed-in account to
  its own landing route (`landingRoute` in `auth-routes.ts`) when it opens another role's area.
- `guestGuard` keeps a signed-in account away from `/login` and `/register`.

An expired access token still counts as signed in: the first API call refreshes it. Only a session with no token at
all is sent to login by a guard.

Interceptor order (`src/app/app.config.ts`):

```ts
provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
```

Interceptors are ordered outermost first. Keep `errorInterceptor` first so the auth interceptor sees a `401` and
refreshes before the failure reaches the toast. The auth interceptor is the only place that attaches
`Authorization: Bearer <access token>` to API URLs. It refreshes once on `401` through `AuthRefreshCoordinator`,
retries the original request with the new token, and on refusal clears the session and navigates to
`/login?returnUrl=...&expired=1`. Sign-in, register, refresh and logout carry `SKIP_AUTH_REFRESH`; account screens
carry `SILENT_REQUEST` and render their own errors.

Screens:

- `/login` signs any role in and opens `returnUrl` or the role's landing screen.
- `/register` creates a Patient only; the role is not a form field and the API refuses any other value.
- `/profile` edits the caller's name and phone number and changes the password. A password change revokes every
  refresh token of the account, so the page clears the local session and returns to login with a notice.

The auth specs cover the session, service, interceptor (token attach, single-flight refresh, retry, refusal
redirect), the guards and the three screens.

## Records and reports (MP-64)

- `/patient` renders `PatientRecordsScreen`: the F8 `RecordHistoryView` on `GET api/me/history` plus the F9
  `ReportUploadView`.
- `/doctor` and `/doctor/visits/:appointmentId` render `VisitRecordsScreen`. The bare route asks for the appointment
  id; the parameterised route reads `GET api/appointments/{id}/history` under the visit's active grant.

The history list owns the paged report rows and the `ReportMetadata` shape; `report.models.ts` re-exports it, so never
create a second copy. View and Download go through the root `ReportAccessService`: one blob URL at a time, the blank
tab is opened inside the click, and the saved name is derived from the validated media type. Never address a report by
a storage path or a public URL (ADR-0015). A successful upload refreshes the history, and every refusal is rendered on
the row or the form, so both record services send `SILENT_REQUEST`.

## Paging

The API pages list endpoints with `page` and `pageSize`: default 20, maximum 50 (NFR-PRF-04). Validate the values on
the server; the client should not send a size above 50. The one documented exception is the doctor's daily schedule,
which returns one bounded clinic-local day.

## Tests and build

```powershell
$env:CI='true'
npm test
Remove-Item Env:CI
npm run build
```

The unit tests use Vitest + jsdom. Settle rendering with `await fixture.whenStable()`, not `detectChanges()`. Angular
22's `@angular/build:unit-test` builder in this repository has no usable `--watch` flag; `CI=true` makes the run
single-shot. To run one area, add `--include src/app/auth`; to run by test name, add `--filter "AuthSession"`.

## Adding a package

F1 added no package. Do not add one without approval; the project keeps the frontend on Angular's built-ins and the
shared tokens.
