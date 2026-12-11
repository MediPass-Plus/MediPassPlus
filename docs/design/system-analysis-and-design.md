# MediPass+ — System Analysis and Design

This document is the consolidated design description of MediPass+ (D4). It is written from the code in this
repository, not from the planning prose: every number here can be checked against a file. Where a decision was
contested, the binding record is the ADR named in the text.

> **Source of truth.** If this document and the code disagree, the code wins and this document is the bug.
> `docker-compose.yml`, `src/**`, `Diagrams/*.png` and `docs/architecture/decisions/` are the primary artifacts;
> this page summarises them so the design can be reviewed as one document.

## 1. Purpose and scope

MediPass+ is a privacy-first medical history platform for a graduation project (DEPI). A doctor reads a patient's
permanent medical record **only while a visit-scoped access grant is active**. The grant is created by the patient,
not by the doctor, and it ends in three independent ways (FR-ACS-07):

1. completing the visit sets its end to **15 minutes after completion** (UC-18, US-25);
2. it is never valid for **more than 2 hours from creation** (UC-24, US-25);
3. the patient can end it **immediately** (UC-19, US-25).

A new visit always needs a new approval, and an ended grant is never reused (FR-ACS-11).

**In scope:** accounts and authentication, clinics and booking, the clinic-staff workflow, the visit-access
mechanism (QR token, six-digit code, grant lifecycle), the medical record (diagnoses, prescriptions, reports,
history), the audit trail, the admin dashboard, and the optional local Docker Compose demo stack.

**Out of scope:** a production deployment guide, cloud hosting, payments, and a routed UI for the Staff and Admin
roles.

## 2. Actors and roles

Identity owns authentication; MediPass+ owns healthcare authorization. There are exactly four roles.

| Role | Who | What the role can reach |
|---|---|---|
| `Patient` | The account holder whose record exists | Own appointments (book/cancel/reschedule), own history, own reports, own audit list, approve/reject a visit, generate the fallback code, end a grant, own profile |
| `Doctor` | A doctor with a 1:1 `clinical.Doctors` profile | Own schedule, start a visit, verify a code, write diagnoses and prescriptions, read the history **only while a grant is active**, complete a visit |
| `Staff` | A clinic employee with a 1:1 `staffadmin.ClinicStaff` profile | Own clinic's schedule, create/delete slots, book for a patient, check a patient in |
| `Admin` | An administrator with a 1:1 `staffadmin.Admins` profile | Create Doctor/Staff/Admin accounts, clinics, doctors, slots; read the counts dashboard |

Public registration is **patient-only**; Doctor, Staff and Admin accounts are created by an administrator
(FR-ACC-03). Clinic staff and admins never reach a medical endpoint, and a doctor cannot list or search patients.

### 2.1 The user-model shape (ADR-0003)

The settled shape is the one the code runs:

- one Identity entity, `ApplicationUser : IdentityUser<Guid>`, mapped to `identity.Users`;
- **no inheritance**: no class in `Domain` or `Infrastructure` derives from `ApplicationUser`;
- three 1:1 profile tables keyed by a unique `UserId` — `clinical.Doctors` (`Specialty`, `ClinicId`),
  `staffadmin.ClinicStaff` (`ClinicId`) and `staffadmin.Admins` — each with `HasOne<ApplicationUser>()` and
  `DeleteBehavior.Restrict`;
- **a patient is not a class**: a patient is an `ApplicationUser` holding the `Patient` role, and the medical record
  hangs off that account (`records.MedicalRecords`, unique `PatientId`);
- the Identity role (`identity.UserRoles` → `identity.Roles.Name`) is the single source of truth for authorization,
  the JWT role claim and the admin dashboard. `ApplicationUser.Role` is a duplicate string that only the demo seeder
  still fills; dropping it is a separate cleanup.

Consequence for the figures: `Doctor`, `ClinicStaff` and `Admin` are drawn as profile classes linked 1:1 by
`UserId`; `Patient` is not drawn as a class at all, and `dateOfBirth` has no counterpart in the code.

## 3. Architecture

Four projects, and the references only point downward:

```
MediPassPlus.Api            → Application + Infrastructure
MediPassPlus.Infrastructure → Application + Domain
MediPassPlus.Application    → Domain
MediPassPlus.Domain         → (no project references)
```

| Layer | Contains | Must not contain |
|---|---|---|
| `Domain` | Entities, enums and the state machine (`Appointment`, `AccessRequest`, `AccessGrant`, `VisitAccessCredential`, `MedicalRecord`, `Diagnosis`, `Prescription`, `Report`, `AuditLog`) | EF Core types, HTTP types, secrets |
| `Application` | Interfaces and options: `IBookingService`, `IAppointmentStatusService`, `IAccessGrantChecker`, `IAuditWriter`, `IClinicalTextProtector`, `IDiagnosisProtector`, `IReportStorage`, `ICurrentUser` | Controllers, EF configuration |
| `Infrastructure` | `MediPassDbContext`, `IEntityTypeConfiguration` classes, migrations, seeders, protectors, storage, QR/imaging, audit interceptor | HTTP concerns |
| `Api` | Controllers, DTOs, validation, rate-limit policies, middleware, Swagger | Business rules that belong in a service |

`MediPassDbContext` applies configurations with `ApplyConfigurationsFromAssembly`, so no configuration is
registered by hand. Tables exist only after `dotnet ef database update`; nothing calls `Database.Migrate()` or
`EnsureCreated()`.

**Component diagram:** [`Diagrams/MediPass_Component_Diagram.png`](../../Diagrams/MediPass_Component_Diagram.png).

## 4. Domain model

**Class diagram:** three parts plus the composite — `MediPass_Class_Diagram_Part1_Users_Clinics.png`,
`Part2_Booking_Access.png`, `Part3_Record_Chat.png`, and `MediPass_Class_Diagram_Full.png`.

| Part | Covers | Binding ADR |
|---|---|---|
| 1 — Users and clinics | `ApplicationUser`, `Role`, `UserRole`, `Doctor`, `ClinicStaff`, `Admin`, `Clinic` | ADR-0003 |
| 2 — Booking and access | `DoctorSlot`, `Appointment`, `AccessRequest`, `VisitAccessCredential`, `AccessGrant` | ADR-0001, ADR-0011 |
| 3 — Record and chat | `MedicalRecord`, `Diagnosis`, `Prescription`, `Report`, `AuditLog` | ADR-0005, ADR-0015 |

Two credential types are kept in separate rows so that each lifetime can be enforced independently (ADR-0001):
`AccessRequest` holds the request itself and `VisitAccessCredential` holds the QR token and the six-digit code.

The record rows are **append-only**: corrections are new rows linked by `SupersedesDiagnosisId` /
`SupersedesPrescriptionId`, and an EF interceptor refuses updates and deletes.

## 5. Database design

Six schemas, 22 tables: the seven Identity framework tables, our `RefreshTokens` in the same schema, and 14
tables this project owns.

| Schema | Tables |
|---|---|
| `identity` | `Users`, `Roles`, `UserRoles`, `UserClaims`, `RoleClaims`, `UserLogins`, `UserTokens`, `RefreshTokens` |
| `clinical` | `Clinics`, `Doctors`, `DoctorSlots`, `Appointments` |
| `access` | `AccessRequests`, `AccessGrants`, `VisitAccessCredentials` |
| `records` | `MedicalRecords`, `Diagnoses`, `Prescriptions`, `Reports` |
| `staffadmin` | `ClinicStaff`, `Admins` |
| `audit` | `AuditLogs` |

**Migrations: 13.** A design document that says seven is stale.

| # | Migration | What it establishes |
|---|---|---|
| 1 | `InitialCreate` | Identity tables and the first accounts schema |
| 2 | `AddRoleInApplicationUser` | The duplicate `ApplicationUser.Role` column |
| 3 | `AddClinicalSchema` | `Clinics`, `Doctors`, `DoctorSlots`, `Appointments` |
| 4 | `EnforceAppointmentDoctorSlotMatch` | An appointment may only use its own doctor's slot |
| 5 | `AddVisitAccessSchema` | `AccessRequests`, `AccessGrants`, `VisitAccessCredentials` |
| 6 | `EnforceVisitAccessScopeMatch` | Access rows may only reference their own appointment |
| 7 | `AddClinicStaffAndAdmin` | `ClinicStaff`, `Admins` |
| 8 | `AddAuditLog` | `AuditLogs` |
| 9 | `EnforceSinglePendingAccessRequest` | Filtered unique index: one pending request per appointment |
| 10 | `EnforceSingleActiveAppointmentPerSlot` | Filtered unique index `IX_Appointments_DoctorSlotId_Active` |
| 11 | `AddAppointmentStatusTimestamps` | One UTC timestamp per appointment state |
| 12 | `AddMedicalRecordSchema` | `MedicalRecords`, `Diagnoses`, `Prescriptions`, `Reports` |
| 13 | `AddRefreshTokens` | `identity.RefreshTokens` and its expiry index |

Concurrency is enforced in the database, not by hoping: filtered unique indexes make a double booking and a second
pending access request impossible, and EF concurrency tokens on `Appointment`, `AccessRequest.Status` and
`AccessGrant.EndedAtUtc` make the second writer of a race update zero rows and receive `409`.

Ciphertext columns hold diagnosis and prescription text; the store never returns plaintext, and decryption is a
separate step in the read path.

## 6. Behaviour

**Sequence diagrams:** `MediPass_Sequence_Diagram_1_Visit_Approval.png` (start visit → QR → patient approval →
grant) and `MediPass_Sequence_Diagram_2_Record_Access.png` (grant check → history read → audit).

### 6.1 Appointment state machine

The domain `Appointment` owns the only allowed transitions and records each state's UTC timestamp; every skipped or
backward transition is refused (MP-34).

```
Booked ──check-in (staff)──► CheckedIn ──start visit (doctor)──► InVisit ──complete (doctor)──► Completed
   │
   └──cancel (patient)──► Cancelled
```

### 6.2 Grant lifecycle

| Event | Effect |
|---|---|
| Patient approves the request, QR token or six-digit code | A grant is created with a two-hour cap |
| Doctor completes the visit | The grant ends 15 minutes after completion, capped by the two-hour limit |
| Patient ends the grant | Ends immediately; the doctor's next request is refused |
| Two hours elapse | Derived as `Expired` from the stored timestamps — no stored change, no job, no audit row |

Both grant-creation paths and completion take the same exclusive appointment-row claim, so an approval cannot slip
in under a completion that has already read the grant (MP-79).

### 6.3 Credentials

| Credential | Life | Stored as | Lockout |
|---|---|---|---|
| QR token | 2 minutes, single use | SHA-256 hash only | Consumed on use; revoked when the other path wins |
| Six-digit code | 5 minutes, single use | HMAC-SHA-256 under `AccessCode:HmacKey` | 5 wrong entries lock that credential permanently (FR-ACS-05) |

The code is HMAC rather than plain SHA-256 because a six-digit keyspace is precomputable. Comparison is fixed-time.

## 7. API design

26 controllers with 53 actions. 25 controllers are product surface; `WeatherForecastController` is the template
leftover and should be removed.

| Area | Controllers |
|---|---|
| Auth and accounts | `AuthController`, `AdminAccountsController`, `AdminUsersController`, `MeProfileController` |
| Clinics and booking | `ClinicsController`, `ClinicDoctorsController`, `DoctorsController`, `DoctorSlotsController`, `MyAppointmentsController`, `MyHistoryController`, `MyAuditController` |
| Visit access | `AccessRequestsController`, `AccessGrantsController`, `VisitAccessController`, `AppointmentStatusController` |
| Record | `DiagnosesController`, `PrescriptionsController`, `AppointmentHistoryController`, `ReportsController` |
| Staff | `StaffScheduleController`, `StaffSlotsController`, `StaffAppointmentsController` |
| Doctor | `DoctorScheduleController` |
| Admin | `AdminClinicsController`, `AdminDashboardController` |

The authoritative per-endpoint role matrix is `docs/development/mp-70-authorization-matrix-triage.md`; a test fails
when a new action has no row in it.

Cross-cutting contract rules:

- **Errors:** one envelope, `ProblemDetails`. A validation failure is a `ValidationProblemDetails` with an `errors`
  bag; every other refusal is a plain `ProblemDetails` with a stable title and a safe detail (ADR-0010).
- **Paging:** default 20, maximum 50, validated (NFR-PRF-04). The doctor's daily schedule is the one documented
  exception: one clinic-local day is a bounded set.
- **Time:** every stored timestamp is UTC; "today" and schedule dates use the Africa/Cairo calendar.
- **Rate limits:** `Login` (5/15 min per normalized email + client address), `PasswordResetRequest` (3/15),
  `PasswordResetSubmit` (5/15), `QrApprove` (5/15 per patient), `CodeGeneration` (3/15 per patient),
  `CodeVerification` (5/15 per doctor + appointment), `ChangePassword` (5/15 per account). A refusal is `429` with
  `Retry-After` and the shared envelope.
- **HTTP edge:** one CORS policy from `Cors:AllowedOrigins`, hardening headers on every response including `429`
  and `500`, HSTS outside Development, and forwarded headers trusted only from a configured proxy.

## 8. Security and privacy design

| Rule | Where it is enforced |
|---|---|
| Every medical read/write re-checks the grant **in the database on that request**; a JWT claim is never proof | `AccessGrantChecker`, called by the endpoint |
| Every medical read/write writes an audit row; audit rows are never updated or deleted | `IAuditWriter` + append-only interceptor |
| Diagnosis and prescription text is stored encrypted | `IClinicalTextProtector` / `IDiagnosisProtector` under versioned purposes |
| Report uploads are PDF/JPEG/PNG by media type **and** leading bytes, at most 10 MB, stored under a random name outside the repository and `wwwroot` | `POST api/records/{recordId}/reports` |
| A report is served only to its owner or a doctor with a live grant, marked `no-store`, and audited as `ReportDownloaded` | `GET api/reports/{reportId}` |
| Secrets are never logged and never committed | `docs/operations/deployment-keys.md`, gitleaks in CI |

Three secrets exist and must stay separate: the Data Protection key ring, `Jwt:SecretKey` and
`AccessCode:HmacKey`. Losing the key ring makes existing diagnosis text unreadable; that is the accepted
consequence, not a reason to invent a second mechanism.

## 9. Deployment design

The optional local stack is `docker-compose.yml`, documented in `docs/operations/docker.md`. It is a
**Development** profile, not a production deployment.

| Item | Value |
|---|---|
| Services | `sqlserver`, `migrate` (one shot, exits 0), `api` |
| Published port | `${API_PORT:-5114}` → **container port 8080** (host port is 5114; 8080 is the container port) |
| Volumes | `mssql-data`, `medipass-keys`, `medipass-reports` |
| Container paths | `/var/medipass/keys` (key ring), `/var/medipass/reports` (report storage) |
| API process user | non-root `app` |
| Frontend | **not part of the stack**; run it with `npm start` and allow its origin in `Cors:AllowedOrigins` |

Variables come from two places and must be listed separately:

**From `.env`** (names only, values never documented): `MSSQL_SA_PASSWORD`, `JWT_SECRET_KEY`,
`ACCESS_CODE_HMAC_KEY`, `DEMO_PASSWORD`, `API_PORT` (default 5114), `FRONTEND_ORIGIN` (default
`http://localhost:4200`).

**Set in `docker-compose.yml`:** `ASPNETCORE_ENVIRONMENT=Development`, `ASPNETCORE_URLS=http://+:8080`,
`DataProtection__KeysPath=/var/medipass/keys`, `Reports__Storage__RootPath=/var/medipass/reports`, and
`Cors__AllowedOrigins__0` (whose value is `FRONTEND_ORIGIN`).

**Diagram:** `Diagrams/MediPass_Docker_Topology.png` (generated from
`Diagrams/src/render_docker_topology.ps1`).

API reference: Swagger UI at `/swagger`, JSON at **`/swagger/v1/swagger.json`**. Both are mapped only in
Development or when `OpenApi:ExposeOutsideDevelopment` is `true` (default `false`).

## 10. Non-functional design

| Concern | Design |
|---|---|
| Performance | Paged reads (20/50); the booking flow's start-visit-to-first-read path is asserted under the 30-second budget (NFR-PRF-03) |
| Observability | `GET /health` reports `api` and `database` as status-only JSON (`200`/`503`); every request carries a validated `X-Correlation-ID` echoed in the response and opened as a log scope; one middleware line per request with method, path without query, status and duration |
| Logging | Structured; identifiers only — never bodies, tokens, codes, medical text, connection strings or file bytes (FR-PRV-08) |
| Tests | Domain/Application unit tests, persistence tests on SQLite, HTTP integration tests on Testcontainers SQL Server, and one end-to-end Must-have flow test |
| CI gates | Build, tests, a 50% Domain/Application coverage gate, a gitleaks scan and a negative control that must fail |

## 11. Technology stack

| Area | Choice |
|---|---|
| Runtime | .NET 10, ASP.NET Core 10 |
| Data | EF Core 10.0.14, SQL Server |
| Identity | ASP.NET Core Identity + JWT bearer 10.0.14 |
| Validation | FluentValidation 12.2.0 |
| API reference | Swashbuckle.AspNetCore 10.3.1 (single generator, ADR-0012) |
| QR | QRCoder 1.8.1; ZXing.Net 0.16.11 + SkiaSharp for camera-frame decoding |
| Frontend | Angular, standalone components, zoneless |
| Local stack | Docker Compose: SQL Server 2022, a migration runner, the API |

## 12. Decision index

There are 17 decision records in `docs/architecture/decisions/`. An accepted record is binding; ADR-0008 is
superseded by ADR-0012, and **ADR-0003 is still `Proposed` on `main`** even though the code already runs the shape
described in §2.1 — accepting it is part of closing this design document. The design points above depend on
ADR-0001 (separate credentials), ADR-0003 (user model), ADR-0005 (diagnosis relationships), ADR-0011 (grant
lifecycle), ADR-0015 (record-scoped report routes) and ADR-0016/0017 (frontend identity and token storage).

## 13. Figures to embed

| Figure | File | Status |
|---|---|---|
| Class diagram, part 1 — users and clinics | `Diagrams/MediPass_Class_Diagram_Part1_Users_Clinics.png` | Redrawn to the profile-table shape; pending merge |
| Class diagram, part 2 — booking and access | `Diagrams/MediPass_Class_Diagram_Part2_Booking_Access.png` | Current |
| Class diagram, part 3 — record and chat | `Diagrams/MediPass_Class_Diagram_Part3_Record_Chat.png` | Current |
| Class diagram, full | `Diagrams/MediPass_Class_Diagram_Full.png` | Redrawn to the profile-table shape; pending merge (source: `Diagrams/src/render_class_diagram_full.ps1`) |
| Component diagram | `Diagrams/MediPass_Component_Diagram.png` | Current |
| Sequence 1 — visit approval | `Diagrams/MediPass_Sequence_Diagram_1_Visit_Approval.png` | Current |
| Sequence 2 — record access | `Diagrams/MediPass_Sequence_Diagram_2_Record_Access.png` | Current |
| Deployment topology | `Diagrams/MediPass_Docker_Topology.png` | Current |
