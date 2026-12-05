# Load balancer and API scale-out — design note

- **Status:** Design note, proposed 2026-11-29 for MP-107. It is not an accepted decision and nothing in it is
  implemented: no code, Compose service, package or migration changes.
- **Date:** 2026-11-29
- **Affects:** deployment topology, the in-memory rate limiter (ADR-0007), the Data Protection key ring (ADR-0007),
  report storage (ADR-0015), the demo seeder and the Docker Compose stack (MP-99…MP-104)
- **Decision record:** if the team decides to implement this, promote it to an ADR in
  `docs/architecture/decisions/` before writing code (AGENTS.md §3). This note is the input to that decision.

## Context

MP-107 asks whether a load balancer is worth adding before the 11 Dec 2026 release. The question is really about
running more than one API instance, because a load balancer in front of a single instance adds a hop and no capacity.

Today the supported deployment is **one API process and one SQL Server**. The optional Compose stack (MP-99…MP-104)
runs SQL Server, a one-shot migration container and one API container; the Angular frontend runs separately. The
single instance is deliberate: the demo is a single-machine walkthrough, and SQL Server already needs about 2 GB.

Most of the API is already safe to replicate:

- Access tokens are stateless JWTs; any instance can validate the signature.
- Refresh tokens, appointments, grants, QR/code credentials, diagnoses, prescriptions, reports metadata and audit
  rows are all in SQL Server, not in process memory.
- There is no in-memory authentication session and no server-side session state, so sticky sessions are not needed
  for correctness of login or of the grant check.

Four things are **not** shared, and each one breaks a different promise when a second instance appears:

| # | Single-instance assumption | Where it lives | What breaks with two instances |
|---|---|---|---|
| 1 | The fixed-window rate limiter is in memory, per process | ADR-0007 decision 4; `platform-hardening.md` §1 | Each replica enforces its own budget. Login, password reset, QR approval and code verification effectively get N times the configured allowance, and a caller can alternate instances. |
| 2 | The Data Protection key ring is a local filesystem path | ADR-0007 decision 5; `DataProtection:KeysPath` | An instance with a different ring cannot decrypt diagnosis text written by the other. Losing the ring already makes existing text unreadable; two rings make half the record unreadable on each instance. |
| 3 | Report files are on a local filesystem path | ADR-0015 decision 6; `Reports:Storage:RootPath` | An upload handled by instance A is invisible to instance B, so the download route answers `404` for a file that exists. |
| 4 | The synthetic demo seeder runs at API startup in Development | `DemoDataSeeder`; `Program.cs` | Two instances start the seeder at the same time. The seeder is idempotent in sequence, but concurrent starts can race on unique rows; only one process should own seeding. |

Two more deployment facts matter:

- **Forwarded headers are disabled by default.** Behind a proxy that is not listed in `KnownProxies`, every IP-keyed
  limit sees the proxy's address and all clients share one bucket. Enabling `TrustAllProxies` on a reachable API is
  worse: a client can claim any address and defeat every IP-keyed limit (`platform-hardening.md` §5).
- **SQL Server is the shared state and the likely first bottleneck.** Adding API instances does not add database
  capacity. If the database is slow, a load balancer hides nothing.

Two security-sensitive mechanisms deserve an explicit check because they are already shared:

- **Refresh tokens** are hashed rows in `identity.RefreshTokens`; rotation, the seven-day lifetime, the thirty-day
  session cap and replay revocation are all database operations. Any instance can rotate or revoke any token, so a
  load balancer needs no sticky session and no shared cache. The replay rule (presenting an already-rotated token
  revokes every live token) is unchanged: a client that retries a refresh after a lost response can trigger it on one
  instance today, and a second instance does not make that worse.
- **Audit rows** are written to the shared `AuditLog` by every instance; there is no in-memory buffer, so replication
  does not add a new loss or duplication path. The client address in each row comes from the request, so behind a
  proxy it is only correct when `ForwardedHeaders` trusts that proxy. Without `KnownProxies`, every audit row records
  the proxy's address, which weakens FR-PRV-02 traceability even though the grant checks still pass.

The requirements do set a **20 concurrent user** target: NFR-PRF-01 (95% of reads under 300 ms), NFR-PRF-02 (95% of
writes under 500 ms) and NFR-PRF-05 (at least 20 users at the same time without errors). That is a small, fixed demo
target, not an elastic-capacity or high-availability requirement. One API instance is expected to serve it; the
missing evidence is a load test, not a second instance. A load balancer does not make a database-bound request
faster, and no load test currently shows the single instance misses the target.

## Decision

1. **Do not add a load balancer for the 11 Dec demo.** One API instance is the supported deployment. The release risk
   is correctness, rehearsal, the Docker proof (MP-103) and the unrun 20-user load test, not a capacity ceiling that a
   second instance would lift. A second instance would add three shared-infrastructure dependencies and a distributed
   limiter, all before the deadline, without evidence that the HTTP tier is the bottleneck.

2. **If scale-out is needed later, this is the minimum viable topology:** a TLS-terminating reverse proxy
   (nginx, Caddy or YARP) in front of N API instances, all pointed at the same SQL Server. The prerequisites are not
   optional:

   | Concern | Today | Required before a second instance |
   |---|---|---|
   | Rate limiting | In-memory, per process | A shared limiter (for example Redis) that keeps the same email+address partitions and budgets; an edge limiter is defence in depth, not a replacement. Keep the per-account lockout authoritative. |
   | Data Protection | Local directory | A shared ring (SMB/NFS/Azure Files) or an X.509 certificate shared by every instance; same versioned purpose strings |
   | Signing secrets | `Jwt:SecretKey` and `AccessCode:HmacKey` from configuration | The same values on every instance; a per-instance key would reject the other instance's tokens and codes |
   | Reports | Local directory | Shared filesystem or object storage; the random stored name and the ownership/grant check stay unchanged |
   | Seeding | Runs at API startup in Development | One migration/seed owner; API instances start with seeding disabled |
   | Migrations | One-shot `migrate` service | Exactly one owner; EF Core migrations are not safe to run concurrently |
   | Forwarded headers | Disabled | `Enabled: true` plus a `KnownProxies` entry for the proxy; `ForwardLimit` matches the proxy count |
   | TLS / HSTS | Kestrel or HTTP in the demo | TLS terminates at the proxy; `X-Forwarded-Proto` is trusted so HSTS and redirects stay correct |
   | Health | `/health` per instance | The proxy checks `/health` and removes an unhealthy instance; graceful drain on shutdown |
   | Environment | Development in Compose | `Production`, Swagger off unless explicitly exposed, a real SMTP transport |

3. **Sticky sessions are not a fix.** The API has no in-memory login or grant state, so stickiness buys nothing for
   authorization. It also does not share the key ring or the report files, and it does not make the rate-limit budget
   correct across instances: a client can reconnect, and a restart moves clients anyway.

4. **Scale up before scaling out.** If throughput is the problem, give the single instance more CPU and memory and
   tune the queries and indexes first. If SQL Server is the bottleneck, the next step is a read replica or a bigger
   database, not more API instances. A load balancer is an HTTP-tier availability tool, not a database tool.

5. **Keep the current Compose stack as the reference single-instance deployment.** A scale-out profile is a separate
   ticket, a separate load test with a stated target, and an accepted decision (an ADR, if the team proceeds). It is
   not a side effect of the Docker work.

## Why not now

- **The target is 20 concurrent users, and the evidence is a load test.** Nothing in the requirements asks for
  elastic capacity or high availability. A second instance would not fix a database-bound request or an untested
  claim; the load test required by NFR-PRF-01/02/05 is the missing artifact, and it can run against one instance.
- **It weakens the tested edge if misconfigured.** The current hardening (forwarded headers off, IP-keyed limits,
  HSTS, CORS) is covered by tests. A proxy added under deadline pressure is exactly where `TrustAllProxies` or a
  missing `KnownProxies` entry slips in.
- **It is three infrastructure projects, not one.** A shared key ring, shared report storage and a distributed
  limiter each need their own configuration, failure handling and tests. The demo does not exercise a shared version
  of any of them.
- **The demo is a single-machine walkthrough.** SQL Server already needs about 2 GB; a second API instance and a proxy
  add memory and moving parts to the machine that has to run the rehearsal.

## Implementation estimate (if a future ticket proceeds)

This estimate is for the optional scale-out, not for this note. It assumes the prerequisites in decision 2, a separate
accepted ADR and a Docker host that can run the scaled stack. It is not a commitment.

| Workstream | Estimate | Main risk |
|---|---|---|
| Shared distributed limiter (Redis) with the same email + address partitions and budgets | 2-3 days | The failure mode when Redis is unavailable; the per-account lockout must stay authoritative |
| Shared Data Protection ring (shared volume or certificate) and startup validation | 0.5-1.5 days | Key loss or rotation; the ring must be protected at rest |
| Shared report storage (shared volume first, object storage later) | 1-2 days | Atomic upload, orphan cleanup and path safety |
| nginx/TLS, forwarded headers, `KnownProxies`, health upstreams and graceful drain | 1-2 days | A spoofable client address defeats every IP-keyed limit; HSTS behind the proxy |
| One seeder/migration owner and a scale Compose profile | 0.5-1 day | Concurrent startup races; EF Core migrations are not safe to run concurrently |
| Failover test, 20-user load test and runbook | 1-2 days | The NFR-PRF-01/02/05 evidence and the rollback steps |
| ADR and team review | 0.5-1 day | A team decision, not a side effect of the Docker work |
| **Total** | **7-12 engineer-days (13 points), about two calendar weeks with review** | Not compatible with the 11 Dec 2026 demo |

## Acceptance tests for a future implementation

A future scale-out is done only when these tests pass against the scaled topology. They extend the existing
single-instance suite; they do not replace it.

1. **Topology:** the scale profile starts nginx, two API instances, one SQL Server and one migration service; both
   instances report healthy and traffic reaches both.
2. **Failover:** stopping one API instance makes nginx remove it after the configured health check; requests continue
   on the survivor and the stopped instance rejoins when restarted.
3. **Shared login budget:** alternating login attempts across both instances hit the configured budget with `429` and
   `Retry-After`; the five-failure account lockout still triggers.
4. **Shared reset and visit-access budgets:** `PasswordResetRequest`, `PasswordResetSubmit`, `QrApprove`,
   `CodeGeneration` and `CodeVerification` keep one budget across instances.
5. **Shared key ring:** a diagnosis written through instance A is readable through instance B, and existing ciphertext
   stays readable after the ring is moved.
6. **Shared reports:** a report uploaded through A downloads through B; a caller without ownership or a live grant
   still gets the uniform `404`.
7. **One seeder:** concurrent startup runs the demo seeder once; no duplicate rows or unique-constraint race.
8. **One migration owner:** only the migration service applies migrations; API instances never call
   `Database.Migrate()`.
9. **Forwarded headers:** with the proxy in `KnownProxies`, rate-limit partitions and audit rows see the client
   address; an `X-Forwarded-For` from an untrusted source is ignored.
10. **Refresh tokens:** a token issued by A refreshes on B, rotation and replay revocation work across instances, and
    logout on B ends the session for A.
11. **Audit:** each medical read/write produces exactly one audit row across instances, with the correct client
    address.
12. **Health and edge:** `/health` answers `503` when the database is down and nginx removes the instance; HSTS, CORS
    and the security headers stay correct behind the proxy.
13. **Load:** the 20-user load test meets NFR-PRF-01, NFR-PRF-02 and NFR-PRF-05 on the scaled topology and is compared
    with the single-instance baseline.

## Review and expiry

Revisit this note if any of these happens:

- A load test shows the single instance misses NFR-PRF-01, NFR-PRF-02 or NFR-PRF-05 after query/index tuning and a
  scale-up.
- A requirement or NFR adds a concurrency, throughput or availability target beyond the 20-user demo target.
- The deployment needs more than one API instance for availability, not just for a demo.
- A hosting platform puts a load balancer in front of the API by default.
- The key ring, report storage or rate limiter becomes shared for another reason.

If a trigger fires, implement the table in decision 2, run a load test with a stated target, and record the result.
Do not add a proxy without `KnownProxies` and without the shared ring, report storage and limiter.

## Consequences

- MP-107 closes as a design note. No code, Compose service, package or migration is added, and the current stack keeps
  one API instance.
- The single-instance limitation stays recorded in ADR-0007 decision 4 and, once the Docker stack lands, in the
  Compose runbook (MP-99…MP-104). `platform-hardening.md` §1 links to this note for the scale-out checklist.
- If the team later wants the load balancer, this note is the checklist and the review trigger list; implementing it
  needs its own ticket and an accepted ADR.
- The note deliberately does not choose a proxy product or a shared-storage product. Those are deployment choices
  that depend on the host, and choosing one now would be a decision without a deployment.

## Alternatives considered

- **nginx in front of one API instance.** No capacity or availability benefit, one more hop and one more config to
  secure. Rejected for the demo.
- **Two API instances with separate key rings and report directories.** Broken: diagnosis text written by one
  instance cannot be read by the other, and report downloads fail on the wrong instance. Rejected.
- **Sticky sessions only.** Does not fix the key ring, the report files or the budget multiplication. Rejected as
  insufficient.
- **A managed platform with a built-in load balancer (for example Azure App Service).** Possible later, but it still
  needs the shared ring, shared report storage and a distributed limiter, and it moves the deployment target. It is a
  separate decision, not an argument for adding a proxy now.
- **No note, just defer.** Rejected because MP-107 asks for the evaluation, and a future half-scale-out without this
  checklist is the failure mode the note exists to prevent.

## Conflict check

- **ADR-0007** — consistent. It already records the in-memory limiter as a single-instance limitation and the local
  key ring as the storage rule; this note says what has to change before that limitation is lifted.
- **ADR-0011** — unchanged. Grants are database rows and every request re-checks them; replicating the API does not
  weaken the check and does not create a second kind of grant.
- **ADR-0013** — unchanged. `/health` is already the anonymous probe a load balancer would use.
- **ADR-0015** — unchanged for one instance. Scale-out needs shared report storage, not a route or authorization
  change.
- **ADR-0009** — unchanged. Migrations stay serialized and one owner; a second API instance never migrates.
- **MP-99…MP-104 (Docker stack)** — the Compose profile stays single-instance on purpose; this note explains why and
  what a future scale-out profile would need.

## Dependencies and follow-ups

- **MP-99…MP-104** provide the reference single-instance deployment this note evaluates.
- **MP-103** (prove startup order, health and secret hygiene) is still open until a Docker host runs the stack.
- Run the 20-user load test required by NFR-PRF-01/02/05 against the single instance and record the result, as part
  of MP-106 or a dedicated ticket. If it fails, profile SQL Server and the queries before adding instances.
- If this note is accepted and scale-out is later funded: one ticket for the shared key ring, one for shared report
  storage, one for the distributed limiter, one for the proxy and forwarded headers, and one load test that records
  the target and the result.
- No package and no migration.

## Acceptance record

Proposed on 2026-11-29 for MP-107. The team has not accepted or rejected it. Until an acceptance is recorded here,
this note is not an accepted decision and the single-instance deployment remains the supported one.
