# Source for Diagrams/MediPass_Docker_Topology.png.
#
# This script is the editable source of the diagram, so the picture cannot drift from
# docker-compose.yml without someone editing a reviewable text file. It needs no external
# diagram tool: it draws with System.Drawing (GDI+) and writes a PNG.
#
# Run from the repository root:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File Diagrams/src/render_docker_topology.ps1
#
# Output:
#
#     Diagrams/MediPass_Docker_Topology.png          (1700 x 1060)
#
# The canvas is laid out at 1700 x 1060 with the origin at the top-left (y grows downward) and
# drawn at 2x, then downsampled, so the text stays crisp at the final size.
#
# The facts drawn here come from docker-compose.yml: three services (sqlserver, migrate, api),
# three named volumes, the API published as ${API_PORT:-5114}:8080, and the six .env values
# separated from the settings the compose file sets itself.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$OutPath  = Join-Path $RepoRoot 'Diagrams\MediPass_Docker_Topology.png'

$W = 1700
$H = 1060
$S = 2

$Ink        = [System.Drawing.ColorTranslator]::FromHtml('#1F2933')
$Muted      = [System.Drawing.ColorTranslator]::FromHtml('#52606D')
$Hairline   = [System.Drawing.ColorTranslator]::FromHtml('#9AA5B1')
$Accent     = [System.Drawing.ColorTranslator]::FromHtml('#1F3A5F')
$PanelFill  = [System.Drawing.ColorTranslator]::FromHtml('#F5F7FA')
$EnvFill    = [System.Drawing.ColorTranslator]::FromHtml('#FFFFFF')
$ComposeFill= [System.Drawing.ColorTranslator]::FromHtml('#FAFBFC')

function Px([double]$v) { return [single]($v * $S) }

function New-Font([double]$size, [string]$style = 'Regular') {
    return [System.Drawing.Font]::new(
        'Segoe UI',
        (Px $size),
        [System.Drawing.FontStyle]$style,
        [System.Drawing.GraphicsUnit]::Pixel
    )
}

function Draw-Text {
    param(
        [System.Drawing.Graphics]$G,
        [string]$Text,
        [double]$X,
        [double]$Y,
        [double]$Size = 13,
        [string]$Style = 'Regular',
        [System.Drawing.Color]$Color = $Ink,
        [string]$Align = 'Near'
    )
    $font = New-Font $Size $Style
    $brush = [System.Drawing.SolidBrush]::new($Color)
    $fmt = [System.Drawing.StringFormat]::new()
    $fmt.Alignment = [System.Drawing.StringAlignment]$Align
    $fmt.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
    $G.DrawString($Text, $font, $brush, [System.Drawing.PointF]::new((Px $X), (Px $Y)), $fmt)
    $fmt.Dispose()
    $brush.Dispose()
    $font.Dispose()
}

function New-Pen([double]$Width, [System.Drawing.Color]$Color, [bool]$Dashed) {
    $pen = [System.Drawing.Pen]::new($Color, (Px $Width))
    if ($Dashed) {
        $pen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
        $pen.DashPattern = [single[]]@(5.0, 3.5)
    }
    return $pen
}

function Draw-Box {
    param(
        [System.Drawing.Graphics]$G,
        [double]$X, [double]$Y, [double]$W, [double]$H,
        [bool]$Dashed = $false,
        [System.Drawing.Color]$LineColor = $Ink,
        [System.Drawing.Color]$FillColor = [System.Drawing.Color]::Empty,
        [double]$Width = 1.4
    )
    if ($FillColor -ne [System.Drawing.Color]::Empty) {
        $fill = [System.Drawing.SolidBrush]::new($FillColor)
        $G.FillRectangle($fill, (Px $X), (Px $Y), (Px $W), (Px $H))
        $fill.Dispose()
    }
    $pen = New-Pen $Width $LineColor $Dashed
    $G.DrawRectangle($pen, (Px $X), (Px $Y), (Px $W), (Px $H))
    $pen.Dispose()
}

function Draw-Arrow {
    param(
        [System.Drawing.Graphics]$G,
        [double]$X1, [double]$Y1,
        [double[]]$Points,   # intermediate points as x,y pairs
        [bool]$Dashed = $false,
        [System.Drawing.Color]$Color = $Ink,
        [double]$Width = 1.4
    )
    $pen = New-Pen $Width $Color $Dashed
    # Build the polyline explicitly to keep the code obvious.
    $path = New-Object System.Collections.Generic.List[System.Drawing.PointF]
    $path.Add([System.Drawing.PointF]::new((Px $X1), (Px $Y1)))
    for ($i = 0; $i -lt $Points.Count; $i += 2) {
        $path.Add([System.Drawing.PointF]::new((Px $Points[$i]), (Px $Points[$i + 1])))
    }
    for ($i = 0; $i -lt $path.Count - 1; $i++) {
        $G.DrawLine($pen, $path[$i], $path[$i + 1])
    }
    $pen.Dispose()

    # Filled arrowhead on the last segment.
    $tip = $path[$path.Count - 1]
    $prev = $path[$path.Count - 2]
    $angle = [Math]::Atan2(($tip.Y - $prev.Y), ($tip.X - $prev.X))
    $len = Px 12
    $half = [Math]::PI / 7
    $p1 = [System.Drawing.PointF]::new(
        [single]($tip.X - $len * [Math]::Cos($angle - $half)),
        [single]($tip.Y - $len * [Math]::Sin($angle - $half)))
    $p2 = [System.Drawing.PointF]::new(
        [single]($tip.X - $len * [Math]::Cos($angle + $half)),
        [single]($tip.Y - $len * [Math]::Sin($angle + $half)))
    $brush = [System.Drawing.SolidBrush]::new($Color)
    $G.FillPolygon($brush, [System.Drawing.PointF[]]@($tip, $p1, $p2))
    $brush.Dispose()
}

function Draw-LegendLine {
    param([System.Drawing.Graphics]$G, [double]$X, [double]$Y, [bool]$Dashed)
    $pen = New-Pen 1.4 $Muted $Dashed
    $G.DrawLine($pen, (Px $X), (Px $Y), (Px ($X + 46)), (Px $Y))
    $pen.Dispose()
}

# ---------------------------------------------------------------------------------------------
# Canvas
# ---------------------------------------------------------------------------------------------
$canvas = [System.Drawing.Bitmap]::new([int](Px $W), [int](Px $H))
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::White)

# Title block
Draw-Text $g 'Docker Compose topology: MediPass+ (local demo)' 40 20 30 'Bold' $Ink
Draw-Text $g 'docker-compose.yml  ->  services: sqlserver, migrate, api  |  volumes: mssql-data, medipass-keys, medipass-reports  |  only the API is published (5114:8080)' 40 62 13.5 'Regular' $Muted

# Host and compose containers
Draw-Box $g 40 108 1620 822 $true $Ink ([System.Drawing.Color]::Empty) 1.5
Draw-Text $g 'Host machine' 56 118 16 'Bold' $Ink

Draw-Box $g 318 182 980 678 $true $Ink $ComposeFill 1.5
Draw-Text $g 'compose project: medipass' 334 192 16 'Bold' $Ink

# Angular app (outside the stack)
Draw-Box $g 64 232 236 128 $true $Ink $PanelFill 1.2
Draw-Text $g 'Angular app' 182 246 17 'Bold' $Ink 'Center'
Draw-Text $g 'NOT part of the stack' 182 278 12.5 'Regular' $Muted 'Center'
Draw-Text $g 'npm start :4200' 182 302 12.5 'Regular' $Muted 'Center'
Draw-Text $g 'CORS origin only (dev)' 182 326 11 'Regular' $Muted 'Center'

# Published port
Draw-Box $g 74 372 240 64 $false $Accent $PanelFill 1.4
Draw-Text $g 'host port 5114' 194 382 16 'Bold' $Accent 'Center'
Draw-Text $g 'container port 8080' 194 410 12 'Regular' $Muted 'Center'

# .env values
Draw-Box $g 58 470 248 200 $false $Hairline $EnvFill 1.2
Draw-Text $g '.env (gitignored)' 70 480 15 'Bold' $Accent
$envLines = @(
    'MSSQL_SA_PASSWORD',
    'JWT_SECRET_KEY',
    'ACCESS_CODE_HMAC_KEY',
    'DEMO_PASSWORD',
    'API_PORT (default 5114)',
    'FRONTEND_ORIGIN (default :4200)'
)
$ly = 510
foreach ($line in $envLines) {
    Draw-Text $g $line 70 $ly 11 'Regular' $Ink
    $ly += 24
}

# Settings fixed by the compose file
Draw-Box $g 58 686 248 206 $false $Hairline $EnvFill 1.2
Draw-Text $g 'docker-compose.yml settings' 70 696 14 'Bold' $Accent
$composeLines = @(
    'ASPNETCORE_ENVIRONMENT=Development',
    'ASPNETCORE_URLS=http://+:8080',
    'DataProtection__KeysPath',
    '   = /var/medipass/keys',
    'Reports__Storage__RootPath',
    '   = /var/medipass/reports',
    'Cors__AllowedOrigins__0 = FRONTEND_ORIGIN'
)
$ly = 726
foreach ($line in $composeLines) {
    Draw-Text $g $line 70 $ly 10.5 'Regular' $Ink
    $ly += 23
}

# Services
Draw-Box $g 432 246 280 92 $false $Ink $PanelFill 1.4
Draw-Text $g '<<service>> migrate' 572 258 15 'Bold' $Accent 'Center'
Draw-Text $g 'EF Core migrations' 572 288 13 'Regular' $Ink 'Center'
Draw-Text $g 'runs once, exits 0' 572 310 12 'Regular' $Muted 'Center'

Draw-Box $g 432 418 280 168 $false $Accent $EnvFill 1.6
Draw-Text $g '<<service>> api' 572 430 16 'Bold' $Accent 'Center'
Draw-Text $g 'ASP.NET Core API' 572 460 13 'Regular' $Ink 'Center'
Draw-Text $g 'container port 8080' 572 482 12 'Regular' $Muted 'Center'
Draw-Text $g 'runs as non-root app' 572 504 12 'Regular' $Muted 'Center'
Draw-Text $g 'Development profile' 572 526 12 'Regular' $Muted 'Center'

Draw-Box $g 930 418 310 168 $false $Ink $PanelFill 1.4
Draw-Text $g '<<service>> sqlserver' 1085 430 16 'Bold' $Accent 'Center'
Draw-Text $g 'SQL Server 2022 Developer' 1085 460 13 'Regular' $Ink 'Center'
Draw-Text $g 'mcr.microsoft.com/mssql/server' 1085 482 11.5 'Regular' $Muted 'Center'
Draw-Text $g 'no published port' 1085 504 12 'Regular' $Muted 'Center'

# Volumes
Draw-Box $g 402 726 236 92 $false $Ink $PanelFill 1.2
Draw-Text $g 'volume medipass-keys' 520 738 14 'Bold' $Ink 'Center'
Draw-Text $g '/var/medipass/keys' 520 768 12 'Regular' $Muted 'Center'

Draw-Box $g 664 726 236 92 $false $Ink $PanelFill 1.2
Draw-Text $g 'volume medipass-reports' 782 738 14 'Bold' $Ink 'Center'
Draw-Text $g '/var/medipass/reports' 782 768 12 'Regular' $Muted 'Center'

Draw-Box $g 930 726 310 92 $false $Ink $PanelFill 1.2
Draw-Text $g 'volume mssql-data' 1085 738 14 'Bold' $Ink 'Center'
Draw-Text $g '/var/opt/mssql' 1085 768 12 'Regular' $Muted 'Center'

# Arrows
Draw-Arrow $g 300 300 @(400, 380, 432, 452) $true $Muted 1.2

Draw-Arrow $g 314 404 @(432, 462) $false $Accent 1.6
Draw-Text $g 'HTTP' 328 420 11.5 'Regular' $Muted

Draw-Arrow $g 712 292 @(1085, 292, 1085, 418) $false $Ink 1.4
Draw-Text $g 'after sqlserver is healthy' 726 266 11.5 'Regular' $Muted
Draw-Text $g 'api waits for sqlserver healthy and migrate completed' 792 388 11.5 'Regular' $Muted

Draw-Arrow $g 712 502 @(930, 502) $false $Ink 1.4
Draw-Text $g 'SQL 1433' 792 480 11.5 'Regular' $Muted

Draw-Arrow $g 500 586 @(500, 726) $false $Ink 1.4
Draw-Text $g '/var/medipass/keys' 510 690 11 'Regular' $Muted

Draw-Arrow $g 600 586 @(770, 726) $false $Ink 1.4
Draw-Text $g '/var/medipass/reports' 702 660 11 'Regular' $Muted

Draw-Arrow $g 1085 586 @(1085, 726) $false $Ink 1.4

# Legend and footnote
Draw-LegendLine $g 58 958 $false
Draw-Text $g 'solid = dependency / request' 116 948 12 'Regular' $Muted

Draw-LegendLine $g 430 958 $true
Draw-Text $g 'dashed = outside the compose stack' 488 948 12 'Regular' $Muted

Draw-Text $g "Named volumes persist across 'docker compose down'; 'down -v' deletes them, and losing the key ring makes existing diagnosis text unreadable." 58 1000 12 'Regular' $Muted

# Downsample 2x -> 1x for crisp text at a small file size.
$final = [System.Drawing.Bitmap]::new($W, $H)
$fg = [System.Drawing.Graphics]::FromImage($final)
$fg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$fg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$fg.DrawImage($canvas, [System.Drawing.Rectangle]::new(0, 0, $W, $H))
$fg.Dispose()
$g.Dispose()

$encoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/png' }
$params = [System.Drawing.Imaging.EncoderParameters]::new(1)
$params.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [int64]95)
$final.Save($OutPath, $encoder, $params)
$params.Dispose()
$final.Dispose()
$canvas.Dispose()

Write-Output ('wrote ' + $OutPath)
