using MediPassPlus.Application.AppointmentStatusFlow;

namespace MediPassPlus.Application.Tests.AppointmentStatusFlow;

internal sealed class FakeAppointmentStatusStore : IAppointmentStatusStore
{
    public CheckInContext? CheckInContext { get; set; }

    public CompleteContext? CompleteContext { get; set; }

    /// <summary>Contexts returned by successive completion loads, used to model the store's reload after a retry.</summary>
    public Queue<CompleteContext?> CompleteContexts { get; } = new();

    public bool ConflictOnSave { get; set; }

    /// <summary>Throws <see cref="AppointmentStatusStaleGrantException"/> on the first completion save.</summary>
    public bool StaleGrantOnFirstCompletionSave { get; set; }

    public int StaleGrantThrown { get; private set; }

    public int SaveCount { get; private set; }

    public int CompletionSaveCount { get; private set; }

    public bool CheckInLoaded { get; private set; }

    public bool CompleteLoaded { get; private set; }

    public Task<CheckInContext?> LoadForCheckInAsync(
        int appointmentId,
        Guid staffUserId,
        CancellationToken cancellationToken = default)
    {
        CheckInLoaded = true;
        return Task.FromResult(CheckInContext);
    }

    public Task<CompleteContext?> LoadForCompleteAsync(
        int appointmentId,
        Guid doctorUserId,
        CancellationToken cancellationToken = default)
    {
        CompleteLoaded = true;

        if (CompleteContexts.Count > 0)
        {
            CompleteContext = CompleteContexts.Dequeue();
        }

        return Task.FromResult(CompleteContext);
    }

    public Task SaveCheckInAsync(CancellationToken cancellationToken = default)
    {
        SaveCount++;

        return ConflictOnSave
            ? throw new AppointmentStatusConflictException()
            : Task.CompletedTask;
    }

    public Task SaveCompleteAsync(int appointmentId, CancellationToken cancellationToken = default)
    {
        SaveCount++;
        CompletionSaveCount++;

        if (StaleGrantOnFirstCompletionSave && StaleGrantThrown == 0)
        {
            StaleGrantThrown++;
            throw new AppointmentStatusStaleGrantException();
        }

        return ConflictOnSave
            ? throw new AppointmentStatusConflictException()
            : Task.CompletedTask;
    }
}
