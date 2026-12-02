using MediPassPlus.Domain.VisitAccess;

namespace MediPassPlus.Application.VisitAccess;

/// <summary>
/// The unit of work for the six-digit fallback: loading the tracked appointment, requests and credentials, staging a
/// new code or the grant a successful verification creates, and committing the changes together.
/// </summary>
public interface IAccessCodeStore
{
    /// <summary>
    /// Loads the tracked appointment, its slot, requests and credentials for a verified scope, or null when the
    /// appointment no longer matches.
    /// </summary>
    /// <param name="appointmentId">The appointment identifier.</param>
    /// <param name="doctorId">The appointment's doctor identifier.</param>
    /// <param name="patientId">The appointment's patient user identifier.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>The tracked access-code state, or null when it cannot be resolved.</returns>
    Task<AccessCodeContext?> LoadAsync(
        int appointmentId,
        int doctorId,
        Guid patientId,
        CancellationToken cancellationToken = default);

    /// <summary>Stages a new numeric-code credential.</summary>
    /// <param name="credential">The credential to add.</param>
    void AddCredential(VisitAccessCredential credential);

    /// <summary>
    /// Atomically records a wrong six-digit entry and sets the lock on the fifth one (FR-ACS-05). The increment and
    /// the lock are one conditional database update, so concurrent wrong entries cannot lose an increment or leave
    /// the credential unlocked below the limit.
    /// </summary>
    /// <param name="credentialId">The numeric-code credential the entry belongs to.</param>
    /// <param name="utcNow">The current UTC time, used for the lock and the expiry guard.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>Whether the entry was counted, the credential was already locked, or it is no longer usable.</returns>
    Task<AccessCodeFailedAttemptOutcome> RegisterFailedAttemptAsync(
        Guid credentialId,
        DateTime utcNow,
        CancellationToken cancellationToken = default);

    /// <summary>Stages the grant created by a successful code verification.</summary>
    /// <param name="grant">The grant to add.</param>
    void AddGrant(AccessGrant grant);

    /// <summary>Commits a generated code and the revocation of the codes it replaced.</summary>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <exception cref="AccessCodeConflictException">
    /// Another code generation won, or the one-live-code guard rejected the write.
    /// </exception>
    Task SaveCredentialAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Commits a successful verification. The store claims the appointment row for the whole unit of work, so a
    /// completion that runs at the same time either commits first and closes the visit or runs after the grant is
    /// committed and ends it with the visit (FR-ACS-05, FR-ACS-07, ADR-0011).
    /// </summary>
    /// <param name="appointmentId">The appointment whose row serializes grant creation against completion.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <exception cref="AccessCodeConflictException">
    /// The visit closed, another code or approval won the race, or the appointment already has a grant.
    /// </exception>
    Task SaveVerificationAsync(int appointmentId, CancellationToken cancellationToken = default);
}
