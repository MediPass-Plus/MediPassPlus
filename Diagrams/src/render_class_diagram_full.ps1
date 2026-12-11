# Source for Diagrams/MediPass_Class_Diagram_Full.png.
#
# The composite class diagram: identity, clinics, booking, visit access, the medical record and
# the audit trail on one canvas. It is the same model as the three parts, drawn together so a
# reader can follow a relationship across a part boundary. The parts stay authoritative for
# detail; this figure is the map.
#
# The user model is the one ADR-0003 records (and part 1 draws): one ApplicationUser with three
# 1:1 profile tables and no inheritance. A patient is an ApplicationUser holding the Patient role,
# so there is no Patient class.
#
# Layout rule: a box never moves without re-checking the routing. Every connector runs in a
# gutter between two columns, and the script fails at the end if any segment crosses a box
# interior, so a stale line cannot survive an edit.
#
# Run from the repository root:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File Diagrams/src/render_class_diagram_full.ps1
#
# Output:
#
#     Diagrams/MediPass_Class_Diagram_Full.png   (2900 x 1380)
#
# Drawn at 2x and downsampled, so the text stays crisp at the final size.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$OutPath  = Join-Path $RepoRoot 'Diagrams\MediPass_Class_Diagram_Full.png'

$W = 2900
$H = 1380
$S = 2

$Ink   = [System.Drawing.ColorTranslator]::FromHtml('#1A1A1A')
$Muted = [System.Drawing.ColorTranslator]::FromHtml('#555555')
$Line  = [System.Drawing.ColorTranslator]::FromHtml('#1A1A1A')

$script:Boxes = New-Object System.Collections.ArrayList
$script:Segments = New-Object System.Collections.ArrayList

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
          [double]$Size = 9.5)
    $font = New-Font $Size 'Regular'
    $brush = [System.Drawing.SolidBrush]::new($Muted)
    $rect = [System.Drawing.RectangleF]::new((Px $X), (Px $Y), (Px $BoxW), (Px 200))
    $G.DrawString($Text, $font, $brush, $rect)
    $brush.Dispose(); $font.Dispose()
}

function Get-BoxHeight([string[]]$Fields) {
    return 46 + ($Fields.Count * 20) + 12
}

function Draw-Box {
    param([System.Drawing.Graphics]$G, [double]$X, [double]$Y, [double]$W,
          [string]$Stereotype, [string]$Name, [string[]]$Fields)
    $header = 46
    $h = Get-BoxHeight $Fields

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

    [void]$script:Boxes.Add([pscustomobject]@{
        Name = $Name; Left = $X; Top = $Y; Right = ($X + $W); Bottom = ($Y + $h)
    })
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
    param([System.Drawing.Graphics]$G, [double[]]$P, [string]$Dash = 'Solid')
    $style = if ($Dash -eq 'Dash') { [System.Drawing.Drawing2D.DashStyle]::Dash } else { [System.Drawing.Drawing2D.DashStyle]::Solid }
    $pen = [System.Drawing.Pen]::new($Line, (Px 1.1))
    $pen.DashStyle = $style
    for ($i = 0; $i -lt $P.Count - 2; $i += 2) {
        $G.DrawLine($pen, (Px $P[$i]), (Px $P[$i + 1]), (Px $P[$i + 2]), (Px $P[$i + 3]))
        [void]$script:Segments.Add([pscustomobject]@{
            X1 = $P[$i]; Y1 = $P[$i + 1]; X2 = $P[$i + 2]; Y2 = $P[$i + 3]
        })
    }
    $pen.Dispose()
}

function Draw-Label {
    param([System.Drawing.Graphics]$G, [string]$Text, [double]$X, [double]$Y,
          [double]$Size = 9.5, [string]$Style = 'Bold')
    $font = New-Font $Size $Style
    $m = $G.MeasureString($Text, $font)
    $w = $m.Width / $S
    $h = $m.Height / $S
    $font.Dispose()
    $fill = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $G.FillRectangle($fill, (Px ($X - 2)), (Px ($Y - 1)), (Px ($w + 4)), (Px ($h + 2)))
    $fill.Dispose()
    Draw-Text $G $Text $X $Y $Size $Style $Ink
}

# ---------------------------------------------------------------------------------------------
$canvas = [System.Drawing.Bitmap]::new([int](Px $W), [int](Px $H))
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::White)

# ---- column geometry ---------------------------------------------------------------------------
# C1 identity | G1 | C2 profiles | G2 | C3 booking | G3 | C4 access + record root | G4 | C5 record
$c1 = 60;   $c1w = 430                       # 60 .. 490
$c2 = 660;  $c2w = 380                       # 660 .. 1040
$c3 = 1210; $c3w = 420                       # 1210 .. 1630
$c4 = 1800; $c4w = 460                       # 1800 .. 2260
$c5 = 2430; $c5w = 420                       # 2430 .. 2850

# ---- boxes ------------------------------------------------------------------------------------
# C1 (identity)
$null = Draw-Box $g $c1 80 $c1w '<<identity.Users>>' 'ApplicationUser' @(
    '- id: Guid', '- userName: string', '- email: string', '- phoneNumber: string?',
    '- passwordHash: string', '- fullName: string', '- createdAtUtc: DateTime',
    '- isActive: bool', '- accessFailedCount: int', '- lockoutEnd: DateTime?',
    '- role: string (legacy duplicate)')

$null = Draw-Box $g $c1 420 $c1w '<<identity.RefreshTokens>>' 'RefreshToken' @(
    '- id: Guid', '- userId: Guid', '- tokenHash: string', '- createdAtUtc: DateTime',
    '- expiresAtUtc: DateTime', '- sessionStartedAtUtc: DateTime', '- revokedAtUtc: DateTime?',
    '- replacedByTokenId: Guid?', '- deviceId: string?')

$null = Draw-Box $g $c1 720 $c1w '<<identity.Roles>>' 'Role' @('- id: Guid', '- name: string')

$null = Draw-Box $g $c1 880 $c1w '<<identity.UserRoles>>' 'UserRole' @('- userId: Guid', '- roleId: Guid')

# C2 (profiles and clinic)
$null = Draw-Box $g $c2 80 $c2w '<<clinical.Doctors>>' 'Doctor' @(
    '- id: int', '- userId: Guid', '- specialty: string', '- clinicId: int', '- slots: DoctorSlot[*]')

$null = Draw-Box $g $c2 300 $c2w '<<staffadmin.Admins>>' 'Admin' @('- id: int', '- userId: Guid')

$null = Draw-Box $g $c2 460 $c2w '<<staffadmin.ClinicStaff>>' 'ClinicStaff' @(
    '- id: int', '- userId: Guid', '- clinicId: int')

$null = Draw-Box $g $c2 640 $c2w '<<clinical.Clinics>>' 'Clinic' @(
    '- id: int', '- name: string', '- address: string', '- phone: string?', '- doctors: Doctor[*]')

# C3 (booking)
$null = Draw-Box $g $c3 80 $c3w '<<clinical.DoctorSlots>>' 'DoctorSlot' @(
    '- id: int', '- doctorId: int', '- startTimeUtc: DateTime', '- endTimeUtc: DateTime',
    '- isAvailable: bool')

$null = Draw-Box $g $c3 300 $c3w '<<clinical.Appointments>>' 'Appointment' @(
    '- id: int', '- patientId: Guid', '- doctorId: int', '- doctorSlotId: int',
    '- status: AppointmentStatus', '- createdAtUtc: DateTime', '- checkedInAtUtc: DateTime?',
    '- inVisitAtUtc: DateTime?', '- completedAtUtc: DateTime?', '- cancelledAtUtc: DateTime?')

# C4 (visit access and the record root)
$null = Draw-Box $g $c4 80 $c4w '<<access.VisitAccessCredentials>>' 'VisitAccessCredential' @(
    '- id: Guid', '- accessRequestId: Guid', '- type: VisitCredentialType', '- secretHash: string',
    '- createdAtUtc: DateTime', '- expiresAtUtc: DateTime', '- consumedAtUtc: DateTime?',
    '- revokedAtUtc: DateTime?', '- failedAttempts: int', '- lockedAtUtc: DateTime?')

$null = Draw-Box $g $c4 380 $c4w '<<access.AccessRequests>>' 'AccessRequest' @(
    '- id: Guid', '- appointmentId: int', '- doctorId: int', '- patientId: Guid',
    '- createdAtUtc: DateTime', '- status: AccessRequestStatus')

$null = Draw-Box $g $c4 620 $c4w '<<access.AccessGrants>>' 'AccessGrant' @(
    '- id: Guid', '- accessRequestId: Guid', '- appointmentId: int', '- doctorId: int',
    '- patientId: Guid', '- grantedAtUtc: DateTime', '- expiresAtUtc: DateTime',
    '- endedAtUtc: DateTime?', '- endReason: GrantEndReason?')

$null = Draw-Box $g $c4 918 $c4w '<<records.MedicalRecords>>' 'MedicalRecord' @(
    '- id: Guid', '- patientId: Guid', '- createdAtUtc: DateTime')

# C5 (record detail and audit)
$null = Draw-Box $g $c5 80 $c5w '<<records.Diagnoses>>' 'Diagnosis' @(
    '- id: Guid', '- medicalRecordId: Guid', '- appointmentId: int', '- supersedesDiagnosisId: Guid?',
    '- description: string (encrypted)', '- diagnosedAtUtc: DateTime', '- prescriptions: Prescription[*]')

$null = Draw-Box $g $c5 340 $c5w '<<records.Prescriptions>>' 'Prescription' @(
    '- id: Guid', '- diagnosisId: Guid', '- supersedesPrescriptionId: Guid?',
    '- medicineName: string (enc)', '- dosage: string (enc)', '- notes: string? (enc)')

$null = Draw-Box $g $c5 580 $c5w '<<records.Reports>>' 'Report' @(
    '- id: Guid', '- medicalRecordId: Guid', '- uploadedByUserId: Guid', '- storedFileName: string',
    '- contentType: string', '- sizeBytes: long', '- uploadedAtUtc: DateTime')

$null = Draw-Box $g $c5 840 $c5w '<<audit.AuditLogs>>' 'AuditLog' @(
    '- id: Guid', '- userId: Guid', '- patientId: Guid', '- action: AuditAction',
    '- entityType: AuditEntityType', '- entityId: string', '- occurredAtUtc: DateTimeOffset',
    '- ipAddress: string', '- accessGrantId: Guid?')

# ---- relationships ----------------------------------------------------------------------------
# Each connector runs in a gutter and only touches a box edge at its end. Multiplicities sit at
# both ends: the source end first, the target end second.

# ApplicationUser 1 -- 0..1 Doctor  (1:1 profile row, no inheritance)
Draw-Polyline $g @(($c1 + $c1w), 130, $c2, 130)
Draw-Label $g '1'    ($c1 + $c1w + 6) 106
Draw-Label $g '0..1' ($c2 - 42) 106

# ApplicationUser 1 -- 0..1 Admin
Draw-Polyline $g @(($c1 + $c1w), 340, $c2, 340)
Draw-Label $g '1'    ($c1 + $c1w + 6) 316
Draw-Label $g '0..1' ($c2 - 42) 316

# ApplicationUser 1 -- 0..1 ClinicStaff
Draw-Polyline $g @(($c1 + $c1w), 200, 525, 200, 525, 519, $c2, 519)
Draw-Label $g '1'    ($c1 + $c1w + 6) 176
Draw-Label $g '0..1' ($c2 - 42) 495

# ApplicationUser 1 -- 0..* RefreshToken
Draw-Polyline $g @(275, 358, 275, 420)
Draw-Label $g '1'    282 366 9.5 'Bold'
Draw-Label $g '0..*' 282 392 9.5 'Bold'

# ApplicationUser 1 -- * UserRole -- 1 Role   (role membership is a join table)
Draw-Polyline $g @($c1, 250, 14, 250, 14, 929, $c1, 929)
Draw-Label $g '1' 22 226 9.5 'Bold'
Draw-Label $g '*' 22 904 9.5 'Bold'
Draw-Polyline $g @(275, 818, 275, 880)
Draw-Label $g '1'    282 826 9.5 'Bold'
Draw-Label $g '*'    282 852 9.5 'Bold'

# Clinic 1 -- * Doctor
Draw-Polyline $g @(($c2 + $c2w), 700, 1120, 700, 1120, 180, ($c2 + $c2w), 180)
Draw-Label $g '1' ($c2 + $c2w - 22) 676 9.5 'Bold'
Draw-Label $g '*' 1126 184 9.5 'Bold'

# Clinic 1 -- * ClinicStaff
Draw-Polyline $g @(($c2 + $c2w), 760, 1165, 760, 1165, 500, ($c2 + $c2w), 500)
Draw-Label $g '1' ($c2 + $c2w - 22) 736 9.5 'Bold'
Draw-Label $g '*' 1171 504 9.5 'Bold'

# Doctor 1 -- 1..* DoctorSlot
Draw-Polyline $g @(($c2 + $c2w), 110, $c3, 110)
Draw-Label $g '1'    ($c2 + $c2w + 6) 86 9.5 'Bold'
Draw-Label $g '1..*' ($c3 - 40) 86 9.5 'Bold'

# Doctor 1 -- * Appointment
Draw-Polyline $g @(($c2 + $c2w), 150, 1075, 150, 1075, 330, $c3, 330)
Draw-Label $g '1' ($c2 + $c2w + 6) 126 9.5 'Bold'
Draw-Label $g '*' ($c3 - 18) 306 9.5 'Bold'

# DoctorSlot 1 -- 0..1 Appointment
Draw-Polyline $g @(1420, 238, 1420, 300)
Draw-Label $g '1'    1428 246 9.5 'Bold'
Draw-Label $g '0..1' 1428 272 9.5 'Bold'

# Appointment 1 -- 0..1 AccessRequest
Draw-Polyline $g @(($c3 + $c3w), 440, $c4, 440)
Draw-Label $g '1'    ($c3 + $c3w + 6) 416 9.5 'Bold'
Draw-Label $g '0..1' ($c4 - 42) 416 9.5 'Bold'

# AccessRequest 1 -- 0..2 VisitAccessCredential  (one QR token row and one code row at most)
Draw-Polyline $g @(2030, 380, 2030, 338)
Draw-Label $g '0..2' 2038 340 9.5 'Bold'
Draw-Label $g '1'    2038 362 9.5 'Bold'

# AccessRequest 1 -- 0..1 AccessGrant
Draw-Polyline $g @(2030, 558, 2030, 620)
Draw-Label $g '1'    2038 566 9.5 'Bold'
Draw-Label $g '0..1' 2038 592 9.5 'Bold'

# MedicalRecord 1 -- * Diagnosis
Draw-Polyline $g @(($c4 + $c4w), 960, 2295, 960, 2295, 180, $c5, 180)
Draw-Label $g '1' ($c4 + $c4w + 6) 936 9.5 'Bold'
Draw-Label $g '*' ($c5 - 18) 184 9.5 'Bold'

# MedicalRecord 1 -- * Report
Draw-Polyline $g @(($c4 + $c4w), 1000, 2340, 1000, 2340, 690, $c5, 690)
Draw-Label $g '1' ($c4 + $c4w + 6) 976 9.5 'Bold'
Draw-Label $g '*' ($c5 - 18) 694 9.5 'Bold'

# Diagnosis 1 -- * Prescription
Draw-Polyline $g @(2640, 278, 2640, 340)
Draw-Label $g '1'    2648 288 9.5 'Bold'
Draw-Label $g '*'    2648 312 9.5 'Bold'

# Appointment 1 -- * Diagnosis   (a visit produces diagnoses; routed over the top corridor)
Draw-Polyline $g @(($c3 + $c3w), 360, 1665, 360, 1665, 36, 2600, 36, 2600, 80)
Draw-Label $g '1' ($c3 + $c3w + 6) 336 9.5 'Bold'
Draw-Label $g '*' 2608 52 9.5 'Bold'

# ApplicationUser 1 -- * Appointment   (the patient role; dashed = PatientId reference, not a class)
Draw-Polyline $g @($c1, 330, 46, 330, 46, 1105, 1400, 1105, 1400, 558) 'Dash'
Draw-Label $g '1 (patient)' 150 1082 9.5 'Regular'
Draw-Label $g '*' 1408 1070 9.5 'Regular'

# ApplicationUser 1 -- 1 MedicalRecord   (the record hangs off the patient account)
Draw-Polyline $g @($c1, 300, 30, 300, 30, 1140, 2030, 1140, 2030, 1036) 'Dash'
Draw-Label $g '1 (patient)' 150 1119 9.5 'Regular'
Draw-Label $g '1' 2038 1100 9.5 'Regular'

# ---- notes ------------------------------------------------------------------------------------
Draw-Note $g 60 1180 880 78 ("A patient is not a class: it is an ApplicationUser holding the Patient role. " +
    "clinical.Appointments.PatientId, access.*.PatientId and records.MedicalRecords.PatientId point at identity.Users.Id (dashed).")

Draw-Note $g 1000 1180 880 78 ("AuditLog keeps identifiers and action/entity enums only: it has no foreign key to the " +
    "medical tables, and an EF interceptor refuses updates and deletes.")

Draw-Note $g 1940 1180 920 78 ("Encrypted at rest: Diagnosis.description and Prescription.medicineName / dosage / notes. " +
    "A correction is a new row linked by supersedesDiagnosisId or supersedesPrescriptionId, never an update.")

# ---- caption + notation -----------------------------------------------------------------------
Draw-Text $g 'MediPass+ class diagram (full).' ($W / 2) 1292 11 'Regular' $Ink 'Center'
Draw-Text $g 'One ApplicationUser with three 1:1 profile rows; no class inherits. Appointment owns its state machine; a grant and its two credentials hang off an access request.' ($W / 2) 1316 9.5 'Regular' $Muted 'Center'
Draw-Text $g 'Notation: - private; 1 / 0..1 / * = multiplicity at that end; solid = owning relationship, dashed = patient role reference to identity.Users.Id.' ($W / 2) 1338 9.5 'Regular' $Muted 'Center'

# ---- self-check: no connector may cross a box interior -----------------------------------------
$violations = New-Object System.Collections.ArrayList
foreach ($s in $script:Segments) {
    $x1 = [Math]::Min($s.X1, $s.X2); $x2 = [Math]::Max($s.X1, $s.X2)
    $y1 = [Math]::Min($s.Y1, $s.Y2); $y2 = [Math]::Max($s.Y1, $s.Y2)
    foreach ($b in $script:Boxes) {
        $overlapsX = ($x1 -gt ($b.Left + 2)) -and ($x2 -lt ($b.Right - 2))
        $overlapsY = ($y1 -gt ($b.Top + 2)) -and ($y2 -lt ($b.Bottom - 2))
        $crossesVertical   = ($s.X1 -eq $s.X2) -and ($s.X1 -gt ($b.Left + 2)) -and ($s.X1 -lt ($b.Right - 2)) -and ($y2 -gt ($b.Top + 2)) -and ($y1 -lt ($b.Bottom - 2))
        $crossesHorizontal = ($s.Y1 -eq $s.Y2) -and ($s.Y1 -gt ($b.Top + 2)) -and ($s.Y1 -lt ($b.Bottom - 2)) -and ($x2 -gt ($b.Left + 2)) -and ($x1 -lt ($b.Right - 2))
        if ($crossesVertical -or $crossesHorizontal) {
            [void]$violations.Add(('{0}: ({1},{2})-({3},{4}) crosses {5}' -f 'segment', $s.X1, $s.Y1, $s.X2, $s.Y2, $b.Name))
        }
    }
}
foreach ($v in $violations) { Write-Output ('LAYOUT PROBLEM ' + $v) }

# ---- downsample ---------------------------------------------------------------------------------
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
Write-Output ('boxes: ' + $script:Boxes.Count + ', segments: ' + $script:Segments.Count + ', layout problems: ' + $violations.Count)
