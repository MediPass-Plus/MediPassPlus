using MediPassPlus.Application.VisitAccess;
using MediPassPlus.Domain.Clinical;
using MediPassPlus.Domain.Identity;
using MediPassPlus.Domain.VisitAccess;
using MediPassPlus.Infrastructure.Persistence;
using MediPassPlus.Infrastructure.Persistence.Audit;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace MediPassPlus.Infrastructure.Tests.VisitAccess;

public class AccessCodeStoreTests
{
    private static readonly DateTime Start = new(2026, 11, 8, 9, 0, 0, DateTimeKind.Utc);
    private static readonly byte[] HmacKey =
        Enumerable.Range(0, 32).Select(value => (byte)value).ToArray();

    [Fact]
    public async Task LoadAsync_ReturnsTheScopedAppointmentRequestsAndCredentials()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new MediPassDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var graph = await SeedGraphAsync(db, includeCode: true, includeQr: true);
        var store = new AccessCodeStore(db);

        var context = await store.LoadAsync(
            graph.AppointmentId,
            graph.DoctorId,
            graph.PatientId,
            CancellationToken.None);

        Assert.NotNull(context);
        Assert.Equal(graph.AppointmentId, context.Appointment.Id);
        Assert.NotNull(context.Appointment.DoctorSlot);
        var request = Assert.Single(context.Requests);
        Assert.Equal(graph.RequestId, request.Id);
        Assert.Equal(2, context.Credentials.Count);
        Assert.Contains(context.Credentials, credential => credential.Type == VisitCredentialType.NumericCode);
        Assert.Contains(context.Credentials, credential => credential.Type == VisitCredentialType.QrToken);
    }

    [Fact]
    public async Task LoadAsync_ForAnotherDoctorOrPatient_ReturnsNull()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new MediPassDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var graph = await SeedGraphAsync(db, includeCode: false, includeQr: false);
        var store = new AccessCodeStore(db);

        Assert.Null(await store.LoadAsync(
            graph.AppointmentId,
            graph.DoctorId + 1,
            graph.PatientId,
            CancellationToken.None));
        Assert.Null(await store.LoadAsync(
            graph.AppointmentId,
            graph.DoctorId,
            Guid.NewGuid(),
            CancellationToken.None));
    }

    [Fact]
    public async Task SaveCredentialAsync_WhenASecondLiveCodeIsInserted_MapsTheUniqueIndexToAConflict()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new MediPassDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var graph = await SeedGraphAsync(db, includeCode: true, includeQr: false);
        var store = new AccessCodeStore(db);
        var duplicate = VisitAccessCredential.Create(
            graph.RequestId,
            VisitCredentialType.NumericCode,
            new HmacAccessCodeHasher(HmacKey).Hash("123456"),
            Start.AddMinutes(1));
        store.AddCredential(duplicate);

        await Assert.ThrowsAsync<AccessCodeConflictException>(
            () => store.SaveCredentialAsync(CancellationToken.None));
    }

    [Fact]
    public async Task SaveVerificationAsync_WhenTheAppointmentAlreadyHasAGrant_MapsTheUniqueIndexToAConflict()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        Graph graph;
        await using (var seedDb = new MediPassDbContext(options))
        {
            await seedDb.Database.EnsureCreatedAsync();

            graph = await SeedGraphAsync(seedDb, includeCode: false, includeQr: false);
            var firstRequest = await seedDb.AccessRequests
                .SingleAsync(candidate => candidate.Id == graph.RequestId);
            firstRequest.Approve();
            await seedDb.SaveChangesAsync();

            var firstAppointment = await seedDb.Appointments
                .SingleAsync(candidate => candidate.Id == graph.AppointmentId);
            seedDb.AccessGrants.Add(AccessGrant.Create(firstRequest, firstAppointment, Start));
            await seedDb.SaveChangesAsync();
        }

        // A second context stands in for the concurrent request: its first grant is already committed, so a second
        // grant for the same appointment must be rejected by the one-grant-per-appointment index (FR-ACS-11).
        await using var db = new MediPassDbContext(options);
        var appointment = await db.Appointments.SingleAsync(candidate => candidate.Id == graph.AppointmentId);
        var doctor = await db.Doctors.SingleAsync(candidate => candidate.Id == graph.DoctorId);
        var secondRequest = AccessRequest.Create(appointment, doctor, Start.AddMinutes(1));
        secondRequest.Approve();
        db.AccessRequests.Add(secondRequest);
        await db.SaveChangesAsync();

        var store = new AccessCodeStore(db);
        store.AddGrant(AccessGrant.Create(secondRequest, appointment, Start.AddMinutes(2)));

        await Assert.ThrowsAsync<AccessCodeConflictException>(
            () => store.SaveVerificationAsync(graph.AppointmentId, CancellationToken.None));
    }

    [Fact]
    public async Task SaveCredentialAsync_StoresOnlyTheHmacOfTheGeneratedCode()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var db = new MediPassDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var graph = await SeedGraphAsync(db, includeCode: false, includeQr: false);
        var hasher = new HmacAccessCodeHasher(HmacKey);
        var code = "042915";
        var store = new AccessCodeStore(db);
        store.AddCredential(VisitAccessCredential.Create(
            graph.RequestId,
            VisitCredentialType.NumericCode,
            hasher.Hash(code),
            Start));

        await store.SaveCredentialAsync(CancellationToken.None);

        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT SecretHash FROM VisitAccessCredentials;";
        await using var reader = await command.ExecuteReaderAsync();

        Assert.True(await reader.ReadAsync());
        var storedSecret = reader.GetString(0);
        Assert.Equal(hasher.Hash(code), storedSecret);
        Assert.NotEqual(code, storedSecret);
        Assert.DoesNotContain(code, storedSecret, StringComparison.Ordinal);
        Assert.False(await reader.ReadAsync());

        await reader.DisposeAsync();

        await using var columnsCommand = connection.CreateCommand();
        columnsCommand.CommandText = "SELECT name FROM pragma_table_info('VisitAccessCredentials');";
        await using var columnsReader = await columnsCommand.ExecuteReaderAsync();
        var columns = new List<string>();
        while (await columnsReader.ReadAsync())
        {
            columns.Add(columnsReader.GetString(0));
        }

        Assert.Contains("SecretHash", columns);
        Assert.DoesNotContain("Code", columns);
        Assert.DoesNotContain("PlaintextCode", columns);
    }

    [Fact]
    public async Task RegisterFailedAttemptAsync_CountsEveryEntryAndLocksOnTheFifth()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        var graph = await SeedGraphAsync(options, includeCode: true, includeQr: false);
        var credentialId = await FindCodeCredentialIdAsync(options, graph);

        await using (var db = new MediPassDbContext(options))
        {
            var store = new AccessCodeStore(db);

            for (var attempt = 1; attempt <= VisitAccessCredential.MaxFailedAttempts; attempt++)
            {
                var outcome = await store.RegisterFailedAttemptAsync(
                    credentialId,
                    Start,
                    CancellationToken.None);

                Assert.Equal(AccessCodeFailedAttemptOutcome.Recorded, outcome);
            }

            Assert.Equal(
                AccessCodeFailedAttemptOutcome.AlreadyLocked,
                await store.RegisterFailedAttemptAsync(credentialId, Start, CancellationToken.None));
        }

        await using var assertionDb = new MediPassDbContext(options);
        var credential = await assertionDb.VisitAccessCredentials.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == credentialId);

        Assert.Equal(VisitAccessCredential.MaxFailedAttempts, credential.FailedAttempts);
        Assert.Equal(Start, credential.LockedAtUtc);
    }

    [Fact]
    public async Task RegisterFailedAttemptAsync_WhenTheCodeIsExpired_ReturnsUnavailableWithoutCounting()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        var graph = await SeedGraphAsync(options, includeCode: true, includeQr: false);
        var credentialId = await FindCodeCredentialIdAsync(options, graph);

        await using var db = new MediPassDbContext(options);
        var store = new AccessCodeStore(db);

        var outcome = await store.RegisterFailedAttemptAsync(
            credentialId,
            Start.AddMinutes(5),
            CancellationToken.None);

        Assert.Equal(AccessCodeFailedAttemptOutcome.Unavailable, outcome);

        var credential = await db.VisitAccessCredentials.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == credentialId);
        Assert.Equal(0, credential.FailedAttempts);
        Assert.Null(credential.LockedAtUtc);
    }

    [Fact]
    public async Task RegisterFailedAttemptAsync_WhenTheCodeWasConsumed_ReturnsUnavailableWithoutCounting()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        var graph = await SeedGraphAsync(options, includeCode: true, includeQr: false);
        var credentialId = await FindCodeCredentialIdAsync(options, graph);

        await using (var seedDb = new MediPassDbContext(options))
        {
            var credential = await seedDb.VisitAccessCredentials
                .SingleAsync(candidate => candidate.Id == credentialId);
            credential.Consume(Start);
            await seedDb.SaveChangesAsync();
        }

        await using var db = new MediPassDbContext(options);
        var store = new AccessCodeStore(db);

        var outcome = await store.RegisterFailedAttemptAsync(
            credentialId,
            Start,
            CancellationToken.None);

        Assert.Equal(AccessCodeFailedAttemptOutcome.Unavailable, outcome);

        var consumed = await db.VisitAccessCredentials.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == credentialId);
        Assert.Equal(0, consumed.FailedAttempts);
        Assert.Null(consumed.LockedAtUtc);
    }

    [Fact]
    public async Task VerifyAsync_WhenTheVisitCompletesBeforeTheGrantCommits_ReturnsConflictAndCreatesNoGrant()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<MediPassDbContext>()
            .UseSqlite(connection)
            .Options;

        Graph graph;
        Guid doctorUserId;
        await using (var seedDb = new MediPassDbContext(options))
        {
            await seedDb.Database.EnsureCreatedAsync();
            graph = await SeedGraphAsync(seedDb, includeCode: true, includeQr: false);

            // The race applies once the visit is in progress: the doctor can complete it while the patient's code is
            // being verified. A checked-in visit cannot be completed, so it is not the interleaving under test.
            var seededAppointment = await seedDb.Appointments
                .SingleAsync(candidate => candidate.Id == graph.AppointmentId);
            seededAppointment.Status = AppointmentStatus.InVisit;
            await seedDb.SaveChangesAsync();

            doctorUserId = await seedDb.Doctors
                .Where(candidate => candidate.Id == graph.DoctorId)
                .Select(candidate => candidate.UserId)
                .SingleAsync();
        }

        var timeProvider = new FixedTimeProvider(new DateTimeOffset(Start.AddMinutes(1), TimeSpan.Zero));

        await using var verificationDb = new MediPassDbContext(options);
        await using var competing = new MediPassDbContext(options);
        var interleavingStore = new InterleavingCodeStore(
            new AccessCodeStore(verificationDb),
            async () =>
            {
                // The doctor completes the visit after the verification read the open visit but before it wrote the
                // grant. The claim must refuse the grant instead of leaving it active past completion.
                var competingAppointment = await competing.Appointments
                    .SingleAsync(candidate => candidate.Id == graph.AppointmentId);
                Assert.True(competingAppointment.TryComplete(Start.AddSeconds(30)));
                await competing.SaveChangesAsync();
            });

        var service = new AccessCodeVerificationService(
            new VisitAccessScopeService(new VisitAccessScopeStore(verificationDb)),
            interleavingStore,
            new HmacAccessCodeHasher(HmacKey),
            new AuditWriter(verificationDb, timeProvider),
            timeProvider);

        var result = await service.VerifyAsync(
            graph.AppointmentId,
            doctorUserId,
            "042915",
            ipAddress: "203.0.113.10");

        Assert.False(result.IsSuccess);
        Assert.Equal(AccessCodeVerificationFailure.RequestConflict, result.Failure);

        await using var verify = new MediPassDbContext(options);
        Assert.Empty(await verify.AccessGrants.ToListAsync());
        Assert.Empty(await verify.AuditLogs.ToListAsync());
        Assert.Equal(
            AppointmentStatus.Completed,
            (await verify.Appointments.SingleAsync(candidate => candidate.Id == graph.AppointmentId)).Status);
        Assert.Equal(
            AccessRequestStatus.Pending,
            (await verify.AccessRequests.SingleAsync(candidate => candidate.Id == graph.RequestId)).Status);

        // The losing write must not consume or revoke the code.
        var storedCredential = await verify.VisitAccessCredentials
            .SingleAsync(candidate => candidate.AccessRequestId == graph.RequestId
                && candidate.Type == VisitCredentialType.NumericCode);
        Assert.Null(storedCredential.ConsumedAtUtc);
        Assert.Null(storedCredential.RevokedAtUtc);
    }

    private static async Task<Graph> SeedGraphAsync(
        DbContextOptions<MediPassDbContext> options,
        bool includeCode,
        bool includeQr)
    {
        await using var db = new MediPassDbContext(options);
        await db.Database.EnsureCreatedAsync();

        return await SeedGraphAsync(db, includeCode, includeQr);
    }

    private static async Task<Guid> FindCodeCredentialIdAsync(
        DbContextOptions<MediPassDbContext> options,
        Graph graph)
    {
        await using var db = new MediPassDbContext(options);

        return await db.VisitAccessCredentials
            .Where(candidate => candidate.AccessRequestId == graph.RequestId
                && candidate.Type == VisitCredentialType.NumericCode)
            .Select(candidate => candidate.Id)
            .SingleAsync();
    }

    private static async Task<Graph> SeedGraphAsync(
        MediPassDbContext db,
        bool includeCode,
        bool includeQr)
    {
        var doctorUserId = Guid.NewGuid();
        var patientId = Guid.NewGuid();

        db.Users.AddRange(
            NewUser(doctorUserId, "doctor@example.test", "Doctor"),
            NewUser(patientId, "patient@example.test", "Patient"));

        db.Clinics.Add(new Clinic { Id = 1, Name = "Test clinic", Address = "Test address" });
        db.Doctors.Add(new Doctor
        {
            Id = 7,
            UserId = doctorUserId,
            Specialty = "General",
            ClinicId = 1
        });
        db.DoctorSlots.Add(new DoctorSlot
        {
            Id = 1,
            DoctorId = 7,
            StartTimeUtc = Start,
            EndTimeUtc = Start.AddMinutes(30)
        });

        var appointment = new Appointment
        {
            Id = 42,
            PatientId = patientId,
            DoctorId = 7,
            DoctorSlotId = 1,
            Status = AppointmentStatus.CheckedIn,
            CreatedAtUtc = Start.AddDays(-1)
        };
        db.Appointments.Add(appointment);

        var doctor = db.Doctors.Local.Single(candidate => candidate.Id == 7);
        var request = AccessRequest.Create(appointment, doctor, Start.AddMinutes(-5));
        db.AccessRequests.Add(request);

        var hasher = new HmacAccessCodeHasher(HmacKey);
        if (includeCode)
        {
            db.VisitAccessCredentials.Add(VisitAccessCredential.Create(
                request.Id,
                VisitCredentialType.NumericCode,
                hasher.Hash("042915"),
                Start.AddMinutes(-1)));
        }

        if (includeQr)
        {
            db.VisitAccessCredentials.Add(VisitAccessCredential.Create(
                request.Id,
                VisitCredentialType.QrToken,
                QrTokenGenerator.Hash("test-qr-token"),
                Start.AddMinutes(-1)));
        }

        await db.SaveChangesAsync();

        return new Graph(appointment.Id, doctor.Id, patientId, request.Id);
    }

    private static ApplicationUser NewUser(Guid id, string email, string role) =>
        new()
        {
            Id = id,
            UserName = email,
            NormalizedUserName = email.ToUpperInvariant(),
            Email = email,
            NormalizedEmail = email.ToUpperInvariant(),
            FullName = role + " User",
            Role = role,
            IsActive = true
        };

    private sealed class InterleavingCodeStore : IAccessCodeStore
    {
        private readonly IAccessCodeStore _inner;
        private readonly Func<Task> _beforeVerificationSave;
        private bool _fired;

        public InterleavingCodeStore(IAccessCodeStore inner, Func<Task> beforeVerificationSave)
        {
            _inner = inner;
            _beforeVerificationSave = beforeVerificationSave;
        }

        public Task<AccessCodeContext?> LoadAsync(
            int appointmentId,
            int doctorId,
            Guid patientId,
            CancellationToken cancellationToken = default) =>
            _inner.LoadAsync(appointmentId, doctorId, patientId, cancellationToken);

        public void AddCredential(VisitAccessCredential credential) => _inner.AddCredential(credential);

        public Task<AccessCodeFailedAttemptOutcome> RegisterFailedAttemptAsync(
            Guid credentialId,
            DateTime utcNow,
            CancellationToken cancellationToken = default) =>
            _inner.RegisterFailedAttemptAsync(credentialId, utcNow, cancellationToken);

        public void AddGrant(AccessGrant grant) => _inner.AddGrant(grant);

        public Task SaveCredentialAsync(CancellationToken cancellationToken = default) =>
            _inner.SaveCredentialAsync(cancellationToken);

        public async Task SaveVerificationAsync(
            int appointmentId,
            CancellationToken cancellationToken = default)
        {
            if (!_fired)
            {
                _fired = true;
                await _beforeVerificationSave();
            }

            await _inner.SaveVerificationAsync(appointmentId, cancellationToken);
        }
    }

    private sealed class FixedTimeProvider : TimeProvider
    {
        private readonly DateTimeOffset _now;

        public FixedTimeProvider(DateTimeOffset now) => _now = now;

        public override DateTimeOffset GetUtcNow() => _now;
    }

    private sealed record Graph(int AppointmentId, int DoctorId, Guid PatientId, Guid RequestId);
}
