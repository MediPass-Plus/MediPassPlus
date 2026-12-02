using MediPassPlus.Domain.Clinical;
using Microsoft.EntityFrameworkCore;

namespace MediPassPlus.Infrastructure.Persistence;

/// <summary>
/// Serializes the two writes that decide whether a visit's record is reachable: creating the access grant and
/// completing the visit. Both run one of these self-updates inside their transaction, so the first writer holds the
/// appointment row until it commits and the second writer reads the committed state. The update deliberately writes
/// the same status; it takes the row lock without changing the state (FR-ACS-07, FR-ACS-11, ADR-0011).
/// </summary>
internal static class AppointmentRowLock
{
    /// <summary>Claims an appointment that can still receive a grant.</summary>
    /// <param name="context">The current unit of work.</param>
    /// <param name="appointmentId">The appointment identifier.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>True when the row was still checked in or in visit and is now locked until commit.</returns>
    public static async Task<bool> TryClaimOpenVisitAsync(
        MediPassDbContext context,
        int appointmentId,
        CancellationToken cancellationToken)
    {
        var claimed = await context.Appointments
            .Where(appointment => appointment.Id == appointmentId
                && (appointment.Status == AppointmentStatus.CheckedIn
                    || appointment.Status == AppointmentStatus.InVisit))
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(
                    appointment => appointment.Status,
                    appointment => appointment.Status),
                cancellationToken);

        return claimed == 1;
    }

    /// <summary>Claims an appointment that a doctor is completing.</summary>
    /// <param name="context">The current unit of work.</param>
    /// <param name="appointmentId">The appointment identifier.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>True when the row was still in visit and is now locked until commit.</returns>
    public static async Task<bool> TryClaimInVisitAsync(
        MediPassDbContext context,
        int appointmentId,
        CancellationToken cancellationToken)
    {
        var claimed = await context.Appointments
            .Where(appointment => appointment.Id == appointmentId
                && appointment.Status == AppointmentStatus.InVisit)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(
                    appointment => appointment.Status,
                    appointment => appointment.Status),
                cancellationToken);

        return claimed == 1;
    }
}
