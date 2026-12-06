# Medical Record Module — Technical Documentation (D6)

| Field | Value |
|---|---|
| Module | Medical Record (backend) |
| Owner | Arwa Mahmoud Sayed Hussien |
| Reviewer | Nagham Ahmed Elsayed Elsorady |
| Code baseline | `origin/main` at `5d8c095` (2026-12-06) |
| Requirements | FR-REC-01 to 10, FR-PRV-01/02/04/05, NFR-SEC-05/09/10, NFR-PRF-04, NFR-PRI-01/02 |
| ADRs | ADR-0004, ADR-0005, ADR-0007, ADR-0009, ADR-0015 |
| Status | Draft for module-owner sign-off |

> **Accuracy rule.** Every table, endpoint and rule below was checked against `main`, not the
> original plan. A designed-but-unshipped capability is named as such. The Angular screens are
> separate slices and are not claimed as shipped by this backend section.
>
> **Requirement IDs.** Jira lists FR-REC-01 to 07, FR-PRV-04 and NFR-SEC-05. The shipped module
> also covers FR-REC-08 to 10, FR-PRV-01/02/05, paging and the negative-test requirement, so they
> are traced in section 11 instead of being omitted.

## 1. Purpose and scope

The module owns the patient's permanent clinical history: one record per patient, the diagnoses and
prescriptions recorded during visits, the uploaded reports, and the doctor/patient history reads. It
also owns the encryption boundary for clinical text and the authorization rules that protect these
rows.

| In scope | Out of scope |
|---|---|
| The `records` schema and its migration | Visit approval, QR tokens and the grant lifecycle (Visit Access) |
| Diagnosis and prescription writes | Audit storage and audit queries (Privacy and Audit) |
| Doctor and patient history reads | Registration, login, roles and JWT (Accounts) |
| Report upload, private storage and checked download | The Angular screens for these endpoints (frontend slices) |
| Clinical-text encryption at rest | Chat (stretch scope) |

The module consumes two shared services instead of copying them: the database-backed grant check
(ADR-0011) and the audit writer (ADR-0004). A medical read or write never trusts a role or a grant
from the request body or a token claim alone.

## 2. Database schema

The `records` schema is created by the migration `20261111231925_AddMedicalRecordSchema`.

| Table | Key columns | Indexes and constraints | Delete |
|---|---|---|---|
| `MedicalRecords` | `Id` (PK), `PatientId` (FK to `identity.Users`), `CreatedAtUtc` | Unique index on `PatientId`: one record per patient | `Restrict` |
| `Diagnoses` | `Id` (PK), `MedicalRecordId` (FK), `AppointmentId` (FK), `SupersedesDiagnosisId` (nullable self-FK), `Description` (ciphertext), `DiagnosedAtUtc` | `(MedicalRecordId, DiagnosedAtUtc)` for the history page; filtered unique index on `SupersedesDiagnosisId` | `Restrict` |
| `Prescriptions` | `Id` (PK), `DiagnosisId` (FK), `SupersedesPrescriptionId` (nullable self-FK), `MedicineName`, `Dosage`, `Notes` (all ciphertext) | Filtered unique index on `SupersedesPrescriptionId` | `Restrict` |
| `Reports` | `Id` (PK), `MedicalRecordId` (FK), `UploadedByUserId` (FK to `identity.Users`), `StoredFileName` (`nvarchar(100)`), `ContentType` (`nvarchar(100)`), `SizeBytes` (`bigint`), `UploadedAtUtc` | `(MedicalRecordId, UploadedAtUtc)` for the report list | `Restrict` |

Relationships:

- A record has zero or more diagnoses; a diagnosis belongs to exactly one record and one appointment
  (FR-REC-03, ADR-0005).
- A diagnosis has zero or more prescriptions; a prescription belongs to exactly one diagnosis.
- A diagnosis or prescription may point at an earlier row of the same type that it corrects.
- A report belongs to the record, not the visit; `UploadedByUserId` records who uploaded it.
- No foreign key cascades. There is no delete path, so a delete cannot remove history or leave
  orphans (FR-REC-09).

Migration and startup:

- The schema is applied with `dotnet ef database update`; the application never calls
  `Database.Migrate()` or `EnsureCreated()` (ADR-0009).
- The migration backfills a record for patients who registered before the module shipped; it selects
  the `Patient` role only.
- Patient registration creates the record in the same unit of work as the account (FR-REC-01); a
  failed registration rolls the record back.
- The unique `PatientId` index is the authoritative guard when two registrations race.

## 3. Append-only history and corrections

Permanence is enforced at three levels:

1. **No API for deletion or in-place editing.** There is no delete or update endpoint for a
   diagnosis, prescription or report.
2. **Database delete behaviour is `Restrict`.** A parent row cannot be removed while children exist.
3. **An EF Core interceptor rejects modified or deleted clinical rows.**
   `RecordImmutabilityInterceptor` refuses `Modified` and `Deleted` entries for `Diagnosis`,
   `Prescription` and `Report`, so a code bug cannot silently rewrite history.

A correction uses `SupersedesDiagnosisId` or `SupersedesPrescriptionId`: the old row stays visible and
the new row points at it. A filtered unique index stops two rows from superseding the same row, and
the history response carries both fields so a client can follow the chain.

**Current limitation.** The schema and the history response carry the two `Supersedes` fields, but
the create endpoints accept only clinical text and no predecessor identifier. There is therefore no
correction write endpoint on `main` yet; this is a schema and read capability, not a shipped user
flow. A future correction endpoint must also require an active grant (FR-REC-10), so a correction
happens during a later visit or the post-completion grace window.

## 4. Encryption of clinical text

The database never stores diagnosis or prescription text in clear (FR-PRV-04, NFR-SEC-05,
ADR-0007 decision 5).

| Item | Implementation |
|---|---|
| Diagnosis protector | `IDiagnosisProtector` / `DiagnosisProtector`, purpose `MediPass.Diagnosis.v1` |
| Prescription protector | `ClinicalTextProtector`, purpose `MediPass.Prescription.v1`, same ring |
| Ciphertext columns | `Diagnoses.Description`, `Prescriptions.MedicineName`, `Dosage`, `Notes` (`nvarchar(max)`) |
| Key ring | Data Protection, persisted to a configured filesystem path outside the repository |
| Key loss | Existing clinical text becomes unreadable; the documented recovery is the demo reset, not a second mechanism |

Write path:

1. Plaintext is validated against its limit before encryption: diagnosis 4,000 characters, medicine
   name 200, dosage 200, notes 1,000.
2. `ClinicalTextProtector.Protect` encrypts under the purpose for that field.
3. Only the Base64Url payload is stored; columns have no maximum length because ciphertext is longer
   than plaintext.
4. On a history read, decryption happens only after the grant check.
5. Plaintext and ciphertext are never logged; logs carry identifiers only.

Prescription text is encrypted as well, although NFR-SEC-05 names diagnosis text only: a medicine
name in clear leaks the condition, and these fields are display-only, so the extra protection costs
no query capability. Because Data Protection folds the purpose into the payload, a prescription value
cannot be decrypted as a diagnosis.

## 5. HTTP API

| # | Method and route | Caller | Authorization | Success | Audit |
|---|---|---|---|---|---|
| 1 | `POST /api/appointments/{appointmentId:int}/diagnoses` | Doctor | Doctor role + active grant checked in the database | `201` | `DiagnosisCreated` |
| 2 | `POST /api/diagnoses/{diagnosisId:guid}/prescriptions` | Doctor | Doctor role + active grant; diagnosis must belong to the grant's patient | `201` | `PrescriptionCreated` |
| 3 | `GET /api/appointments/{appointmentId:int}/history` | Doctor | Doctor role + `RequireActiveGrant`; patient comes from the grant | `200` | `RecordRead` |
| 4 | `GET /api/me/history` | Patient | Patient role only; no grant and no patient identifier | `200` | `RecordRead` |
| 5 | `POST /api/records/{recordId:guid}/reports` | Doctor or patient | Patient owns the record; doctor has a grant for its owner | `201` | `ReportUploaded` |
| 6 | `GET /api/reports/{reportId:guid}` | Doctor or patient | Patient owns the report; doctor has a grant for its owner | `200` | `ReportDownloaded` |

Status codes:

- Writes (1, 2): `201`; `400` validation; `401`; `403` wrong role or no active grant; `409` record
  invariant broken.
- History (3, 4): `200`; `400` invalid page or page size; `401`; `403` wrong role or no grant;
  `409` record missing.
- Report upload (5): `201`; `400` no file or empty file; `401`; `403` wrong role; `404` no record or
  caller may not use it; `413` file or request body too large; `415` unsupported or mismatched type.
- Report download (6): `200`; `401`; `403` wrong role; `404` no report or caller may not read it.

Report routes answer the same `404` for "does not exist", "another patient's report" and "no active
grant", so the response never confirms existence (NFR-PRI-01, FR-PRV-05, ADR-0015). A corrupted
stored name is answered with `404`, not a server error (MP-80). Errors use `ProblemDetails` or
`ValidationProblemDetails` (ADR-0010). Medical responses and report metadata set
`Cache-Control: no-store`.

## 6. Authorization, privacy and audit

- **Grant re-checked per request.** Doctor paths call the database-backed check on every request; a
  JWT claim or a request field is never proof of access (FR-PRV-01, FR-ACS-10).
- **Doctor scope comes from the grant.** The appointment is in the route; patient and record are
  resolved from the verified grant. A patient id in the query string is ignored.
- **Patient scope comes from the token.** `GET /api/me/history` takes no patient id, so one patient
  cannot reach another's record (FR-REC-07).
- **Staff and admins are absent from the role lists.** They cannot reach any of the six endpoints
  (FR-PRV-06, NFR-SEC-10).
- **Reports are not public files.** The stored name is never returned; the file is opened only after
  ownership or a grant is verified. The storage directory is refused if it is inside the repository
  or `wwwroot`; the client file name never becomes a path; the stored name is a random
  `{Guid v7}{ext}` (FR-REC-06, FR-PRV-05, NFR-SEC-09).
- **Audit is part of the unit of work.** A write stages its clinical row and audit row together; a
  read writes its audit row before the response. Audit rows are never updated or deleted.

The integration suite covers the negative matrix: no token (`401`), wrong role (`403`), no grant
(`403`, or the uniform `404` for reports), expired grant, patient-ended grant, another doctor's
visit and another patient's record.

## 7. Paging and read shape

Both history endpoints return the record header (`medicalRecordId`, `recordCreatedAtUtc`), one page
of diagnoses with their prescriptions, and one separately paged list of report metadata (media type,
size, upload time, uploader).

`page` / `pageSize` control diagnoses; `reportPage` / `reportPageSize` control reports. Defaults are
page 1 and 20 rows; the maximum is 50 (NFR-PRF-04). A larger or non-positive value is refused with
`400` instead of being trusted. Diagnoses are ordered by `DiagnosedAtUtc` newest first, then id;
reports by `UploadedAtUtc` newest first, then id. The indexes in section 2 support both orders.
Report metadata excludes `StoredFileName`; bytes are served only by the checked download endpoint.

## 8. Test evidence

The record-related suites contain **236 test methods** (`[Fact]` / `[Theory]`; theory cases add more
executions) across **28 files** in the Domain, Application, Infrastructure, API unit and API
integration projects.

| Claim | Evidence |
|---|---|
| Migration creates the schema and backfills patients only | `MedicalRecordMigrationTests`, `RecordMigrationTests` |
| One record per patient; required FKs and `Restrict` deletes | `RecordConstraintTests`, `RecordModelTests`, `MedicalRecordTests` |
| Clinical rows cannot be modified or deleted | `RecordImmutabilityInterceptorTests` |
| Diagnosis text is encrypted at rest and not echoed on refusal | `DiagnosisProtectorTests`, `DiagnosisTextLeakTests`, `DiagnosisWriteSuccessTests` |
| Writes enforce role, grant, status and validation | `DiagnosisWriteEndpointTests`, `DiagnosisWriteSuccessTests`, `CreateDiagnosisRequestValidatorTests`, `CreatePrescriptionRequestValidatorTests`, `DiagnosisWriteServiceTests` |
| History, paging, ordering, audit and refusals | `RecordHistoryEndpointTests`, `RecordHistoryServiceTests`, `RecordHistoryControllerTests` |
| Upload validates type/size/signature and stores a random name | `ReportUploadEndpointTests`, `ReportUploadServiceTests`, `ReportFileValidatorTests`, `LocalReportStorageTests` |
| Download checks ownership/grant and answers the uniform `404` | `ReportDownloadEndpointTests`, `ReportDownloadServiceTests` |
| No public path serves a stored report | `RecordFilePrivacyTests` |
| End-to-end visit ends the grant and writes the audit trail | `EndToEndBookingVisitRecordAuditTests` |

Paths are under `tests/MediPassPlus.*`; the table uses the class name to keep the section readable.

Execution status on the documentation machine (2026-12-06, baseline `5d8c095`):

- `dotnet build --configuration Release` succeeded with 0 errors and 61 pre-existing warnings
  (`SixLabors.ImageSharp` 3.1.12 NU1902/NU1903 advisories and one nullable warning in `JwtSettings`).
- Unit-level record suites: Domain 32, Application 117, Infrastructure 66, Api.Unit 7 —
  **222 passed, 0 failed**.
- The API integration suites need a Docker daemon. Docker is not installed on this machine, so the
  filtered integration run reported 89 failures before any test body ran, all from the missing Docker
  endpoint. That is an environment limitation, not a code failure; CI or a Docker-equipped machine
  runs them with the commands below.

```powershell
dotnet build --configuration Release
dotnet test --no-build --configuration Release --filter "FullyQualifiedName~Records"
dotnet test --no-build --configuration Release --filter "FullyQualifiedName~EndToEndBookingVisitRecordAuditTests"
```

## 9. Docker Compose demo

The stack is documented in `docs/operations/docker.md`. It contains three services and no frontend.

| Service | Purpose | Published port |
|---|---|---|
| `sqlserver` | SQL Server 2022; the `records` schema lives here | None |
| `migrate` | One-shot `dotnet ef database update`, then exits `0` | None |
| `api` | ASP.NET Core API, non-root `app` user | `${API_PORT:-5114}` to `8080` |

Startup order is `sqlserver` healthy, then `migrate` succeeds, then `api`. A failed migration stops
the API, so it never runs against a half-migrated database. The frontend is not in the stack; it runs
separately with `npm start` and its origin is `FRONTEND_ORIGIN`.

| Volume | Container path | What it holds | If lost |
|---|---|---|---|
| `mssql-data` | `/var/opt/mssql` | The database, including all clinical rows | All data is gone |
| `medipass-keys` | `/var/medipass/keys` | The Data Protection key ring | Existing clinical ciphertext is unreadable |
| `medipass-reports` | `/var/medipass/reports` | Uploaded report files | Report rows point at missing files |

The database and key ring are one recovery unit and must be backed up together.

## 10. Limitations and deliberate gaps

- **No correction write endpoint yet.** The `Supersedes` columns, indexes and history fields exist;
  the create endpoints do not accept a predecessor id.
- **Reports are record-level.** There is no `Report.AppointmentId`, so "reports from this visit" is
  not a supported query (ADR-0005); adding it needs a new ADR and a schema change.
- **Corrections need a visit.** Even when the write path exists, FR-REC-10 requires an active grant;
  there is no post-hoc correction outside a visit in this scope.
- **Key-ring loss is unrecoverable by design.** The accepted recovery is the demo reset; no second
  encryption mechanism is introduced.
- **The frontend is not claimed here.** The Angular slices are separate and are not in the Docker
  stack or in this backend evidence.

## 11. Requirement traceability

| Requirement | Implementation | Evidence |
|---|---|---|
| FR-REC-01 one record per patient | `MedicalRecordConfiguration`, registration unit of work, migration backfill | `MedicalRecordMigrationTests`, `RecordConstraintTests` |
| FR-REC-02 doctor history with paging | `AppointmentHistoryController`, `RecordHistoryService` | `RecordHistoryEndpointTests` |
| FR-REC-03 diagnosis during the visit | `DiagnosesController`, `DiagnosisWriteService` | `DiagnosisWriteEndpointTests`, `DiagnosisWriteSuccessTests` |
| FR-REC-04 prescriptions per diagnosis | `PrescriptionsController`, validators, `DiagnosisWriteService` | `CreatePrescriptionRequestValidatorTests`, `DiagnosisWriteSuccessTests` |
| FR-REC-05 upload PDF/JPEG/PNG up to 10 MB | `ReportsController`, `ReportFileValidator` | `ReportUploadEndpointTests`, `ReportFileValidatorTests` |
| FR-REC-06 validate and store privately under a random name | `ReportFileValidator`, `LocalReportStorage`, `ReportStoragePath` | `LocalReportStorageTests`, `RecordFilePrivacyTests` |
| FR-REC-07 patient history at any time | `MyHistoryController`, `RecordHistoryService` | `RecordHistoryEndpointTests` |
| FR-REC-08 download own report / doctor with grant | `ReportsController`, `ReportDownloadService` | `ReportDownloadEndpointTests` |
| FR-REC-09 permanence and corrections | `Restrict` FKs, filtered unique indexes, `RecordImmutabilityInterceptor`; correction write endpoint not shipped | `RecordConstraintTests`, `RecordImmutabilityInterceptorTests` |
| FR-REC-10 refuse a doctor after the grant ended | Grant checker and required-grant filter | `DiagnosisWriteEndpointTests`, `RecordHistoryEndpointTests` |
| FR-PRV-04 / NFR-SEC-05 encrypted diagnosis text | `IDiagnosisProtector`, `ClinicalTextProtector` | `DiagnosisProtectorTests`, `DiagnosisTextLeakTests` |
| FR-PRV-05 checked download, no public link | `ReportDownloadService`, storage path rules | `ReportDownloadEndpointTests`, `RecordFilePrivacyTests` |
| NFR-SEC-09 upload restrictions | `ReportFileValidator`, request limit attribute | `ReportUploadEndpointTests`, `ReportFileValidatorTests` |
| NFR-PRF-04 paging 20 / 50 | `RecordHistoryQuery`, `RecordHistoryQueryValidator` | `RecordHistoryEndpointTests` |
| NFR-SEC-10 / NFR-PRI-01/02 negative matrix and grant scope | Role and grant checks on all six endpoints | The integration suites in section 8 |

## 12. Module-owner sign-off

- [ ] Every endpoint in section 5 exists on `main` with the stated route and role.
- [ ] Every requirement row in section 11 points at a real file.
- [ ] No planned feature is presented as shipped; the correction gap is stated.
- [ ] The Docker section matches `docker-compose.yml` and `docs/operations/docker.md`.
- [ ] Unit-level tests pass on the stated baseline, and the integration tests pass in CI or on a
      Docker-equipped machine.
- [ ] The three slides fit the agreed presentation time.

Module owner: ____________________  Date: __________

Reviewer: ________________________  Date: __________
