# MP-74 (T6) — Accounts auth, refresh and lockout triage

This record closes the verification step of MP-74 ("T6 Accounts auth, refresh and lockout tests"). It maps
each step of the ticket to the integration test that already proves it, records the CI evidence, and states
why no production or test change was needed.

Requirement coverage: FR-ACC-01..09, NFR-SEC-02, NFR-SEC-03, NFR-SEC-10. ADR-0003 was Proposed on the
user-model shape when this record was written and was accepted on 2026-12-10 with the profile-table shape; the password
policy, the lockout and the refresh-token design are settled and amended
(2026-11-13, 2026-11-16, 2026-11-28). The ticket's triage note forbids duplicating MP-44, MP-45, MP-55 or MP-97,
and the release-candidate run belongs to MP-86, not this ticket.

## Scope

MP-74 keeps the Accounts authentication matrix current until the release candidate. The surface is
`POST api/Auth/login`, `POST api/Auth/refresh`, `POST api/Auth/logout`, the per-account lockout behind login,
account deactivation/reactivation, and the guarantee that no response or log carries a credential.

All cases run against the real pipeline through `MediPassApiFactory`: the real JWT bearer handler, the real
`[Authorize]` metadata, the real Identity stores and a per-class SQL Server catalog (ADR-0006). Nothing here
is mocked.

## Step 1 — Deactivation and reactivation

The suite already covers the three required behaviours. No case was missing, so nothing was added.

| Behaviour | Test | Location |
|---|---|---|
| A deactivated user's next login fails | `DeactivatedAccount_LosesLoginAndRefreshImmediately_ButKeepsItsAccessTokenUntilItExpires` | `AccountAuthorizationMatrixTests.cs:340` |
| A deactivated user's refresh is refused | same test, plus `Refresh_ForADeactivatedAccount_Returns401` | `RefreshTokenEndpointTests.cs:171` |
| Reactivation does not revive the ended session | same test, plus `Deactivation_ThenReactivation_LeavesTheOldTokenRefused` | `RefreshTokenEndpointTests.cs:186` |

The matrix test also proves the accepted ADR-0003 decision 5 delay: an access token the user already holds keeps
working until it expires, because a bearer token is not checked against the database on every request, while
login and refresh stop immediately.

## Step 2 — No credential leak in responses or logs

| Surface | Test | Location |
|---|---|---|
| Refusals echo no submitted credential | `Refusal_NeverEchoesTheSubmittedCredential` | `AccountAuthorizationMatrixTests.cs:503` |
| Stored token hash is never returned | `StoredTokenHash_IsNeverReturnedOrEchoed` | `AccountAuthorizationMatrixTests.cs:519` |
| Password-change refusal echoes neither password | `ChangePasswordRefusal_DoesNotEchoEitherPassword_AndLeavesTheSessionAlive` | `AccountAuthorizationMatrixTests.cs:551` |
| Shared no-echo guard (password, `PasswordHash`, `TokenHash`, any sent token) | `AssertNoEcho` | `AccountAuthorizationMatrixTests.cs:787` |
| Reset request logs identifiers only (no email, password, name or `Bearer`) | `APasswordResetRequest_LogsItsIdentifiersOnly` | `LogRedactionTests.cs:30` |
| A throwing request logs identifiers only (no exception message) | `AThrowingRequest_LogsItsIdentifiersOnly` | `LogRedactionTests.cs:77` |
| Password-reset token never reaches a log line | `APasswordReset_NeverWritesTheTokenToTheLog` | `PasswordResetEndpointTests.cs:262` |

The request-logging middleware records method, path without the query string, status and duration only, so a
request body never reaches a log line by construction; the tests above prove the principle on the flows that do
send sensitive values.

## Step 3 — Lockout, refresh rotation, replay and logout against ADR-0003

| Behaviour | Test | Location |
|---|---|---|
| Five wrong passwords lock the account of every role | `Login_FiveWrongPasswords_LockTheAccountOfEveryRole` | `AccountAuthorizationMatrixTests.cs:393` |
| A locked account answers the same body as a wrong password | `Login_LockedAccount_ReturnsTheSameBodyAsAWrongPassword` | `AuthEndpointTests.cs:121` |
| The lockout policy values match the ADR (5 attempts, 15 minutes, enabled) | assertions on `IdentityOptions.Lockout` | `AuthEndpointTests.cs:363` |
| A valid refresh rotates the pair | `Refresh_WithAValidToken_RotatesItAndReturnsANewPair` | `RefreshTokenEndpointTests.cs:74` |
| A replayed rotated token ends every live session | `Refresh_WithAnAlreadyRotatedToken_EndsEveryLiveSession` | `AccountAuthorizationMatrixTests.cs:418` |
| A rotated token revokes every live token of the account | `Refresh_WithARotatedToken_RevokesEveryLiveTokenOfTheAccount` | `RefreshTokenEndpointTests.cs:100` |
| Logout ends only the presented session and is idempotent | `Logout_EndsOnlyThePresentedSession_AndIsIdempotent` | `AccountAuthorizationMatrixTests.cs:442` |
| Logout then refresh returns 401 | `Logout_ThenRefreshWithTheSameToken_Returns401` | `RefreshTokenEndpointTests.cs:248` |
| Logout of one session leaves the others alive | `Logout_OnOneSession_LeavesTheOtherSessionsAlive` | `RefreshTokenEndpointTests.cs:259` |
| Logout twice returns 204 both times | `Logout_Twice_Returns204BothTimes` | `RefreshTokenEndpointTests.cs:274` |
| Logout with an unknown token returns 204 | `Logout_WithAnUnknownToken_Returns204` | `RefreshTokenEndpointTests.cs:284` |
| A password reset revokes the old refresh token | `ResetPassword_RevokesTheOldRefreshToken` | `RefreshTokenEndpointTests.cs:204` |

These match ADR-0003 decision 2 (lockout), decision 4 (refresh-token lifecycle and rotation), decision 5
(deactivation delay on the access token) and the 2026-11-16 refresh-token confirmation. No behaviour drifted
from the ADR.

## Step 4 — Accounts results in the test report

This document is that record. It is the durable, in-repo form of the Accounts result, so it survives after the
Jira ticket closes. A precedent for a ticket-specific development record is
`docs/development/mp-27-booking-index-rollout.md`.

## Evidence

The merged `main` at `8fa7eb4` (MP-79) passed CI:

```text
Run:      46776900841
URL:      https://github.com/MediPass-Plus/MediPassPlus/actions/runs/46776900841
Branch:   main
SHA:      8fa7eb4
Event:    push
Result:   success

backend     success   (Restore, Build, Test, Coverage gate 50%, negative control)
secret-scan success
frontend    success
```

`MediPassPlus.Api.IntegrationTests` is part of `MediPassPlus.slnx`, and the CI test step runs
`dotnet test MediPassPlus.slnx --no-build --configuration Release` with no filter, so every Accounts class in
the matrix above executed in that run and did not fail. No `[Fact(Skip = ...)]` or `[Theory(Skip = ...)]`
exists anywhere under `tests/`.

A local run of the four projects that do not need a SQL Server container also passed on this branch:

```text
MediPassPlus.Domain.Tests           Failed: 0, Passed: 110, Skipped: 0
MediPassPlus.Application.Tests      Failed: 0, Passed: 449, Skipped: 0
MediPassPlus.Api.UnitTests          Failed: 0, Passed: 386, Skipped: 0
MediPassPlus.Infrastructure.Tests   Failed: 0, Passed: 198, Skipped: 0
Total                               Failed: 0, Passed: 1143, Skipped: 0
```

`dotnet build --configuration Release` completed with 0 errors. The integration project itself was not run on
the local machine that produced this record, because Docker is not installed there; the CI run above is its
recorded execution. The release-candidate run is part of MP-86.

## Result

No missing case and no defect was found. Every step of MP-74 is already covered by the merged suite, so per the
triage note there is no new test to add and no parallel matrix to build, and adding one would duplicate MP-44,
MP-45, MP-55 or MP-97.

- The Accounts matrix is green in CI.
- Deactivation, lockout, refresh rotation, replay and logout are covered.
- No credential leak appears in responses or logs.
- No production code, test code, schema or migration is changed by this triage.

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
