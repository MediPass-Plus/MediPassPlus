# Docker Compose demo stack

This is the one-command local demo: SQL Server, a one-shot migration runner and the API. It is a
**Development** profile, not a production deployment. It exists so a reviewer can start the backend
without installing SQL Server or remembering the migration order.

The frontend is not part of this stack. Run it separately with `npm start`; its origin is the
`FRONTEND_ORIGIN` value in `.env` (default `http://localhost:4200`).

## What runs

| Service | Image / build | Purpose | Published port |
|---|---|---|---|
| `sqlserver` | `mcr.microsoft.com/mssql/server:2022-latest` | The database. The SA password comes from `.env`. | None |
| `migrate` | `Dockerfile.migrate` | Applies every EF Core migration once, then exits `0`. | None |
| `api` | `Dockerfile` | The ASP.NET Core API, running as the non-root `app` user. | `${API_PORT:-5114}` → `8080` |

The API waits for SQL Server to be healthy and for `migrate` to complete successfully. A failed
migration stops the API from starting; it never runs against a half-migrated database.

```
host :5114 ──► api:8080 ──► sqlserver:1433
                    ▲
                    └── migrate (one shot, exits 0)
```

The same topology is drawn in
[`Diagrams/MediPass_Docker_Topology.png`](../../Diagrams/MediPass_Docker_Topology.png).

### Scope of this page against D4

This repository is the source of truth for the stack: `docker-compose.yml`, this page and the
topology diagram (generated from `Diagrams/src/render_docker_topology.ps1`). The D4 design
deliverable, `Documentations/MediPass+_System_Analysis_and_Design.docx`, is **not tracked in this
repository** and is not in this branch, so no change here can update it.

If D4 is refreshed, its deployment section needs four corrections that the document still lacks:

- the one-shot `migrate` service, the three named volumes and the host port `${API_PORT:-5114}`
  mapped to container port `8080`;
- the Swagger JSON route `/swagger/v1/swagger.json`, not `/openapi/v1.json`;
- the current migration count, 13 in `src/MediPassPlus.Infrastructure/Migrations/`, not 7;
- the class diagram's user model per ADR-0003: no inheritance, `Doctor`/`ClinicStaff`/`Admin` are
  1:1 profile rows.

## First run

Prerequisites: Docker Desktop with the WSL 2 backend (or Docker Engine + Compose v2), about 4 GB of
memory available to Docker, and port `5114` free.

```powershell
# 1. Generate .env with a SQL password, a JWT key, an HMAC key and a demo password.
powershell -NoProfile -File scripts/init-docker-env.ps1

# 2. Build and start the three services.
docker compose up --build

# 3. In a second terminal, wait until the API is healthy.
docker compose ps
```

Open:

- Swagger UI: `http://localhost:5114/swagger`
- Health: `http://localhost:5114/health` — `200` when the API and database are healthy, `503` otherwise
- QR camera helper (Development only): `http://localhost:5114/visit-access-tool.html`

If port `5114` is taken, set `API_PORT=5115` in `.env` and use `http://localhost:5115`.

### Demo accounts

The Development seeder creates these synthetic accounts (all at `@demo.medipass.test`):

| Role | Email |
|---|---|
| Patient | `patient@demo.medipass.test` |
| Doctor | `doctor1@demo.medipass.test` |
| Doctor | `doctor2@demo.medipass.test` |
| Staff | `staff@demo.medipass.test` |
| Admin | `admin@demo.medipass.test` |

The password is the `DEMO_PASSWORD` value in `.env`. It is not printed by the script and it is not
committed. If `DEMO_PASSWORD` is empty, the seeder logs a warning and creates no demo accounts.

## Startup order

1. SQL Server starts and answers `SELECT 1` through its health check.
2. `migrate` runs `dotnet ef database update` against the empty database, applies every migration and
   exits `0`.
3. The API starts, seeds the four Identity roles, then runs the demo seeder because
   `ASPNETCORE_ENVIRONMENT=Development`.
4. The API health check reaches `/health`; Compose marks the service healthy.

`migrate` is safe to run again: EF records applied migrations in `__EFMigrationsHistory`, so the
second run is a no-op. The application itself still never calls `Database.Migrate()` or
`EnsureCreated()` (AGENTS.md section 4).

## Secrets

`.env` is ignored by Git. `.env.example` contains empty placeholders, so a copied file fails fast
instead of starting with a known key.

| Variable | Used by | Purpose |
|---|---|---|
| `MSSQL_SA_PASSWORD` | `sqlserver`, `migrate`, `api` | SQL Server SA password and the connection string |
| `JWT_SECRET_KEY` | `migrate`, `api` | HMAC-SHA256 access-token signing key |
| `ACCESS_CODE_HMAC_KEY` | `migrate`, `api` | HMAC key for the six-digit fallback code |
| `DEMO_PASSWORD` | `api` | Password for the synthetic demo accounts |
| `API_PORT` | Compose | Host port for the API; the container always listens on `8080` |
| `FRONTEND_ORIGIN` | `api` | The single CORS origin allowed for the Angular dev server |

No secret is copied into either image. The API reads them as environment variables at run time.
`docker compose config` resolves the variables and prints them; treat its output as secret and do
not paste it into a document, a chat or a recording.

For a real deployment, use the platform's secret store and a Production configuration, not `.env`.
The three secrets and the Data Protection ring are documented in
[`deployment-keys.md`](deployment-keys.md).

## Volumes and backup

| Volume | Container path | What it holds | If it is lost |
|---|---|---|---|
| `mssql-data` | `/var/opt/mssql` | The database files | All data is gone |
| `medipass-keys` | `/var/medipass/keys` | The Data Protection key ring | Existing diagnosis ciphertext is unreadable |
| `medipass-reports` | `/var/medipass/reports` | Uploaded report files | Report rows point at missing files |

The database and the key ring are one recovery unit. Back them up together; a restored database
without its ring yields ciphertext nobody can read (ADR-0007, ADR-0015).

`docker compose down -v` deletes all three volumes. Use it only when you intend to reset the demo.
The next `up` recreates the database, re-applies migrations and seeds fresh demo data.

## Common commands

```powershell
docker compose ps                         # service states and health
docker compose logs -f api                # follow the API log
docker compose logs migrate               # see the migration result
docker compose restart api                # restart without re-running migrations
docker compose up --build -d              # rebuild after a code change
docker compose down                        # stop and remove containers, keep volumes
docker compose down -v                     # stop and remove containers and volumes
docker compose run --rm migrate            # apply migrations manually (idempotent)
docker compose exec sqlserver bash         # inspect the database container
```

The migration runner is a separate service on purpose. If you add a migration, rebuild and run it:

```powershell
docker compose build migrate
docker compose run --rm migrate
docker compose up -d api
```

## Health behaviour

`/health` is anonymous and reports only statuses. It is healthy only when the API is up and the
database is reachable.

```powershell
docker compose stop sqlserver
curl.exe -i http://localhost:5114/health   # 503
docker compose start sqlserver
curl.exe -i http://localhost:5114/health   # 200 again
```

The API container's `HEALTHCHECK` and the Compose health check both use this endpoint. A container
that reports healthy while the database is down would be worse than no health check.

## Configuration and security notes

- `ASPNETCORE_ENVIRONMENT=Development` is deliberate: it exposes Swagger and runs the demo seeder.
  HSTS is off and the console log is the readable format. This is a local demo profile.
- The API runs as the non-root `app` user. The image installs `curl` only for the health probe.
- SQL Server's port is not published to the host; only the API port is.
- The API image contains no `.env`, connection string, key or certificate. `.dockerignore` keeps
  tests, the frontend, documents and local tool directories out of the build context.
- CORS allows exactly `FRONTEND_ORIGIN`, not a wildcard.
- Forwarded headers stay disabled because there is no proxy. If you add nginx, set
  `ForwardedHeaders__Enabled=true` and a `KnownProxies` entry; see
  [`platform-hardening.md`](platform-hardening.md).
- The rate limiter is in-memory per API instance. This stack runs one API instance. Scaling to two
  instances without a shared limiter would double every budget; see the load-balancer note below.

## Production is a different profile

Do not deploy this compose file as-is. A production deployment needs:

- `ASPNETCORE_ENVIRONMENT=Production`, which hides Swagger unless explicitly exposed and disables
  the demo seeder.
- A real SMTP transport (`Smtp:Host`, credentials and `Smtp:FromAddress`); Production refuses to
  start without one.
- Secrets from a platform secret store, not `.env`.
- TLS termination and `ForwardedHeaders` configured for the proxy.
- A durable, backed-up key ring and report volume.
- One migration/seed owner, then read-only or seeding-disabled API instances.

## Load balancer note

A full two-instance setup is a separate, optional task. Docker makes it possible, but the current
design has three single-instance assumptions: the in-memory rate limiter, the local Data Protection
ring and local report storage. A safe scale-out needs a shared limiter (for example Redis or a
coarse nginx limit), shared key/report storage, one seeder, `KnownProxies` for nginx and health-based
upstreams. The grant/QR flow is the stronger demo; do not trade rehearsal time for a load balancer
unless the core work is finished.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `port is already allocated` | Another process uses `5114` | Set `API_PORT` in `.env` to a free port |
| SQL Server exits immediately | SA password too weak or contains `;` | Re-run the generator with `-Force`; it uses a safe alphabet |
| `migrate` exits non-zero | Connection string, SQL Server not ready, or a broken migration | `docker compose logs migrate`; fix the cause, then `docker compose run --rm migrate` |
| API unhealthy, logs show a database error | SQL Server stopped or the connection string is wrong | `docker compose ps`; `docker compose logs sqlserver` |
| Login fails for a demo account | `DEMO_PASSWORD` was empty on the first start | Set it in `.env`, `docker compose down -v`, then `up` again |
| Swagger returns 404 | `ASPNETCORE_ENVIRONMENT` is not `Development` | Keep the compose value; Production hides Swagger by design |
| QR camera helper cannot reach the API | The phone is not on the same network or the origin is HTTP | Use localhost on the same machine, or a trusted HTTPS origin |
| Apple Silicon build fails on SQL Server | The SQL Server image is amd64-only | Uncomment `platform: linux/amd64` in `docker-compose.yml` |
| Docker runs out of memory | SQL Server needs about 2 GB | Raise Docker Desktop's memory limit to at least 4 GB |

## Verification checklist

- [ ] `scripts/init-docker-env.ps1` creates `.env`; `git check-ignore .env` prints `.env`.
- [ ] `docker compose config` succeeds with the generated `.env`.
- [ ] `docker compose up --build` reaches SQL Server healthy, `migrate` exited `0`, API healthy.
- [ ] `GET /health` returns `200`; `GET /swagger` loads.
- [ ] A demo account can log in and the booking → visit → record flow works.
- [ ] `docker compose stop sqlserver` turns `/health` into `503`; starting it returns `200`.
- [ ] A second `docker compose run --rm migrate` is a no-op.
- [ ] `docker compose logs` contains no password, token, key or medical text.
- [ ] `docker inspect` shows the API runs as `app`, not root.
- [ ] `docker compose down -v` removes the volumes; the next `up` starts clean.
