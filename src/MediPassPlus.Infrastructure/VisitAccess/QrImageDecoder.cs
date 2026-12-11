using MediPassPlus.Application.VisitAccess;
using SkiaSharp;
using ZXing;

namespace MediPassPlus.Infrastructure.VisitAccess;

/// <summary>
/// Decodes a QR code from an uploaded camera image in memory with ZXing.Net and SkiaSharp. Corrupt, unsupported or
/// QR-free images answer null instead of an exception, so the caller can return one stable refusal (MP-97).
/// </summary>
public sealed class QrImageDecoder : IQrImageDecoder
{
    /// <inheritdoc />
    public string? Decode(ReadOnlySpan<byte> image)
    {
        if (image.IsEmpty)
        {
            return null;
        }

        try
        {
            using var bitmap = SKBitmap.Decode(image.ToArray());
            if (bitmap is null)
            {
                return null;
            }

            var reader = new ZXing.SkiaSharp.BarcodeReader
            {
                AutoRotate = true
            };

            reader.Options.TryHarder = true;
            reader.Options.PossibleFormats = [BarcodeFormat.QR_CODE];

            return reader.Decode(bitmap)?.Text;
        }
        catch (ArgumentException)
        {
            // Not an image, or an image whose dimensions Skia cannot represent.
            return null;
        }
        catch (NotSupportedException)
        {
            // A recognised container whose pixel format this build cannot decode.
            return null;
        }
    }
}
