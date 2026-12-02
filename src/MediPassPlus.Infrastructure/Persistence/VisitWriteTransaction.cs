using Microsoft.EntityFrameworkCore;

namespace MediPassPlus.Infrastructure.Persistence;

/// <summary>
/// Runs one visit-state write in an explicit transaction under the configured execution strategy, so the
/// appointment row claim taken inside the operation stays held until the operation commits.
/// </summary>
internal static class VisitWriteTransaction
{
    /// <summary>Runs <paramref name="operation"/> inside a transaction and commits when it completes.</summary>
    /// <param name="context">The current unit of work.</param>
    /// <param name="operation">The work that claims the appointment row and stages its changes.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    public static Task ExecuteAsync(
        MediPassDbContext context,
        Func<Task> operation,
        CancellationToken cancellationToken) =>
        context.Database.CreateExecutionStrategy().ExecuteAsync(
            operation,
            static async (dbContext, work, token) =>
            {
                await using var transaction = await dbContext.Database.BeginTransactionAsync(token);

                await work();

                await transaction.CommitAsync(token);

                return true;
            },
            verifySucceeded: null,
            cancellationToken);
}
