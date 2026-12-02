namespace MediPassPlus.Application.AppointmentStatusFlow;

/// <summary>
/// Thrown when the persistence layer detects that an access grant was created after the completion read its state.
/// The completion must reload the visit so the new grant is ended with it instead of staying active for the rest of
/// its two-hour life (FR-ACS-07, ADR-0011).
/// </summary>
public sealed class AppointmentStatusStaleGrantException : Exception
{
    /// <summary>Initializes a new instance with the default message.</summary>
    public AppointmentStatusStaleGrantException()
        : base("An access grant was created after the completion read the visit.")
    {
    }

    /// <summary>Initializes a new instance with a custom message.</summary>
    /// <param name="message">The stale-state message.</param>
    public AppointmentStatusStaleGrantException(string message)
        : base(message)
    {
    }

    /// <summary>Initializes a new instance with a custom message and the underlying database exception.</summary>
    /// <param name="message">The stale-state message.</param>
    /// <param name="innerException">The database exception that detected the stale state.</param>
    public AppointmentStatusStaleGrantException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
