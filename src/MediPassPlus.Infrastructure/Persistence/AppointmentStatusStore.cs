using MediPassPlus.Application.AppointmentStatusFlow;
using MediPassPlus.Domain.Clinical;
using MediPassPlus.Domain.Identity;
using MediPassPlus.Domain.StaffAdmin;
using MediPassPlus.Domain.VisitAccess;
using Microsoft.EntityFrameworkCore;

namespace MediPassPlus.Infrastructure.Persistence;

/// <summary>
/// The EF Core unit of work for the appointment status flow. The read side resolves the appointment with its doctor
/// and slot, the authenticated staff profile and the patient account; the write side maps a lost concurrency race to
/// <see cref="AppointmentStatusConflictException"/> (FR-BKG-08, NFR-REL-03). The race can be lost to another request
/// that changed the appointment status or ended the visit's access grant first (FR-ACS-09).
/// </summary>
public sealed class AppointmentStatusStore : IAppointmentStatusStore
{
    private readonly MediPassDbContext _context;

    /// <summary>Initializes a new instance of the <see cref="AppointmentStatusStore"/> class.</summary>
    /// <param name="context">The application database context.</param>
    public AppointmentStatusStore(MediPassDbContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        _context = context;
    }

    /// <inheritdoc />
    public async Task<CheckInContext?> LoadForCheckInAsync(
        int appointmentId,
        Guid staffUserId,
        CancellationToken cancellationToken = default)
    {
        var appointment = await _context.Appointments
            .Include(appointment => appointment.Doctor)
            .Include(appointment => appointment.DoctorSlot)
            .SingleOrDefaultAsync(
                appointment => appointment.Id == appointmentId,
                cancellationToken);

        if (appointment is null)
        {
            return null;
        }

        var staff = await _context.ClinicStaff
            .SingleOrDefaultAsync(staff => staff.UserId == staffUserId, cancellationToken);

        var patient = await _context.Users
            .SingleOrDefaultAsync(user => user.Id == appointment.PatientId, cancellationToken);

        return new CheckInContext(appointment, appointment.Doctor, staff, patient);
    }

    /// <inheritdoc />
    public async Task<CompleteContext?> LoadForCompleteAsync(
        int appointmentId,
        Guid doctorUserId,
        CancellationToken cancellationToken = default)
    {
        var appointment = await _context.Appointments
            .SingleOrDefaultAsync(
                appointment => appointment.Id == appointmentId,
                cancellationToken);

        if (appointment is null)
        {
            return null;
        }

        var doctor = await _context.Doctors
            .SingleOrDefaultAsync(doctor => doctor.UserId == doctorUserId, cancellationToken);

        // Completion may end the visit's grant; the schema allows at most one grant per appointment (ADR-0011).
        var grant = await _context.AccessGrants
            .SingleOrDefaultAsync(grant => grant.AppointmentId == appointmentId, cancellationToken);

        return new CompleteContext(appointment, doctor, grant);
    }

    /// <inheritdoc />
    public async Task SaveCheckInAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            // Appointment.Status and AccessGrant.EndedAtUtc are concurrency tokens: another request checked in,
            // completed the same row, or ended the visit's grant first. The earlier write always stands.
            throw MapConflict(exception);
        }
    }

    /// <inheritdoc />
    public async Task SaveCompleteAsync(int appointmentId, CancellationToken cancellationToken = default)
    {
        try
        {
            await VisitWriteTransaction.ExecuteAsync(
                _context,
                async () =>
                {
                    // The claim comes first and is held to commit: an approval must run either before this
                    // completion reads the grant (and then the grant is ended with the visit) or after the visit is
                    // completed (and then its own claim fails). Without it, an approval could insert a grant after
                    // this completion read "no grant" and leave it active for the rest of its two-hour life
                    // (FR-ACS-07, ADR-0011).
                    if (!await AppointmentRowLock.TryClaimInVisitAsync(
                        _context,
                        appointmentId,
                        cancellationToken))
                    {
                        throw new AppointmentStatusConflictException(
                            "Another request changed the appointment status first.");
                    }

                    await ThrowIfGrantAppearedAfterLoadAsync(appointmentId, cancellationToken);

                    await _context.SaveChangesAsync(cancellationToken);
                },
                cancellationToken);
        }
        catch (AppointmentStatusStaleGrantException)
        {
            // The snapshot predates the grant. Drop it so the retry loads the visit and its grant together.
            _context.ChangeTracker.Clear();
            throw;
        }
        catch (DbUpdateConcurrencyException exception)
        {
            // Appointment.Status and AccessGrant.EndedAtUtc are concurrency tokens: another request checked in,
            // completed the same row, or ended the visit's grant first. The earlier write always stands.
            throw MapConflict(exception);
        }
    }

    private async Task ThrowIfGrantAppearedAfterLoadAsync(
        int appointmentId,
        CancellationToken cancellationToken)
    {
        var storedGrantId = await _context.AccessGrants
            .AsNoTracking()
            .Where(grant => grant.AppointmentId == appointmentId)
            .Select(grant => (Guid?)grant.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (storedGrantId is null)
        {
            return;
        }

        var wasLoaded = _context.ChangeTracker.Entries<AccessGrant>()
            .Any(entry => entry.State != EntityState.Deleted && entry.Entity.Id == storedGrantId);

        if (!wasLoaded)
        {
            throw new AppointmentStatusStaleGrantException();
        }
    }

    private static AppointmentStatusConflictException MapConflict(DbUpdateConcurrencyException exception)
    {
        var grantConflicted = exception.Entries.Any(entry => entry.Entity is AccessGrant);

        return new AppointmentStatusConflictException(
            grantConflicted
                ? "Another request ended the visit's access grant first."
                : "Another request changed the appointment status first.",
            exception);
    }
}
