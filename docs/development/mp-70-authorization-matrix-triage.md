# MP-70 (T2) — Medical authorization matrix triage

This record closes the verification step of MP-70 ("T2 Authorization matrix for all medical endpoints"). It maps
each step of the ticket to the integration test that already proves it, records the CI evidence, and states why no
production or test change was needed.

Requirement coverage: NFR-SEC-10 (negative authorization tests) and NFR-PRI-01 (a refusal carries no medical
content and never confirms whether a record exists). ADR-0006 (integration test strategy) is Accepted. The ticket's
triage note forbids duplicating MP-44, MP-45, MP-55 or MP-97, and the release-candidate run belongs to MP-86, not
this ticket.

## Scope

MP-70 keeps the negative authorization matrix for the medical and visit-access surface current until the release
candidate. That surface is:

- the record reads and writes: `GET api/appointments/{appointmentId}/history`, `GET api/me/history`,
  `POST api/appointments/{appointmentId}/diagnoses`, `POST api/diagnoses/{diagnosisId}/prescriptions`,
  `POST api/records/{recordId}/reports` and `GET api/reports/{reportId}`;
- the visit-access lifecycle: `start-visit`, `access-code`, `verify-code`, `access-state`, `complete`,
  `access/scan`, `access-requests/scan-image`, the two token decisions, the two request-id decisions and
  `access-grants/{grantId}/end`;
- the staff check-in, `POST api/appointments/{appointmentId}/check-in`, which is Staff-only (FR-STF-03), so it is
  outside the medical matrix on purpose and is covered by its own status tests below;
- the doctor's own schedule, `GET api/doctors/me/schedule?date=`;
- the patient audit list, `GET api/me/audit`, which the ticket names explicitly.

All cases run against the real pipeline through `MediPassApiFactory`: the real JWT bearer handler, the real
`[Authorize]` metadata, the real grant checker and a per-class SQL Server catalog (ADR-0006). Nothing is mocked.

## Step 1 — Parameterized matrix over every medical endpoint

`MedicalEndpointMatrixTests` is the MP-55 parameterized matrix. One row in `Endpoints` adds an endpoint to both the
`NoToken` and the `WrongRole` theories, and `StaffAdminRefusalTests` covers Staff and Admin. The matrix holds these
19 rows:

| # | Method | Route | Allowed role(s) |
|---|---|---|---|
| 1 | `POST` | `api/appointments/{appointmentId}/diagnoses` | Doctor |
| 2 | `POST` | `api/diagnoses/{diagnosisId}/prescriptions` | Doctor |
| 3 | `GET` | `api/appointments/{appointmentId}/history` | Doctor |
| 4 | `GET` | `api/me/history` | Patient |
| 5 | `POST` | `api/records/{recordId}/reports` | Doctor, Patient |
| 6 | `GET` | `api/reports/{reportId}` | Doctor, Patient |
| 7 | `POST` | `api/appointments/{appointmentId}/start-visit` | Doctor |
| 8 | `POST` | `api/appointments/{appointmentId}/access-code` | Patient |
| 9 | `POST` | `api/appointments/{appointmentId}/verify-code` | Doctor |
| 10 | `GET` | `api/appointments/{appointmentId}/access-state` | Doctor, Patient |
| 11 | `POST` | `api/appointments/{appointmentId}/complete` | Doctor |
| 12 | `POST` | `api/access/scan` | Patient |
| 13 | `POST` | `api/access-requests/scan-image` | Patient |
| 14 | `POST` | `api/access-requests/token/approve` | Patient |
| 15 | `POST` | `api/access-requests/token/reject` | Patient |
| 16 | `POST` | `api/access-requests/{requestId}/approve` | Patient |
| 17 | `POST` | `api/access-requests/{requestId}/reject` | Patient |
| 18 | `POST` | `api/access-grants/{grantId}/end` | Patient |
| 19 | `GET` | `api/doctors/me/schedule?date=` | Doctor |

The rows live at `MedicalEndpointMatrixTests.cs:27-48`. The endpoints added after Sprint 4 — report upload and
download, the six-digit code pair, completion, the QR scan/decision pair and the access-state read — are all in the
table already.

The patient audit list and the staff check-in are not rows in this table, for different reasons. The check-in is a
Staff-only staff-workflow action (FR-STF-03) with its own status tests and staff-workflow table. The audit list is an
accounts/privacy endpoint with its own parameterized matrix; the MP-55 matrix is the medical and visit-access surface,
and its Patient-only rows (`api/me/history`, `access-code`, scan, the token decisions and grant end) show that role is
not the reason it is excluded. `GET api/me/audit` is covered by:

| Coverage | Test | Location |
|---|---|---|
| Matrix row (401, 403, and the allowed role) | `AccountAuthorizationMatrixTests.Endpoints` row | `AccountAuthorizationMatrixTests.cs:121` |
| No token | `ProtectedEndpoint_WithoutToken_ReturnsUnauthorized` | `AccountAuthorizationMatrixTests.cs:205` |
| Garbage token | `ProtectedEndpoint_WithAGarbageToken_ReturnsUnauthorized` | `AccountAuthorizationMatrixTests.cs:221` |
| Wrong role | `ProtectedEndpoint_WithAWrongRole_ReturnsForbidden` | `AccountAuthorizationMatrixTests.cs:238` |
| No token | `GetMyAudit_WithoutToken_ReturnsUnauthorized` | `MyAuditEndpointTests.cs:50` |
| Wrong role (Doctor, Staff, Admin) | `GetMyAudit_WithNonPatientRole_ReturnsForbidden` | `MyAuditEndpointTests.cs:63` |
| Staff and Admin through route discovery | `EveryDiscoveredMedicalEndpoint_RefusesStaffAndAdmin` | `StaffAdminRefusalTests.cs:124` |

`CheckIn` (`AppointmentStatusController.cs:59-68`) is `[Authorize(Roles = "Staff")]` and is covered by
`AppointmentStatusEndpointTests.cs:35` (no token, `401`), `:51` (Doctor, Patient and Admin all `403`) and `:65`
(another clinic's appointment, `404`). The discovery test does not skip it silently: `StaffWorkflowActions`
(`StaffAdminRefusalTests.cs:51-54`) names it, and `StaffAdminRefusalTests.cs:150-157` asserts that its role set is
exactly `Staff`.

`MyAuditController` is `[Authorize(Roles = "Patient")]` (`MyAuditController.cs:18`) and is not in
`NonMedicalControllers` (`StaffAdminRefusalTests.cs:30-46`), so the discovery test probes it as a medical endpoint
and requires the 403. The comment in `AccountAuthorizationMatrixTests.cs:120` records the same decision: the audit
list is not part of the MP-55 medical matrix. Adding it there would duplicate this coverage, which the triage note
forbids.

## Step 2 — The nine required negative cases

Every case the ticket lists is already asserted. Where the record routes are involved the refusal is `404` on
purpose (NFR-PRI-01): a doctor holding no grant must not learn whether the record exists.

| Case | Expected | Test | Location |
|---|---|---|---|
| No token | 401 + `Bearer` challenge | `NoToken_ReturnsUnauthorized` (all 19 rows) | `MedicalEndpointMatrixTests.cs:67` |
| Wrong role | 403 | `WrongRole_ReturnsForbidden` (all rows) | `MedicalEndpointMatrixTests.cs:78` |
| Staff and Admin | 403 | `StaffAndAdmin_AreRefusedOnEveryMedicalAndVisitAccessEndpoint` (23 rows) | `StaffAdminRefusalTests.cs:104` |
| Staff and Admin, discovered | 403 | `EveryDiscoveredMedicalEndpoint_RefusesStaffAndAdmin` | `StaffAdminRefusalTests.cs:124` |
| No grant — history | 403 | `DoctorHistory_WithoutGrant_ReturnsForbiddenAndReadsNothing` | `RecordHistoryEndpointTests.cs:96` |
| No grant — diagnosis | 403 | `CreateDiagnosis_WithoutGrant_ReturnsForbiddenAndStoresNothing` | `DiagnosisWriteEndpointTests.cs:69` |
| No grant — prescription | 403 | `AddPrescription_WithoutGrant_ReturnsForbiddenAndStoresNothing` | `DiagnosisWriteEndpointTests.cs:166` |
| No grant — report upload | 404 | `Upload_WhenTheDoctorHoldsNoGrant_ReturnsNotFound` | `ReportUploadEndpointTests.cs:182` |
| No grant — report download | 404 | `Download_WhenTheDoctorHoldsNoGrant_ReturnsNotFound` | `ReportDownloadEndpointTests.cs:163` |
| Expired grant — history | 403 | `DoctorHistory_WhenTheGrantHasExpired_ReturnsForbidden` | `RecordHistoryEndpointTests.cs:112` |
| Expired grant — diagnosis | 403 | `CreateDiagnosis_WhenTheGrantHasExpired_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:88` |
| Expired grant — prescription | 403 | `AddPrescription_WhenTheGrantHasExpired_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:185` |
| Expired grant — report upload | 404 | `Upload_WhenTheGrantHasExpired_ReturnsNotFound` | `ReportUploadEndpointTests.cs:198` |
| Expired grant — report download | 404 | `Download_WhenTheGrantHasExpired_ReturnsNotFound` | `ReportDownloadEndpointTests.cs:176` |
| Ended grant — history | 403 | `DoctorHistory_WhenThePatientEndedTheGrant_ReturnsForbidden` | `RecordHistoryEndpointTests.cs:125` |
| Ended grant — diagnosis | 403 | `CreateDiagnosis_WhenThePatientEndedTheGrant_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:103` |
| Ended grant — prescription | 403 | `AddPrescription_WhenThePatientEndedTheGrant_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:200` |
| Ended grant — report upload | 404 | `Upload_WhenThePatientEndedTheGrant_ReturnsNotFound` | `ReportUploadEndpointTests.cs:215` |
| Ended grant — report download | 404 | `Download_WhenThePatientEndedTheGrant_ReturnsNotFound` | `ReportDownloadEndpointTests.cs:190` |
| Wrong doctor — history | 403 | `DoctorHistory_ForAnotherDoctorsAppointment_ReturnsForbidden` | `RecordHistoryEndpointTests.cs:176` |
| Wrong doctor — diagnosis | 403 | `CreateDiagnosis_WhenAnotherDoctorOwnsTheVisit_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:119` |
| Wrong doctor — prescription | 403 | `AddPrescription_WhenAnotherDoctorOwnsTheVisit_ReturnsForbidden` | `DiagnosisWriteEndpointTests.cs:216` |
| Wrong doctor — completion | 403 | `Complete_WhenAnotherDoctorOwnsTheAppointment_ReturnsForbidden` | `AppointmentStatusEndpointTests.cs:196` |
| Wrong doctor — start-visit | 403 | `StartVisit_ForAnotherDoctorsAppointment_ReturnsForbiddenAndWritesNothing` | `StartVisitEndpointTests.cs:75` |
| Wrong doctor — access state | 403 | `AccessState_ForAnotherDoctor_Returns403` | `QrScanAccessStateFlowTests.cs:562` |
| Wrong doctor — code verification | 403 | `VerifyCode_ByAnotherDoctor_ReturnsForbiddenAndCreatesNoGrant` | `AccessCodeEndpointTests.cs:385` |
| Wrong patient — scan | 403 | `Scan_WhenAnotherPatientPresentsTheToken_Returns403` | `QrScanAccessStateFlowTests.cs:197` |
| Wrong patient — token approval | 403 | `ApproveByToken_WhenAnotherPatientPresentsTheToken_Returns403AndChangesNothing` | `QrScanAccessStateFlowTests.cs:346` |
| Wrong patient — access state | 403 | `AccessState_ForAnotherPatient_Returns403` | `QrScanAccessStateFlowTests.cs:548` |
| Wrong patient — grant end | 403 | `End_WhenAnotherPatientOwnsTheGrant_ReturnsForbiddenAndLeavesItActive` | `AccessGrantEndEndpointTests.cs:60` |
| Wrong patient — request decision | 403 | `Decision_ForAnotherPatientsRequest_ReturnsForbiddenAndChangesNothing` | `AccessRequestDecisionEndpointTests.cs:90` |
| Wrong patient — report upload | 404 | `Upload_WhenAnotherPatientOwnsTheRecord_ReturnsNotFound` | `ReportUploadEndpointTests.cs:165` |
| Wrong patient — report download | 404 | `Download_WhenAnotherPatientOwnsTheReport_ReturnsNotFound` | `ReportDownloadEndpointTests.cs:149` |
| Foreign appointment id — access state | 404 | `AccessState_ForAnUnknownAppointment_Returns404` | `QrScanAccessStateFlowTests.cs:576` |
| Foreign appointment id — start-visit | 404 | `StartVisit_ForAnUnknownAppointment_ReturnsNotFound` | `StartVisitEndpointTests.cs:60` |
| Foreign appointment id — code generation, another patient's appointment | 403 | `GenerateCode_ForAnotherPatientsAppointment_ReturnsForbiddenAndWritesNothing` | `AccessCodeEndpointTests.cs:78` |
| Foreign appointment id — code generation, unknown id | 404 | `GenerateCode_ForUnknownAppointment_ReturnsNotFound` | `AccessCodeEndpointTests.cs:63` |
| Foreign appointment id — code verification, unknown id | 404 | `VerifyCode_ForUnknownAppointment_ReturnsNotFound` | `AccessCodeEndpointTests.cs:373` |
| Foreign appointment id — history | 403 | `DoctorHistory_ForAnotherDoctorsAppointment_ReturnsForbidden` | `RecordHistoryEndpointTests.cs:176` |
| Foreign diagnosis id | 404 | `AddPrescription_ForAnUnknownDiagnosis_IsRefusedLikeOneOutsideTheGrantScope` | `DiagnosisWriteEndpointTests.cs:231` |
| Foreign report/record id | 404 | `Upload_WhenTheRecordIsRefused_AnswersExactlyLikeAMissingRecord` and `Download_WhenRefused_AnswersExactlyLikeAMissingReport` | `ReportUploadEndpointTests.cs:407`, `ReportDownloadEndpointTests.cs:204` |

The remaining planned-visit refusals are covered as well: `Approve_WhenTheVisitIsNotOpen_ReturnsConflict`,
`Scan_WhenTheVisitCompleted_Returns410`, `ApproveByToken_WhenTheVisitCompleted_Returns410` and
`ApproveByRequestId_WhenTheVisitCompleted_Returns409` (`AccessRequestDecisionEndpointTests.cs:119`,
`QrScanAccessStateFlowTests.cs:281`, `:295`, `:313`). A closed visit is a state conflict, not a missing grant.

## Step 3 — ProblemDetails shape and no medical content

Both parameterized matrices assert the shared envelope, not just the status code:

- `MedicalEndpointMatrixTests.AssertProblemBodyAsync` (`MedicalEndpointMatrixTests.cs:88-115`) asserts
  `application/problem+json`, a non-empty `title`, the status in the body, the `Bearer` challenge on a 401, and the
  absence of the four seeded clinical markers.
- `AccountAuthorizationMatrixTests.AssertProblemBodyAsync` (`AccountAuthorizationMatrixTests.cs:742-780`) asserts
  the same media type and fields plus a non-empty `detail`, and the no-echo guard for a password, `PasswordHash`
  and `TokenHash`.

The record and audit paths add dedicated proofs:

| Proof | Test | Location |
|---|---|---|
| A refused history read never returns clinical text (no grant, expired, ended) | `DoctorHistory_WhenRefused_NeverReturnsClinicalText` | `RecordHistoryEndpointTests.cs:146` |
| A refused write never echoes the submitted text and stores no row | `DiagnosisTextLeakTests` (three cases, unique marker) | `DiagnosisTextLeakTests.cs:31`, `:58`, `:86` |
| The audit list returns identifiers only, never diagnosis text | `GetMyAudit_ReturnsIdentifiersOnlyAndNoMedicalContent` | `MyAuditEndpointTests.cs:328` |
| A refused upload answers exactly like a missing record | `Upload_WhenTheRecordIsRefused_AnswersExactlyLikeAMissingRecord` | `ReportUploadEndpointTests.cs:407` |
| A refused download answers exactly like a missing report | `Download_WhenRefused_AnswersExactlyLikeAMissingReport` | `ReportDownloadEndpointTests.cs:204` |

## Step 4 — Endpoint-to-test mapping in the test plan

The repository has no separate test-plan document, and this ticket does not add one. The durable, in-repo form of the
mapping is this record, exactly as `docs/development/mp-74-accounts-auth-triage.md` is the record for MP-74 and
`docs/development/mp-76-accounts-integration-triage.md` is the record for MP-76. This record is the test-plan mapping
the ticket asks for. The tables above are complete for the in-scope endpoints, with the shared-path notes and the one
known gap recorded in the Result section.

`StaffAdminRefusalTests.MedicalEndpoints` also carries the four patient booking routes (`GET`/`POST
api/me/appointments`, `PUT {appointmentId}/cancel`, `PUT {appointmentId}/reschedule`), so Staff and Admin are proved
to be refused there too. Those routes are booking, not medical, and their own no-token and wrong-role cases live in
`BookingEndpointTests` (MP-45), which is why they are not rows in the medical matrix.

## Evidence

The merged `main` at `5d8c095` passed CI:

```text
Run:      47579515791
URL:      https://github.com/MediPass-Plus/MediPassPlus/actions/runs/47579515791
Branch:   main
SHA:      5d8c095
Event:    push
Result:   success

backend     success
secret-scan success
frontend    success
```

The reviewed commit `356179d` and the follow-up commit `09ad47b` each passed the same three jobs on their own pull
request runs:

```text
Reviewed commit
Run:      47711264696
URL:      https://github.com/MediPass-Plus/MediPassPlus/actions/runs/47711264696
Branch:   docs/MP-70-authorization-matrix-triage
SHA:      356179d
Event:    pull_request
Result:   success

backend     success
secret-scan success
frontend    success

Follow-up commit
Run:      48383250917
URL:      https://github.com/MediPass-Plus/MediPassPlus/actions/runs/48383250917
Branch:   docs/MP-70-authorization-matrix-triage
SHA:      09ad47b
Event:    pull_request
Result:   success

backend     success
secret-scan success
frontend    success
```

`MediPassPlus.Api.IntegrationTests` is part of `MediPassPlus.slnx`, and the CI test step runs
`dotnet test MediPassPlus.slnx --no-build --configuration Release` with no filter, so every class in the tables above
executed in that run and did not fail. No `[Fact(Skip = ...)]` or `[Theory(Skip = ...)]` exists under `tests/`; the
`Skip =` matches in the suite are paging parameters on test doubles, not skipped tests.

`dotnet build --configuration Release` completed with 0 errors on this branch (the pre-existing ImageSharp advisory
warnings and the `JwtSettings.Key` nullable warning are unchanged). The integration project itself was not run on the
local machine that produced this record, because Docker is not installed there; the CI run above is its recorded
execution. The release-candidate run is part of MP-86.

## Result

No production defect was found. The merged suite already covers every step of MP-70 except the one known gap recorded
below, so per the triage note there is no new test to add and no parallel matrix to build, and adding one would
duplicate MP-44, MP-45, MP-55 or MP-97. Three cases need their evidence stated rather than assumed:

- **Wrong patient on `POST api/access-requests/token/reject`** has no endpoint-level test. It is proved through the
  shared loader both token decisions use: `AccessRequestDecisionService.cs:96` (approve) and `:123` (reject) call the
  same `LoadForTokenDecisionAsync`, and `AccessRequestDecisionServiceTests.cs:415` asserts that a foreign owner gets
  `TokenNotFound`, which `AccessRequestsController.cs:474-476` maps to `403`.
- **Wrong patient on `POST api/access-requests/scan-image`** needs no dedicated test: `ScanImageAsync` decodes the
  frame and then calls `ScanAsync` (`AccessRequestScanService.cs:112`), whose endpoint-level wrong-patient test is
  `QrScanAccessStateFlowTests.cs:197`.
- **`POST api/appointments/{appointmentId}/complete` has no HTTP test for an unknown appointment id.** The controller
  maps `CompleteFailure.AppointmentNotFound` to `404` (`AppointmentStatusController.cs:173-177`), so the behaviour is
  code-inspected, not proved. It is recorded here as the one known gap; MP-34 owns that endpoint's status-flow tests.

- Every medical and visit-access endpoint has a no-token and a wrong-role case in the parameterized matrices or in
  the dedicated status and audit tests named above.
- Staff and Admin are refused by an explicit table and by route discovery.
- No grant, expired grant, ended grant, wrong doctor, wrong patient and foreign appointment id all have their
  negative case and their expected 401/403/404, except the `complete` unknown-id case recorded above.
- Every refusal is a `ProblemDetails` body and carries no clinical content.
- The endpoint-to-test mapping is recorded here.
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
