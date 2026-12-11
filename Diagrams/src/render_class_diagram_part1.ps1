# Source for Diagrams/MediPass_Class_Diagram_Part1_Users_Clinics.png.
#
# This script is the editable source of the picture, so the diagram cannot drift from the domain
# model without someone editing a reviewable text file. It needs no external diagram tool: it draws
# with System.Drawing (GDI+) and writes a PNG.
#
# The shape drawn here is the one ADR-0003 records: one ApplicationUser (identity.Users) and three
# 1:1 profile tables (clinical.Doctors, staffadmin.ClinicStaff, staffadmin.Admins). No class
# inherits ApplicationUser, and a patient is not a class - it is an ApplicationUser holding the
# Patient Identity role.
#
# Run from the repository root:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File Diagrams/src/render_class_diagram_part1.ps1
#
# Output:
#
#     Diagrams/MediPass_Class_Diagram_Part1_Users_Clinics.png   (1700 x 1000)
#
# The canvas is laid out at 1700 x 1000 with the origin at the top-left (y grows downward), drawn
# at 2x and then downsampled, so the text stays crisp at the final size.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$OutPath  = Join-Path $RepoRoot 'Diagrams\MediPass_Class_Diagram_Part1_Users_Clinics.png'

$W = 1700
$H = 1000
$S = 2

$Ink   = [System.Drawing.ColorTranslator]::FromHtml('#1A1A1A')
$Muted = [System.Drawing.ColorTranslator]::FromHtml('#555555')
$Line  = [System.Drawing.ColorTranslator]::FromHtml('#1A1A1A')

function Px([double]$v) { return [single]($v * $S) }

function New-Font([double]$size, [string]$style = 'Regular') {
    return [System.Drawing.Font]::new('Tahoma', (Px $size), [System.Drawing.FontStyle]$style, [System.Drawing.GraphicsUnit]::Pixel)
}

function Draw-Text {
    param([System.Drawing.Graphics]$G, [string]$Text, [double]$X, [double]$Y,
          [double]$Size = 10, [string]$Style = 'Regular',
          [System.Drawing.Color]$Color = $Ink, [string]$Align = 'Near')
    $font = New-Font $Size $Style
    $brush = [System.Drawing.SolidBrush]::new($Color)
    $fmt = [System.Drawing.StringFormat]::new()
    $fmt.Alignment = [System.Drawing.StringAlignment]$Align
    $fmt.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap
    $G.DrawString($Text, $font, $brush, [System.Drawing.PointF]::new((Px $X), (Px $Y)), $fmt)
    $fmt.Dispose(); $brush.Dispose(); $font.Dispose()
}

function Draw-Wrapped {
    param([System.Drawing.Graphics]$G, [string]$Text, [double]$X, [double]$Y, [double]$BoxW,
          [double]$Size = 10, [string]$Color = '#333333')
    $font = New-Font $Size 'Regular'
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($Color))
    $rect = [System.Drawing.RectangleF]::new((Px $X), (Px $Y), (Px $BoxW), (Px 300))
    $G.DrawString($Text, $font, $brush, $rect)
    $brush.Dispose(); $font.Dispose()
}

function Draw-Box {
    param([System.Drawing.Graphics]$G, [double]$X, [double]$Y, [double]$W,
          [string]$Stereotype, [string]$Name, [string[]]$Fields)
    $ttl = $Y
    $header = 46
    $h = $header + ($Fields.Count * 20) + 12

    $fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $G.FillRectangle($fill, (Px $X), (Px $Y), (Px $W), (Px $h))
    $fill.Dispose()

    $pen = [System.Drawing.Pen]::new($Line, (Px 1.1))
    $G.DrawRectangle($pen, (Px $X), (Px $Y), (Px $W), (Px $h))
    $G.DrawLine($pen, (Px $X), (Px ($Y + $header)), (Px ($X + $W)), (Px ($Y + $header)))
    $pen.Dispose()

    $cx = $X + $W / 2
    Draw-Text $G $Stereotype $cx ($Y + 7) 8.5 'Regular' $Muted 'Center'
    Draw-Text $G $Name $cx ($Y + 20) 13 'Bold' $Ink 'Center'

    $ty = $Y + $header + 7
    foreach ($f in $Fields) {
        Draw-Text $G $f ($X + 10) $ty 10 'Regular' $Ink
        $ty += 20
    }
    return $h
}

function Draw-Note {
    param([System.Drawing.Graphics]$G, [double]$X, [double]$Y, [double]$W, [double]$H, [string]$Text)
    $fold = 14
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $path.AddLines([System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new((Px $X), (Px $Y)),
        [System.Drawing.PointF]::new((Px ($X + $W - $fold)), (Px $Y)),
        [System.Drawing.PointF]::new((Px ($X + $W)), (Px ($Y + $fold))),
        [System.Drawing.PointF]::new((Px ($X + $W)), (Px ($Y + $H))),
        [System.Drawing.PointF]::new((Px $X), (Px ($Y + $H)))
    ))
    $path.CloseFigure()
    $fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $G.FillPath($fill, $path); $fill.Dispose()
    $pen = [System.Drawing.Pen]::new($Line, (Px 1.0))
    $G.DrawPath($pen, $path)
    $G.DrawLine($pen, (Px ($X + $W - $fold)), (Px $Y), (Px ($X + $W - $fold)), (Px ($Y + $fold)))
    $G.DrawLine($pen, (Px ($X + $W - $fold)), (Px ($Y + $fold)), (Px ($X + $W)), (Px ($Y + $fold)))
    $pen.Dispose(); $path.Dispose()
    Draw-Wrapped $G $Text ($X + 9) ($Y + 7) ($W - 18) 9
}

function Draw-Polyline {
    param([System.Drawing.Graphics]$G, [double[]]$P)
    $pen = [System.Drawing.Pen]::new($Line, (Px 1.1))
    for ($i = 0; $i -lt $P.Count - 2; $i += 2) {
        $G.DrawLine($pen, (Px $P[$i]), (Px $P[$i + 1]), (Px $P[$i + 2]), (Px $P[$i + 3]))
    }
    $pen.Dispose()
}

function Draw-Label {
    param([System.Drawing.Graphics]$G, [string]$Text, [double]$X, [double]$Y,
          [double]$Size = 10, [string]$Style = 'Regular', [System.Drawing.Color]$Color = $Ink)
    $font = New-Font $Size $Style
    $m = $G.MeasureString($Text, $font)
    $w = $m.Width / $S
    $h = $m.Height / $S
    $font.Dispose()
    $fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $G.FillRectangle($fill, (Px ($X - 2)), (Px ($Y - 1)), (Px ($w + 4)), (Px ($h + 2)))
    $fill.Dispose()
    Draw-Text $G $Text $X $Y $Size $Style $Color
}

# ---------------------------------------------------------------------------------------------
$canvas = [System.Drawing.Bitmap]::new([int](Px $W), [int](Px $H))
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::White)

# ---- boxes ------------------------------------------------------------------------------------
$appX = 440; $appY = 60; $appW = 580
$appFields = @(
    '- id: Guid',
    '- userName: string',
    '- email: string',
    '- phoneNumber: string',
    '- passwordHash: string',
    '- fullName: string',
    '- createdAtUtc: DateTime',
    '- isActive: bool = true',
    '- accessFailedCount: int',
    '- lockoutEnd: DateTime?',
    '- role: string   (legacy duplicate)'
)
$appH = Draw-Box $g $appX $appY $appW '<<identity.Users>>' 'ApplicationUser' $appFields

$roleX = 1120; $roleY = 60; $roleW = 300
$roleH = Draw-Box $g $roleX $roleY $roleW '<<identity.Roles>>' 'Role' @('- id: Guid', '- name: string')

$urX = 1120; $urY = 240; $urW = 300
$urH = Draw-Box $g $urX $urY $urW '<<identity.UserRoles>>' 'UserRole' @('- userId: Guid', '- roleId: Guid')

$adX = 60; $adY = 480; $adW = 360
$adH = Draw-Box $g $adX $adY $adW '<<staffadmin.Admins>>' 'Admin' @('- id: int', '- userId: Guid')

$csX = 470; $csY = 480; $csW = 400
$csH = Draw-Box $g $csX $csY $csW '<<staffadmin.ClinicStaff>>' 'ClinicStaff' @('- id: int', '- userId: Guid', '- clinicId: int')

$drX = 920; $drY = 480; $drW = 420
$drH = Draw-Box $g $drX $drY $drW '<<clinical.Doctors>>' 'Doctor' @('- id: int', '- userId: Guid', '- specialty: string', '- clinicId: int')

$clX = 700; $clY = 740; $clW = 340
$clH = Draw-Box $g $clX $clY $clW '<<clinical.Clinics>>' 'Clinic' @('- id: int', '- name: string', '- address: string', '- phone: string [0..1]')

# ---- associations -----------------------------------------------------------------------------
# 1:1 profile rows
Draw-Polyline $g @(600, ($appY + $appH), 600, 440, 250, 440, 250, $adY)
Draw-Label $g '1' 612 386 10 'Bold' $Ink
Draw-Label $g '0..1' 262 462 10 'Bold' $Ink
Draw-Label $g 'profile' 360 414 9 'Regular' $Muted

Draw-Polyline $g @(690, ($appY + $appH), 690, $csY)
Draw-Label $g '1' 704 372 10 'Bold' $Ink
Draw-Label $g '0..1' 704 460 10 'Bold' $Ink
Draw-Label $g 'profile' 704 404 9 'Regular' $Muted

Draw-Polyline $g @(880, ($appY + $appH), 880, 440, 1070, 440, 1070, $drY)
Draw-Label $g '1' 892 386 10 'Bold' $Ink
Draw-Label $g '0..1' 1082 462 10 'Bold' $Ink
Draw-Label $g 'profile' 950 414 9 'Regular' $Muted

# account role membership
Draw-Polyline $g @(($appX + $appW), 250, 1055, 250, 1055, ($urY + 50), $urX, ($urY + 50))
Draw-Label $g '*' ($appX + $appW + 6) 226 11 'Bold' $Ink
Draw-Label $g '*' ($urX - 22) ($urY + 26) 11 'Bold' $Ink
Draw-Label $g 'roles' (($appX + $appW) + 20) 232 9 'Regular' $Muted

Draw-Polyline $g @(($urX + $urW / 2), $urY, ($roleX + $roleW / 2), ($roleY + $roleH))
Draw-Label $g '1' (($urX + $urW / 2) + 6) ($urY - 20) 10 'Bold' $Ink
Draw-Label $g '*' (($roleX + $roleW / 2) + 6) ($roleY + $roleH + 2) 10 'Bold' $Ink

# clinic employs
Draw-Polyline $g @(820, $clY, 820, 690, 660, 690, 660, ($csY + $csH))
Draw-Label $g 'employs 1..*' 676 668 9 'Regular' $Muted
Draw-Label $g '1' 812 ($clY - 18) 10 'Bold' $Ink
Draw-Label $g '*' 666 ($csY + $csH + 4) 10 'Bold' $Ink

Draw-Polyline $g @(1000, $clY, 1000, 700, 1130, 700, 1130, ($drY + $drH))
Draw-Label $g 'employs 1..*' 1014 678 9 'Regular' $Muted
Draw-Label $g '1' 1008 ($clY - 18) 10 'Bold' $Ink
Draw-Label $g '*' 1136 ($drY + $drH + 4) 10 'Bold' $Ink

# ---- notes ------------------------------------------------------------------------------------
Draw-Note $g 60 690 590 58 ("A patient is not a class. A patient is an ApplicationUser holding the Patient role " +
    "(identity.UserRoles -> identity.Roles.name). There is no patient profile table; records.MedicalRecords points at " +
    "the account, one record per patient.")

Draw-Note $g 1380 480 280 96 ("Identity owns the credential fields. passwordHash, accessFailedCount and lockoutEnd " +
    "come from IdentityUser; the hand-rolled passwordHash / failedLogins / lockoutEnd are gone.")

# ---- caption + notation -----------------------------------------------------------------------
Draw-Text $g 'Part 1: users and clinics.' ($W / 2) 900 11 'Regular' $Ink 'Center'
Draw-Text $g 'Each account is one ApplicationUser row; Doctor, ClinicStaff and Admin are 1:1 profile rows with a unique userId. No class inherits ApplicationUser.' ($W / 2) 924 9.5 'Regular' $Muted 'Center'
Draw-Text $g 'Notation: - private, + public; [0..1] optional; [*] list; filled diamond = composition, hollow diamond = aggregation, hollow triangle = inheritance.' ($W / 2) 946 9.5 'Regular' $Muted 'Center'

# ---- downsample --------------------------------------------------------------------------------
$final = [System.Drawing.Bitmap]::new($W, $H)
$fg = [System.Drawing.Graphics]::FromImage($final)
$fg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$fg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$fg.DrawImage($canvas, [System.Drawing.Rectangle]::new(0, 0, $W, $H))
$fg.Dispose()
$g.Dispose()

$final.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
$final.Dispose()
$canvas.Dispose()

Write-Output ('wrote ' + $OutPath)
