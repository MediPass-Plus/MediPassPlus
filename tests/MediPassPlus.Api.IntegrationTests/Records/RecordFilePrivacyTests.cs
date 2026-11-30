using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using MediPassPlus.Application.Records;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MediPassPlus.Api.IntegrationTests.Records;

/// <summary>
/// MP-72: a stored report is reachable only through the checked download endpoint. The storage root is private, no
/// static or guessed public path serves a file, and the download route addresses identifiers rather than file names
/// (FR-PRV-05, FR-REC-06/08, NFR-SEC-09, ADR-0015).
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class RecordFilePrivacyTests : IClassFixture<MediPassApiFactory>
{
    private static readonly byte[] PdfBytes =
        Encoding.ASCII.GetBytes("%PDF-1.7\nsynthetic report used by a privacy test\n%%EOF\n");

    private readonly MediPassApiFactory _factory;

    /// <summary>Initializes the test class with its own API factory and database.</summary>
    /// <param name="factory">The class fixture that hosts this class's API and database.</param>
    public RecordFilePrivacyTests(MediPassApiFactory factory)
    {
        _factory = factory;
    }

    /// <summary>
    /// Every plausible public shape of the stored name is a not-found: the web-root path, a few guessed upload
    /// folders, and the download route addressed by file name instead of a report id.
    /// </summary>
    /// <param name="template">A path template whose <c>{0}</c> is the stored file name.</param>
    [Theory]
    [InlineData("/{0}")]
    [InlineData("/reports/{0}")]
    [InlineData("/uploads/{0}")]
    [InlineData("/files/{0}")]
    [InlineData("/records/{0}")]
    [InlineData("/api/reports/{0}")]
    public async Task AStoredReport_IsNotServedByAnyPublicPath(string template)
    {
        var scenario = await _factory.CreateDiagnosisWriteScenarioAsync();
        var storedFileName = await UploadPdfAsync(scenario);
        var path = string.Format(template, storedFileName);

        using var anonymous = _factory.CreateClient();
        using var anonymousResponse = await anonymous.GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, anonymousResponse.StatusCode);

        using var owner = _factory.CreateAuthenticatedClient(scenario.Visit.PatientUser);
        using var ownerResponse = await owner.GetAsync(path);
        Assert.Equal(HttpStatusCode.NotFound, ownerResponse.StatusCode);

        // A not-found response must never echo the file bytes back.
        var body = await anonymousResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("%PDF-", body, StringComparison.Ordinal);
    }

    /// <summary>
    /// The storage root sits outside the API content root and any web root, so <c>UseStaticFiles</c> cannot reach a
    /// patient file even if the stored name is guessed (NFR-SEC-09, ADR-0015 decision 6).
    /// </summary>
    [Fact]
    public async Task TheStorageRoot_IsOutsideTheContentRootAndAnyWebRoot()
    {
        var scenario = await _factory.CreateDiagnosisWriteScenarioAsync();
        var storedFileName = await UploadPdfAsync(scenario);

        var storedPath = Path.Combine(_factory.ReportStorageRootPath, storedFileName);
        Assert.True(File.Exists(storedPath), "The uploaded file must exist under the private storage root.");

        var environment = _factory.Services.GetRequiredService<IWebHostEnvironment>();

        Assert.False(
            IsInside(_factory.ReportStorageRootPath, environment.ContentRootPath),
            "The storage root must not live inside the API content root.");
        Assert.DoesNotContain(
            "wwwroot",
            _factory.ReportStorageRootPath,
            StringComparison.OrdinalIgnoreCase);

        if (environment.WebRootPath is not null)
        {
            Assert.False(
                IsInside(_factory.ReportStorageRootPath, environment.WebRootPath),
                "The storage root must not live behind the web root.");
        }
    }

    private async Task<string> UploadPdfAsync(DiagnosisWriteScenario scenario)
    {
        using var client = _factory.CreateAuthenticatedClient(scenario.Visit.PatientUser);
        using var content = Upload(PdfBytes, ReportFileValidator.PdfContentType);

        using var response = await client.PostAsync(
            $"/api/records/{scenario.Record.Id}/reports",
            content);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var metadata = await response.Content.ReadFromJsonAsync<ReportMetadataResponse>();
        Assert.NotNull(metadata);

        await using var db = _factory.CreateDbContext();
        var row = await db.Reports.AsNoTracking()
            .SingleAsync(candidate => candidate.Id == metadata.Id);

        return row.StoredFileName;
    }

    private static MultipartFormDataContent Upload(byte[] bytes, string contentType)
    {
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);

        return new MultipartFormDataContent
        {
            { file, "file", "upload.bin" }
        };
    }

    private static bool IsInside(string path, string directory)
    {
        var separator = Path.DirectorySeparatorChar;
        var fullPath = Path.GetFullPath(path).TrimEnd(separator, Path.AltDirectorySeparatorChar) + separator;
        var fullDirectory =
            Path.GetFullPath(directory).TrimEnd(separator, Path.AltDirectorySeparatorChar) + separator;

        return fullPath.StartsWith(fullDirectory, StringComparison.OrdinalIgnoreCase);
    }
}
