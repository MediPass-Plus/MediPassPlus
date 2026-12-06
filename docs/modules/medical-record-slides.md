# Medical Record Module — D6 Slides (3 slides)

Target: **3 slides, about 3 minutes** (roughly one minute per slide). The companion document
is `docs/modules/medical-record.md`; every claim here is backed by a section there and by code on
`main` (`5d8c095`).

## Slide 1 — One permanent, append-only record per patient

**Headline:** The record is the patient's history, not the visit's notes.

**On the slide**

- `records` schema, four tables:
  - `MedicalRecords` — one row per patient (unique `PatientId`).
  - `Diagnoses` — always tied to a record **and** an appointment.
  - `Prescriptions` — zero or more per diagnosis.
  - `Reports` — record-level files with private storage metadata.
- Every foreign key is `Restrict`; there is no delete path and no in-place edit.
- Corrections use `SupersedesDiagnosisId` / `SupersedesPrescriptionId`; the old row stays visible.
- Indexes: `(MedicalRecordId, DiagnosedAtUtc)` and `(MedicalRecordId, UploadedAtUtc)` for the
  newest-first history pages.

**Figure suggestion:** a four-box ERD with the two self-references labelled "supersedes".

**Speaker notes (about 60 seconds)**

> One patient gets one permanent record, created in the same transaction as registration. A
> diagnosis always points at both the record and the appointment where it was written. Nothing in
> this module deletes or updates a clinical row: the foreign keys restrict deletes, an EF
> interceptor rejects modified or deleted rows, and a correction is a new row that points at the
> one it replaces. The old row remains visible so the history stays auditable.

## Slide 2 — Encryption path: plaintext never reaches the database

**Headline:** Clinical text is encrypted before it is stored and decrypted only after authorization.

**On the slide**

- Flow: request → plaintext validation (4,000 / 200 / 200 / 1,000 characters) →
  `ClinicalTextProtector` → ciphertext in `nvarchar(max)` → history read → grant check →
  `Unprotect` → response.
- Purposes: `MediPass.Diagnosis.v1` and `MediPass.Prescription.v1`, both on the same Data
  Protection ring.
- The key ring lives outside the repository; in Docker it is the `medipass-keys` volume.
- If the ring is lost, existing ciphertext is unreadable. That is the accepted consequence; there
  is no second encryption mechanism.
- Prescription text is encrypted too, because a medicine name in clear leaks the condition.

**Figure suggestion:** a left-to-right arrow diagram with a padlock between "API" and "SQL".

**Speaker notes (about 60 seconds)**

> The database never sees the diagnosis text. The API validates the plaintext against its limit,
> encrypts it under a versioned purpose, and stores only the payload. The same ring protects
> prescriptions under a different purpose, so a prescription value cannot be decrypted as a
> diagnosis. On a read, decryption happens after the grant check, and plaintext is never logged.
> The key ring is a deployment secret outside the repository; losing it makes old text unreadable,
> which is the documented trade-off, not something we work around with a second key.

## Slide 3 — Evidence: six endpoints, 236 tests, one honest gap

**Headline:** What is shipped on `main`, and what is not.

**On the slide**

| Surface | Route | Who |
|---|---|---|
| Write diagnosis | `POST /api/appointments/{id}/diagnoses` | Doctor + active grant |
| Write prescription | `POST /api/diagnoses/{id}/prescriptions` | Doctor + active grant |
| Doctor history | `GET /api/appointments/{id}/history` | Doctor + active grant |
| Patient history | `GET /api/me/history` | Patient (token only) |
| Upload report | `POST /api/records/{id}/reports` | Owner patient, or doctor with grant |
| Download report | `GET /api/reports/{id}` | Owner patient, or doctor with grant |

- **236 test methods** across 28 files: migration, constraints, immutability, encryption, the
  full 401/403 negative matrix, paging, upload/download and an end-to-end audit trail.
- Docker demo: `sqlserver` → `migrate` → `api`; report files in `medipass-reports`, keys in
  `medipass-keys`, API published on `${API_PORT:-5114}`; the frontend is not in the stack.
- **Not shipped:** the create endpoints do not accept a `supersedes` identifier, so the correction
  chain is a schema and read capability, not a user flow yet.

**Speaker notes (about 60 seconds)**

> Six endpoints are live and covered by the negative matrix: no token, wrong role, no grant,
> expired grant, ended grant, wrong doctor and wrong patient. The report routes answer a uniform
> 404 so they never confirm that a file exists. The suite has 236 test methods in the record area,
> including an end-to-end booking-to-audit test. The one gap I want to state clearly: the database
> and the history response support corrections, but there is no correction write endpoint yet. We
> did not present it as done.

## Timing and delivery checklist

- Slide 1: 60 s — schema and invariants.
- Slide 2: 60 s — encryption path and key ring.
- Slide 3: 60 s — endpoints, test evidence, limitation.
- Keep one sentence for the frontend: it is a separate slice and is not part of this backend
  evidence or the Docker stack.
- Do not demo a correction flow; it does not exist yet.
