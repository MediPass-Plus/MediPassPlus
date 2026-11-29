using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MediPassPlus.Application.AppointmentStatusFlow;
using MediPassPlus.Application.Audit;
using MediPassPlus.Application.Booking;
using MediPassPlus.Application.Common;
using MediPassPlus.Application.Dtos.AdminManagement;
using MediPassPlus.Application.Dtos.Auth;
using MediPassPlus.Application.Records;
using MediPassPlus.Application.Staff;
using MediPassPlus.Application.VisitAccess;
using MediPassPlus.Domain.Audit;
using MediPassPlus.Domain.Clinical;
using MediPassPlus.Domain.VisitAccess;
using MediPassPlus.Infrastructure.Persistence.Seeding;
using Microsoft.EntityFrameworkCore;
using Xunit.Abstractions;

namespace MediPassPlus.Api.IntegrationTests;

/// <summary>
/// MP-69: the whole Must-have flow over real HTTP, from the first booking to the audit trail. An administrator
/// provisions the clinic, the doctor and the clinic staff, the patient self-registers, clinic staff create the slot,
/// and then one continuous chain runs: book -> check in -> start visit -> approve access -> record a diagnosis and a
/// prescription -> read the record -> complete the visit -> end the grant. The test proves the grant is inactive after
/// completion, that the doctor's next record read is refused by the real authorization filter (no test-only bypass),
/// that every medical read/write left exactly one audit row, and that the start-visit-to-first-read path stays inside
/// the NFR-PRF-03 thirty-second budget (FR-ACS-06, FR-ACS-07, FR-ACS-09, FR-REC-02, FR-REC-03, FR-REC-04, FR-PRV-03,
/// NFR-SEC-10, NFR-PRF-03, ADR-0004, ADR-0011).
/// </summary>
/// <remarks>
/// The harness hosts the real API over its own SQL Server catalog (ADR-0006), so Identity, the access-grant filter,
/// the Data Protection protector and the append-only audit store all run the same code as a deployment. Every value is
/// synthetic: no real patient data is stored or asserted.
/// </remarks>
[Collection(IntegrationTestCollection.Name)]
public sealed class EndToEndBookingVisitRecordAuditTests : IClassFixture<MediPassApiFactory>
{
    private const string Password = MediPassApiFactory.TestPassword;
    private const string DiagnosisText = "Synthetic end-to-end diagnosis: acute bronchitis, follow-up in two weeks.";
    private const string MedicineName = "Synthetic end-to-end medicine";
    private const string Dosage = "1 tablet twice a day";
    private const string Notes = "Synthetic end-to-end notes.";

    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly MediPassApiFactory _factory;
    private readonly ITestOutputHelper _output;

    /// <summary>Initializes the test class with its own API factory, database and test output.</summary>
    /// <param name="factory">The class fixture that hosts this class's API and database.</param>
    /// <param name="output">The xUnit output used to record the measured NFR-PRF-03 latency.</param>
    public EndToEndBookingVisitRecordAuditTests(MediPassApiFactory factory, ITestOutputHelper output)
    {
        _factory = factory;
        _output = output;
    }

    [Fact]
    public async Task BookCheckInStartApproveWriteReadComplete_EndsTheGrantAndWritesTheFullAuditTrail()
    {
        var suffix = Guid.NewGuid().ToString("N");

        // The one non-HTTP step: there is no public bootstrap-admin endpoint, so the administrator account is created
        // by the factory. Every other account is created through the product's own HTTP surface below.
        var admin = await _factory.CreateUserAsync(DefaultRoles.Admin);
        using var adminClient = _factory.CreateAuthenticatedClient(admin);

        var clinic = await SendAsync<ClinicDto>(
            adminClient,
            HttpMethod.Post,
            "/api/admin/clinics",
            new CreateClinicDto($"MP-69 Clinic {suffix}", "1 Integration Way", "555-0100"),
            HttpStatusCode.Created);

        var doctorEmail = $"doctor.mp69.{suffix}@integration.medipass.test";
        var doctorAccount = await SendAsync<CreatedAccountDto>(
            adminClient,
            HttpMethod.Post,
            "/api/admin/doctors",
            new CreateDoctorDto("MP-69 Doctor", doctorEmail, Password, "General Medicine", clinic.Id),
            HttpStatusCode.Created);

        var staffEmail = $"staff.mp69.{suffix}@integration.medipass.test";
        var staffAccount = await SendAsync<CreatedAccountDto>(
            adminClient,
            HttpMethod.Post,
            "/api/admin/staff",
            new CreateStaffDto("MP-69 Staff", staffEmail, Password, clinic.Id),
            HttpStatusCode.Created);

        // The patient must self-register: only this path creates the permanent medical record the write path needs.
        var patientEmail = $"patient.mp69.{suffix}@integration.medipass.test";
        using (var anonymous = _factory.CreateClient())
        {
            using var register = await anonymous.PostAsJsonAsync(
                "/api/Auth/register",
                new RegisterDto("MP-69 Patient", patientEmail, Password, DefaultRoles.Patient));

            Assert.Equal(HttpStatusCode.OK, register.StatusCode);
        }

        var patientUserId = await FindUserIdAsync(patientEmail);
        var doctorUser = await SignInAsync(doctorAccount.UserId, doctorEmail);
        var staffUser = await SignInAsync(staffAccount.UserId, staffEmail);
        var patientUser = await SignInAsync(patientUserId, patientEmail);

        using var doctorClient = _factory.CreateAuthenticatedClient(doctorUser);
        using var staffClient = _factory.CreateAuthenticatedClient(staffUser);
        using var patientClient = _factory.CreateAuthenticatedClient(patientUser);

        // A slot that is still in the future (the booking rule) but on today's Cairo calendar (the check-in and
        // start-visit rule). In the last minute of the clinic day, the midpoint of what remains is the only start that
        // satisfies both; the staff endpoint re-validates it against its own clock.
        var slotStartUtc = NextSlotStartUtc();
        var slot = await SendAsync<StaffSlotDto>(
            staffClient,
            HttpMethod.Post,
            $"/api/staff/doctors/{doctorAccount.ProfileId}/slots",
            new CreateStaffSlotDto(slotStartUtc, slotStartUtc.AddMinutes(30)),
            HttpStatusCode.Created);

        // --- Book: the appointment is created by the patient's own HTTP booking, not seeded. ---
        var appointment = await SendAsync<AppointmentDto>(
            patientClient,
            HttpMethod.Post,
            "/api/me/appointments",
            new BookAppointmentRequest { DoctorId = doctorAccount.ProfileId, SlotId = slot.Id },
            HttpStatusCode.Created);

        Assert.Equal(AppointmentStatus.Booked.ToString(), appointment.Status);
        Assert.Equal(slot.Id, appointment.DoctorSlotId);
        Assert.Equal(doctorAccount.ProfileId, appointment.DoctorId);
        Assert.Equal(patientUserId, appointment.PatientId);

        // --- Check in: clinic staff of the doctor's own clinic. ---
        var checkedIn = await SendAsync<StaffAppointmentDto>(
            staffClient,
            HttpMethod.Post,
            $"/api/staff/appointments/{appointment.Id}/check-in",
            body: null,
            HttpStatusCode.OK);

        Assert.Equal(AppointmentStatus.CheckedIn.ToString(), checkedIn.Status);
        Assert.True(checkedIn.CheckedInAtUtc > DateTime.UtcNow.AddMinutes(-1));

        // --- Start the visit: this opens the NFR-PRF-03 window. ---
        var startedAt = Stopwatch.GetTimestamp();

        var startVisit = await SendAsync<StartVisitResponse>(
            doctorClient,
            HttpMethod.Post,
            $"/api/appointments/{appointment.Id}/start-visit",
            body: null,
            HttpStatusCode.OK);

        Assert.Equal(appointment.Id, startVisit.AppointmentId);
        Assert.NotEqual(Guid.Empty, startVisit.AccessRequestId);
        Assert.False(string.IsNullOrWhiteSpace(startVisit.QrToken));

        // --- Approve: the patient turns the pending request into the visit's grant. ---
        var grant = await SendAsync<AccessGrantResponse>(
            patientClient,
            HttpMethod.Post,
            $"/api/access-requests/{startVisit.AccessRequestId}/approve",
            body: null,
            HttpStatusCode.OK);

        Assert.NotEqual(Guid.Empty, grant.GrantId);
        Assert.Equal(startVisit.AccessRequestId, grant.AccessRequestId);
        Assert.Equal(appointment.Id, grant.AppointmentId);
        Assert.Equal(doctorAccount.ProfileId, grant.DoctorId);
        Assert.True(grant.ExpiresAtUtc > grant.GrantedAtUtc);

        var activeState = await GetAccessStateAsync(doctorClient, appointment.Id);
        Assert.Equal(grant.GrantId, activeState.GrantId);
        Assert.Equal(AccessGrantStatus.Active.ToString(), activeState.GrantStatus);
        Assert.Null(activeState.EndedAtUtc);
        Assert.True(activeState.RemainingSeconds > 0);

        // --- Write: a diagnosis and its prescription, both authorized by the active grant. ---
        var diagnosis = await SendAsync<DiagnosisResponse>(
            doctorClient,
            HttpMethod.Post,
            $"/api/appointments/{appointment.Id}/diagnoses",
            new CreateDiagnosisRequest { Description = DiagnosisText },
            HttpStatusCode.Created);

        Assert.Equal(appointment.Id, diagnosis.AppointmentId);

        var prescription = await SendAsync<PrescriptionResponse>(
            doctorClient,
            HttpMethod.Post,
            $"/api/diagnoses/{diagnosis.Id}/prescriptions",
            new CreatePrescriptionRequest
            {
                MedicineName = MedicineName,
                Dosage = Dosage,
                Notes = Notes
            },
            HttpStatusCode.Created);

        Assert.Equal(diagnosis.Id, prescription.DiagnosisId);

        // --- Read: the first authorized record read closes the NFR-PRF-03 window. ---
        var history = await SendAsync<RecordHistoryResponse>(
            doctorClient,
            HttpMethod.Get,
            $"/api/appointments/{appointment.Id}/history",
            body: null,
            HttpStatusCode.OK);

        var startVisitToFirstRead = Stopwatch.GetElapsedTime(startedAt);
        _output.WriteLine(
            "NFR-PRF-03 start-visit -> first authorised record read: {0:F0} ms (budget 30000 ms).",
            startVisitToFirstRead.TotalMilliseconds);

        Assert.True(
            startVisitToFirstRead < TimeSpan.FromSeconds(30),
            $"The first authorised record read took {startVisitToFirstRead.TotalSeconds:F1}s, over the 30s budget.");

        var recordedDiagnosis = Assert.Single(history.Diagnoses.Items, item => item.Id == diagnosis.Id);
        Assert.Equal(DiagnosisText, recordedDiagnosis.Description);

        var recordedPrescription = Assert.Single(
            recordedDiagnosis.Prescriptions,
            item => item.Id == prescription.Id);
        Assert.Equal(MedicineName, recordedPrescription.MedicineName);
        Assert.Equal(Dosage, recordedPrescription.Dosage);
        Assert.Equal(Notes, recordedPrescription.Notes);

        // --- Complete: the visit ends and the grant's end is scheduled 15 minutes out (FR-ACS-07 grace window). ---
        var completed = await SendAsync<DoctorAppointmentStatusDto>(
            doctorClient,
            HttpMethod.Post,
            $"/api/appointments/{appointment.Id}/complete",
            body: null,
            HttpStatusCode.OK);

        Assert.Equal(appointment.Id, completed.AppointmentId);
        Assert.Equal(AppointmentStatus.Completed.ToString(), completed.Status);
        Assert.InRange(completed.CompletedAtUtc, DateTime.UtcNow.AddMinutes(-1), DateTime.UtcNow.AddMinutes(1));

        var graceState = await GetAccessStateAsync(doctorClient, appointment.Id);
        Assert.Equal(grant.GrantId, graceState.GrantId);
        Assert.Equal(AccessGrantStatus.Active.ToString(), graceState.GrantStatus);
        Assert.NotNull(graceState.EndedAtUtc);
        Assert.InRange(
            graceState.EndedAtUtc.Value,
            completed.CompletedAtUtc.AddMinutes(14),
            completed.CompletedAtUtc.AddMinutes(16));
        Assert.InRange(graceState.RemainingSeconds, 840, 900);

        // --- End: the patient closes the remaining grace window, which is the "inactive after completion" proof. ---
        var ended = await SendAsync<AccessGrantEndedResponse>(
            patientClient,
            HttpMethod.Post,
            $"/api/access-grants/{grant.GrantId}/end",
            body: null,
            HttpStatusCode.OK);

        Assert.Equal(grant.GrantId, ended.GrantId);
        Assert.Equal(GrantEndReason.PatientEnded.ToString(), ended.EndReason);

        var endedState = await GetAccessStateAsync(doctorClient, appointment.Id);
        Assert.Equal(AccessGrantStatus.Ended.ToString(), endedState.GrantStatus);
        Assert.Equal(0, endedState.RemainingSeconds);

        // --- No bypass: the doctor's real history endpoint is now refused by the active-grant filter. ---
        using (var refused = await doctorClient.GetAsync($"/api/appointments/{appointment.Id}/history"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        // --- Audit: the patient's own list carries exactly the seven rows the chain must leave. ---
        var audit = await SendAsync<PagedResult<AuditLogEntryResponse>>(
            patientClient,
            HttpMethod.Get,
            "/api/me/audit?pageSize=50",
            body: null,
            HttpStatusCode.OK);

        Assert.Equal(7, audit.TotalCount);
        Assert.Equal(7, audit.Items.Count);

        AssertAuditRow(
            audit,
            AuditAction.AccessRequestCreated,
            AuditEntityType.AccessRequest,
            startVisit.AccessRequestId.ToString(),
            doctorAccount.UserId,
            expectedGrantId: null);

        AssertAuditRow(
            audit,
            AuditAction.AccessGrantCreated,
            AuditEntityType.AccessGrant,
            grant.GrantId.ToString(),
            patientUserId,
            grant.GrantId);

        AssertAuditRow(
            audit,
            AuditAction.DiagnosisCreated,
            AuditEntityType.Diagnosis,
            diagnosis.Id.ToString(),
            doctorAccount.UserId,
            grant.GrantId);

        AssertAuditRow(
            audit,
            AuditAction.PrescriptionCreated,
            AuditEntityType.Prescription,
            prescription.Id.ToString(),
            doctorAccount.UserId,
            grant.GrantId);

        AssertAuditRow(
            audit,
            AuditAction.RecordRead,
            AuditEntityType.MedicalRecord,
            history.MedicalRecordId.ToString(),
            doctorAccount.UserId,
            grant.GrantId);

        // Completion schedules the end (actor: doctor) and the patient ends it immediately (actor: patient).
        Assert.Single(
            audit.Items,
            row => row.Action == AuditAction.AccessEnded.ToString()
                && row.EntityType == AuditEntityType.AccessGrant.ToString()
                && row.EntityId == grant.GrantId.ToString()
                && row.UserId == doctorAccount.UserId
                && row.AccessGrantId == grant.GrantId);

        Assert.Single(
            audit.Items,
            row => row.Action == AuditAction.AccessEnded.ToString()
                && row.EntityType == AuditEntityType.AccessGrant.ToString()
                && row.EntityId == grant.GrantId.ToString()
                && row.UserId == patientUserId
                && row.AccessGrantId == grant.GrantId);

        // The refused read after the end must not have added a second RecordRead row.
        Assert.Single(audit.Items, row => row.Action == AuditAction.RecordRead.ToString());

        // --- The stored state backs the HTTP view. ---
        await using var db = _factory.CreateDbContext();

        var storedGrant = await db.AccessGrants.AsNoTracking()
            .SingleAsync(row => row.Id == grant.GrantId);
        Assert.Equal(GrantEndReason.PatientEnded, storedGrant.EndReason);
        Assert.NotNull(storedGrant.EndedAtUtc);
        Assert.False(storedGrant.IsActiveAt(DateTime.UtcNow));

        var storedAppointment = await db.Appointments.AsNoTracking()
            .SingleAsync(row => row.Id == appointment.Id);
        Assert.Equal(AppointmentStatus.Completed, storedAppointment.Status);
        Assert.NotNull(storedAppointment.CheckedInAtUtc);
        Assert.NotNull(storedAppointment.InVisitAtUtc);
        Assert.NotNull(storedAppointment.CompletedAtUtc);

        var storedSlot = await db.DoctorSlots.AsNoTracking()
            .SingleAsync(row => row.Id == slot.Id);
        Assert.False(storedSlot.IsAvailable);

        // The medical text is stored as ciphertext, never as the plaintext the doctor sent.
        var storedDiagnosis = await db.Diagnoses.AsNoTracking()
            .SingleAsync(row => row.Id == diagnosis.Id);
        Assert.NotEqual(DiagnosisText, storedDiagnosis.Description);
        Assert.DoesNotContain(DiagnosisText, storedDiagnosis.Description, StringComparison.Ordinal);

        // The patient owns exactly one permanent record and exactly the seven audit rows of this chain.
        Assert.Equal(1, await db.MedicalRecords.CountAsync(row => row.PatientId == patientUserId));

        var storedAudit = await db.AuditLogs.AsNoTracking()
            .Where(row => row.PatientId == patientUserId)
            .ToListAsync();

        Assert.Equal(7, storedAudit.Count);
        Assert.Equal(6, storedAudit.Count(row => row.AccessGrantId == grant.GrantId));
        Assert.Single(storedAudit, row => row.AccessGrantId == null);
    }

    /// <summary>
    /// The UTC start of a slot that is still in the future but on today's Africa/Cairo calendar, which is what both
    /// the booking rule and the check-in/start-visit rule require.
    /// </summary>
    /// <returns>The slot start in UTC.</returns>
    private DateTime NextSlotStartUtc()
    {
        var now = DateTime.UtcNow;
        var endOfClinicDayUtc = _factory.ClinicDateAtNineUtc(_factory.ClinicToday.AddDays(1)).AddHours(-9);
        var oneMinuteAhead = now.AddMinutes(1);

        return oneMinuteAhead < endOfClinicDayUtc
            ? oneMinuteAhead
            : now.Add((endOfClinicDayUtc - now) / 2);
    }

    private async Task<Guid> FindUserIdAsync(string email)
    {
        await using var db = _factory.CreateDbContext();

        return await db.Users.AsNoTracking()
            .Where(user => user.Email == email)
            .Select(user => user.Id)
            .SingleAsync();
    }

    /// <summary>Signs an account in through <c>POST api/Auth/login</c> and returns the bearer token.</summary>
    /// <param name="userId">The account identifier, so the returned test user carries its own scope.</param>
    /// <param name="email">The account email.</param>
    /// <returns>The authenticated test user.</returns>
    private async Task<TestUser> SignInAsync(Guid userId, string email)
    {
        using var client = _factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/Auth/login",
            new LoginDto(email, Password, "mp-69-integration-test"));

        var body = await response.Content.ReadAsStringAsync();
        Assert.True(
            response.StatusCode == HttpStatusCode.OK,
            $"POST /api/Auth/login returned {(int)response.StatusCode}: {body}");

        var tokens = JsonSerializer.Deserialize<AuthTokensResponse>(body, WebJson);
        Assert.NotNull(tokens);
        Assert.False(string.IsNullOrWhiteSpace(tokens!.AccessToken));

        return new TestUser(userId, email, tokens.AccessToken);
    }

    private static Task<AccessStateResponse> GetAccessStateAsync(HttpClient client, int appointmentId) =>
        SendAsync<AccessStateResponse>(
            client,
            HttpMethod.Get,
            $"/api/appointments/{appointmentId}/access-state",
            body: null,
            HttpStatusCode.OK);

    /// <summary>
    /// Sends one HTTP request and asserts its status before deserializing the body. Every step of the chain therefore
    /// fails with the status and the response body in the message, not with a null dereference.
    /// </summary>
    private static async Task<T> SendAsync<T>(
        HttpClient client,
        HttpMethod method,
        string path,
        object? body,
        HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        using var response = await client.SendAsync(request);
        var payload = await response.Content.ReadAsStringAsync();

        Assert.True(
            response.StatusCode == expected,
            $"{method} {path} returned {(int)response.StatusCode}, expected {(int)expected}: {payload}");

        var value = JsonSerializer.Deserialize<T>(payload, WebJson);
        Assert.NotNull(value);
        return value!;
    }

    private static void AssertAuditRow(
        PagedResult<AuditLogEntryResponse> audit,
        AuditAction action,
        AuditEntityType entityType,
        string entityId,
        Guid expectedUserId,
        Guid? expectedGrantId)
    {
        var row = Assert.Single(
            audit.Items,
            candidate => candidate.Action == action.ToString()
                && candidate.EntityType == entityType.ToString()
                && candidate.EntityId == entityId);

        Assert.Equal(expectedUserId, row.UserId);
        Assert.Equal(expectedGrantId, row.AccessGrantId);
        Assert.False(string.IsNullOrWhiteSpace(row.IpAddress));
    }
}
