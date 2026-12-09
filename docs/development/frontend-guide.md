# Frontend guide

The Angular app lives in `frontend/`. It is a standalone, zoneless Angular 22 application. This guide is the F1 /
MP-56 handoff: how to add a page or a service without duplicating the shell or the API plumbing.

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
     title: 'Example - MediPass+',
   }
   ```

3. Add a nav link in `src/app/app.html` only if the page is a top-level area.
4. Use the shared classes (`mp-page-header`, `mp-card`, `mp-button`, `mp-field`, `mp-alert`, ...) and the tokens in
   `src/styles/`; do not introduce new colors or spacing values.
5. Use `app-loading-spinner`, `app-empty-state` and `app-confirmation-dialog` instead of copying those states.
6. Add a smoke spec that renders the component and settles with `await fixture.whenStable()`.

## Auth header contract (F2 / MP-57)

F1 registers `provideHttpClient(withInterceptors([errorInterceptor]))`. F2 adds its auth interceptor after it in
`src/app/app.config.ts`:

```ts
provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
```

Interceptors are ordered outermost first: the first entry wraps the rest, and a response error reaches the last
entry first. Keep `errorInterceptor` first so the auth interceptor sees a `401` and refreshes before the failure
reaches the toast. The auth interceptor is the only place that attaches `Authorization: Bearer <access token>` to
`/api` requests. It refreshes once on `401` and retries the original request; when the refresh fails it redirects to
`/login` and rethrows, so the outer error interceptor shows the final message and a successful refresh shows none.

F2 also owns the login/register pages, the four role guards and the session-expiry redirect. Until F2 lands, the
shell is anonymous and the protected endpoints will answer `401`.

## Paging

The API pages list endpoints with `page` and `pageSize`: default 20, maximum 50 (NFR-PRF-04). Validate the values on
the server; the client should not send a size above 50. The one documented exception is the doctor's daily schedule,
which returns one bounded clinic-local day.

## Tests and build

```powershell
npm test -- --watch=false
npm run build
```

The unit tests use Vitest + jsdom. Settle rendering with `await fixture.whenStable()`, not `detectChanges()`. `ng
test` accepts only Angular builder flags; Vitest flags such as `--pool` are refused.

## Adding a package

F1 added no package. Do not add one without approval; the project keeps the frontend on Angular's built-ins and the
shared tokens.
