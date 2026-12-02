namespace MediPassPlus.Application.VisitAccess;

/// <summary>
/// Thrown when the persistence layer refuses an approval because the visit closed between the decision read and the
/// commit. The API maps it exactly like a visit that was already closed when the decision started: <c>409</c> on the
/// request path and <c>410</c> on the token path (FR-ACS-03, FR-ACS-07, ADR-0011).
/// </summary>
public sealed class AccessRequestVisitNotOpenException : Exception
{
    /// <summary>Initializes a new instance with the default message.</summary>
    public AccessRequestVisitNotOpenException()
        : base("The visit is no longer open for a new access grant.")
    {
    }

    /// <summary>Initializes a new instance with a custom message.</summary>
    /// <param name="message">The conflict message.</param>
    public AccessRequestVisitNotOpenException(string message)
        : base(message)
    {
    }

    /// <summary>Initializes a new instance with a custom message and the underlying database exception.</summary>
    /// <param name="message">The conflict message.</param>
    /// <param name="innerException">The database exception that detected the conflict.</param>
    public AccessRequestVisitNotOpenException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
