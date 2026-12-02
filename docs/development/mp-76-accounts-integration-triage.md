# MP-76 (BUG-A) — Accounts integration triage

This record closes the triage step of MP-76 ("Fix accounts findings from integration tests"). It lists the
Accounts and authorization suites that the ticket covers, the evidence that they are green on the merged
`main`, and the reason no production change was made.

Requirement coverage: NFR-SEC-10 (negative authorization tests), FR-ACC-03..06, FR-ACC-09. No ADR is
introduced by this task, and the ticket's triage note forbids duplicating MP-44, MP-45, MP-55 or MP-97.

## Scope

The Accounts surface is the Auth, Admin, self-service (`api/me`) and staff/admin refusal surface. Its
integration tests live in `tests/MediPassPlus.Api.IntegrationTests` and run against SQL Server through
`MediPassApiFactory`, so every case exercises the real pipeline: the real JWT bearer handler, the real
`[Authorize]` metadata, the real Identity stores and a per-class SQL Server catalog (ADR-0006).

## Test inventory

| Test class | Test attributes |
|---|---|
| `AccountAuthorizationMatrixTests.cs` | 26 |
| `AdminDashboardEndpointTests.cs` | 10 |
| `AdminDashboardLowercaseRoleTests.cs` | 1 |
| `AdminEndpointsAuthorizationTests.cs` | 4 |
| `AuthEndpointTests.cs` | 27 |
| `AuthRegistrationTests.cs` | 9 |
| `MeProfileEndpointTests.cs` | 30 |
| `PasswordResetEndpointTests.cs` | 9 |
| `PasswordResetProductionResponseTests.cs` | 1 |
| `PasswordResetRateLimitTests.cs` | 12 |
| `RefreshTokenEndpointTests.cs` | 15 |
| `StaffAdminRefusalTests.cs` | 4 |
| **Total** | **148** |

`AccountAuthorizationMatrixTests` is the ticket's named matrix: one route table covering every Auth, Admin
and self-service action, a route-inventory test that fails when a new action has no row, and per-role
`401`/`403`/positive cases.

## Evidence

The merged `main` at `8fa7eb4` (MP-79) passed CI:

```text
Run:      46776900841
URL:      https://github.com/MediPass-Plus/MediPassPlus/actions/runs/46776900841
Branch:   main
SHA:      8fa7eb4
Event:    push
Created:  2026-12-02T00:12:58Z
Result:   success

backend     success   (Restore, Build, Test, Coverage gate 50%, negative control)
secret-scan success
frontend    success
```

`MediPassPlus.Api.IntegrationTests` is part of `MediPassPlus.slnx`, and the CI test step runs
`dotnet test MediPassPlus.slnx --no-build --configuration Release` with no filter, so the Accounts classes
above executed in that run and did not fail. No `[Fact(Skip = ...)]` or `[Theory(Skip = ...)]` exists
anywhere under `tests/`.

A local run of the four projects that do not need a SQL Server container also passed on this branch:

```text
MediPassPlus.Domain.Tests           Failed: 0, Passed: 110, Skipped: 0
MediPassPlus.Application.Tests      Failed: 0, Passed: 449, Skipped: 0
MediPassPlus.Api.UnitTests          Failed: 0, Passed: 386, Skipped: 0
MediPassPlus.Infrastructure.Tests   Failed: 0, Passed: 198, Skipped: 0
Total                               Failed: 0, Passed: 1143, Skipped: 0
```

The integration project itself was not run on the local machine that produced this record, because Docker is
not installed there; the CI run above is its recorded execution.

## Result

No Accounts or authorization failure was found. Every case in the inventory above is green on the merged
`main`, so there is no root cause to fix and nothing to weaken, skip or delete. A regression test is added
only when a defect is found; there is no defect to regress here, and adding a parallel matrix would duplicate
MP-44, which the ticket explicitly forbids.

No production code, test code, schema or migration is changed by this triage.

## Reproducing locally

The integration tests use Testcontainers SQL Server by default (ADR-0006 decision 5):

```powershell
dotnet test tests/MediPassPlus.Api.IntegrationTests --configuration Release
```

Without Docker, point the suite at an existing SQL Server that can `CREATE DATABASE` and `DROP DATABASE`:

```powershell
$env:MEDIPASS_TEST_SQLSERVER = "<server connection string>"
dotnet test tests/MediPassPlus.Api.IntegrationTests --configuration Release
```

Never commit a connection string; the variable is read at run time only.
