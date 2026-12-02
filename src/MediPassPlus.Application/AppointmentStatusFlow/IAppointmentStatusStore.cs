namespace MediPassPlus.Application.AppointmentStatusFlow;

/// <summary>
/// The unit of work for the appointment status flow. The read side resolves the appointment, doctor, staff profile
/// and patient; the write side commits the status change and catches a lost concurrency race.
/// </summary>
public interface IAppointmentStatusStore
{
    /// <summary>
    /// Loads the appointment with its doctor and slot, the authenticated staff profile and the patient account.
    /// Returns null only when no appointment has the requested identifier.
    /// </summary>
    /// <param name="appointmentId">The appointment identifier.</param>
    /// <param name="staffUserId">The authenticated staff user account identifier.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>The tracked check-in state, or null when the appointment does not exist.</returns>
    Task<CheckInContext?> LoadForCheckInAsync(
        int appointmentId,
        Guid staffUserId,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Loads the appointment, the authenticated doctor's profile and the appointment's access grant. Returns null only
    /// when no appointment has the requested identifier.
    /// </summary>
    /// <param name="appointmentId">The appointment identifier.</param>
    /// <param name="doctorUserId">The authenticated doctor user account identifier.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>The tracked completion state, or null when the appointment does not exist.</returns>
    Task<CompleteContext?> LoadForCompleteAsync(
        int appointmentId,
        Guid doctorUserId,
        CancellationToken cancellationToken = default);

    /// <summary>Commits the staged check-in.</summary>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <exception cref="AppointmentStatusConflictException">
    /// Another request changed the appointment status first.
    /// </exception>
    Task SaveCheckInAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Commits the staged completion. The store claims the appointment row for the whole unit of work and re-reads
    /// the visit's grant under that claim, so a grant created by a concurrent approval is either seen and ended with
    /// the visit or the approval is refused (FR-ACS-07, FR-ACS-11, ADR-0011).
    /// </summary>
    /// <param name="appointmentId">The appointment whose row serializes approval against completion.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <exception cref="AppointmentStatusStaleGrantException">
    /// A grant appeared after the completion read the visit; the caller must reload and retry.
    /// </exception>
    /// <exception cref="AppointmentStatusConflictException">
    /// Another request changed the appointment status or ended its access grant first.
    /// </exception>
    Task SaveCompleteAsync(int appointmentId, CancellationToken cancellationToken = default);
}
