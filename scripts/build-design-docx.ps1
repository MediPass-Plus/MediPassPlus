# Builds Documentations/MediPass+_System_Analysis_and_Design.docx from
# docs/design/system-analysis-and-design.md.
#
# The Word file is a rendering of the Markdown, not a second source of truth: edit the Markdown and
# run this script again. The formatting follows the other deliverable in Documentations/ (Calibri,
# A4, 1440-twip margins, the same heading colours), so the two documents look like siblings.
#
# Usage, from the repository root:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-design-docx.ps1
#
# Optional figure override, for an image that lives only on an unmerged branch. Name the file the
# Markdown refers to and the replacement path, one pair per argument:
#
#     powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-design-docx.ps1 `
#         -FigureOverrides 'MediPass_Class_Diagram_Part1_Users_Clinics.png=C:\temp\part1.png'

param(
    [string]$MarkdownPath = 'docs/design/system-analysis-and-design.md',
    [string]$OutputPath   = 'Documentations/MediPass+_System_Analysis_and_Design.docx',
    [string[]]$FigureOverrides = @()
)

$ImageOverrides = @{}
foreach ($pair in $FigureOverrides) {
    $idx = $pair.IndexOf('=')
    if ($idx -gt 0) { $ImageOverrides[$pair.Substring(0, $idx)] = $pair.Substring($idx + 1) }
}

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not [System.IO.Path]::IsPathRooted($MarkdownPath)) { $MarkdownPath = Join-Path $RepoRoot $MarkdownPath }
if (-not [System.IO.Path]::IsPathRooted($OutputPath))   { $OutputPath   = Join-Path $RepoRoot $OutputPath }

$TextWidthTwips = 9028          # A4 (11908) minus two 1440 margins
$EmuPerInch     = 914400
$MaxImageWidth  = [int](6.2 * $EmuPerInch)
$MaxImageHeight = [int](7.6 * $EmuPerInch)

function Esc([string]$s) {
    if ($null -eq $s) { return '' }
    return $s.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;')
}

# ---- inline rendering ---------------------------------------------------------------------------
# **bold**, `code` and [text](url). Everything else is plain.
#
# A bold span may contain a code span (**From `.env`**), so the bold branch splits on the backtick
# and renders the odd segments in Consolas: otherwise the backticks survive into the document as
# literal characters.
function BoldRuns([string]$text) {
    $out = New-Object System.Text.StringBuilder
    $segments = $text -split '`'
    for ($k = 0; $k -lt $segments.Count; $k++) {
        if ($segments[$k] -eq '') { continue }
        if ($k % 2 -eq 0) {
            [void]$out.Append('<w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">' + (Esc $segments[$k]) + '</w:t></w:r>')
        }
        else {
            [void]$out.Append('<w:r><w:rPr><w:b/><w:bCs/><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:color w:val="333333"/></w:rPr><w:t xml:space="preserve">' + (Esc $segments[$k]) + '</w:t></w:r>')
        }
    }
    return $out.ToString()
}

function Runs([string]$text) {
    $out = New-Object System.Text.StringBuilder
    $pattern = '\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)'
    $pos = 0
    foreach ($m in [regex]::Matches($text, $pattern)) {
        if ($m.Index -gt $pos) {
            $plain = Esc $text.Substring($pos, $m.Index - $pos)
            [void]$out.Append('<w:r><w:t xml:space="preserve">' + $plain + '</w:t></w:r>')
        }
        if ($m.Groups[1].Success) {
            [void]$out.Append((BoldRuns $m.Groups[1].Value))
        }
        elseif ($m.Groups[2].Success) {
            [void]$out.Append('<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:color w:val="333333"/></w:rPr><w:t xml:space="preserve">' + (Esc $m.Groups[2].Value) + '</w:t></w:r>')
        }
        else {
            # [text](url): render the label with its inline formatting, then append the target in
            # parentheses so a printed copy still carries it.
            $target = Esc $m.Groups[4].Value
            [void]$out.Append((Runs $m.Groups[3].Value))
            [void]$out.Append('<w:r><w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve"> (' + $target + ')</w:t></w:r>')
        }
        $pos = $m.Index + $m.Length
    }
    if ($pos -lt $text.Length) {
        [void]$out.Append('<w:r><w:t xml:space="preserve">' + (Esc $text.Substring($pos)) + '</w:t></w:r>')
    }
    return $out.ToString()
}

function Para([string]$text, [string]$style = '', [string]$extraPPr = '') {
    $ppr = ''
    if ($style -or $extraPPr) {
        $ppr = '<w:pPr>'
        if ($style) { $ppr += '<w:pStyle w:val="' + $style + '"/>' }
        $ppr += $extraPPr + '</w:pPr>'
    }
    return '<w:p>' + $ppr + (Runs $text) + '</w:p>'
}

# ---- block parsing -------------------------------------------------------------------------------
$lines = Get-Content -LiteralPath $MarkdownPath -Encoding UTF8
$blocks = New-Object System.Collections.ArrayList
$i = 0
while ($i -lt $lines.Count) {
    $line = $lines[$i]

    if ([string]::IsNullOrWhiteSpace($line)) { $i++; continue }

    # fenced code
    if ($line.TrimStart().StartsWith('```')) {
        $i++
        $code = New-Object System.Collections.ArrayList
        while ($i -lt $lines.Count -and -not $lines[$i].TrimStart().StartsWith('```')) {
            [void]$code.Add($lines[$i]); $i++
        }
        $i++
        [void]$blocks.Add([pscustomobject]@{ Kind = 'code'; Lines = $code })
        continue
    }

    # heading
    if ($line -match '^(#{1,4})\s+(.*)$') {
        [void]$blocks.Add([pscustomobject]@{ Kind = 'heading'; Level = $Matches[1].Length; Text = $Matches[2].Trim() })
        $i++
        continue
    }

    # table
    if ($line.TrimStart().StartsWith('|')) {
        $rows = New-Object System.Collections.ArrayList
        while ($i -lt $lines.Count -and $lines[$i].TrimStart().StartsWith('|')) {
            $raw = $lines[$i].Trim()
            $raw = $raw.Substring(1)
            if ($raw.EndsWith('|')) { $raw = $raw.Substring(0, $raw.Length - 1) }
            $cells = $raw.Split('|') | ForEach-Object { $_.Trim() }
            if (-not ($cells -join '' | Where-Object { $_ -match '^-+$' })) {
                $isSeparator = ($cells | Where-Object { $_ -notmatch '^:?-{3,}:?$' }).Count -eq 0
                if (-not $isSeparator) { [void]$rows.Add($cells) }
            }
            $i++
        }
        [void]$blocks.Add([pscustomobject]@{ Kind = 'table'; Rows = $rows })
        continue
    }

    # blockquote
    if ($line.TrimStart().StartsWith('>')) {
        $text = ''
        while ($i -lt $lines.Count -and $lines[$i].TrimStart().StartsWith('>')) {
            $t = $lines[$i].TrimStart()
            $t = $t.Substring(1).Trim()
            $text = if ($text) { $text + ' ' + $t } else { $t }
            $i++
        }
        [void]$blocks.Add([pscustomobject]@{ Kind = 'quote'; Text = $text })
        continue
    }

    # list item (bullet or ordered)
    if ($line -match '^(\s*)([-*]|\d+\.)\s+(.*)$') {
        $indent = $Matches[1].Length
        $marker = $Matches[2]
        $text = $Matches[3]
        $i++
        while ($i -lt $lines.Count -and -not [string]::IsNullOrWhiteSpace($lines[$i]) -and
               $lines[$i] -match '^\s+' -and $lines[$i] -notmatch '^(\s*)([-*]|\d+\.)\s+') {
            $text = $text + ' ' + $lines[$i].Trim()
            $i++
        }
        $bullet = if ($marker -match '^\d') { $marker } else { [char]0x2022 }
        [void]$blocks.Add([pscustomobject]@{ Kind = 'list'; Level = [int]($indent / 2); Marker = $bullet; Text = $text })
        continue
    }

    # paragraph: join the wrapped lines
    $text = $line.Trim()
    $i++
    while ($i -lt $lines.Count -and -not [string]::IsNullOrWhiteSpace($lines[$i]) -and
           $lines[$i] -notmatch '^(#{1,4})\s' -and -not $lines[$i].TrimStart().StartsWith('|') -and
           -not $lines[$i].TrimStart().StartsWith('```') -and -not $lines[$i].TrimStart().StartsWith('>') -and
           $lines[$i] -notmatch '^(\s*)([-*]|\d+\.)\s+') {
        $text = $text + ' ' + $lines[$i].Trim()
        $i++
    }
    [void]$blocks.Add([pscustomobject]@{ Kind = 'para'; Text = $text })
}

# ---- body rendering ------------------------------------------------------------------------------
$body = New-Object System.Text.StringBuilder

function Add-Body([string]$xml) { [void]$body.Append($xml) }

$docTitle = ''
$docSubtitle = ''
$firstHeadingSeen = $false

foreach ($b in $blocks) {
    switch ($b.Kind) {
        'heading' {
            if ($b.Level -eq 1 -and -not $firstHeadingSeen) {
                $firstHeadingSeen = $true
                $parts = $b.Text -split (' ' + [char]0x2014 + ' '), 2
                $docTitle = $parts[0].Trim()
                $docSubtitle = if ($parts.Count -gt 1) { $parts[1].Trim() } else { '' }
                continue
            }
            $style = switch ($b.Level) { 2 { 'Heading1' } 3 { 'Heading2' } default { 'Heading3' } }
            Add-Body (Para $b.Text $style)
        }
        'para' {
            Add-Body (Para $b.Text)
        }
        'quote' {
            Add-Body ('<w:p><w:pPr><w:pStyle w:val="Normal"/><w:ind w:left="360"/><w:spacing w:before="120" w:after="120"/>' +
                      '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="2E74B5"/></w:pBdr></w:pPr>' +
                      (Runs $b.Text) + '</w:p>')
        }
        'list' {
            $left = 425 + ($b.Level * 360)
            $markerRun = '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">' + (Esc ([string]$b.Marker)) + '</w:t></w:r><w:r><w:tab/></w:r>'
            Add-Body ('<w:p><w:pPr><w:spacing w:before="40" w:after="40"/><w:ind w:left="' + $left + '" w:hanging="285"/>' +
                      '<w:tabs><w:tab w:val="left" w:pos="' + $left + '"/></w:tabs></w:pPr>' + $markerRun + (Runs $b.Text) + '</w:p>')
        }
        'code' {
            foreach ($cl in $b.Lines) {
                $t = Esc $cl
                Add-Body ('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' +
                          '<w:shd w:val="clear" w:color="auto" w:fill="F4F6F8"/><w:keepLines/></w:pPr>' +
                          '<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/><w:szCs w:val="18"/><w:color w:val="1A1A1A"/></w:rPr>' +
                          '<w:t xml:space="preserve">' + $t + '</w:t></w:r></w:p>')
            }
            Add-Body '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>'
        }
        'table' {
            if ($b.Rows.Count -eq 0) { continue }
            # Column widths follow the longest cell in each column, so a two-column table of prose is
            # not split evenly.
            $cols = $b.Rows[0].Count
            $lens = @()
            for ($c = 0; $c -lt $cols; $c++) {
                $max = 6
                foreach ($r in $b.Rows) {
                    if ($c -lt $r.Count) {
                        $len = ($r[$c] -replace '\*\*|`', '').Length
                        if ($len -gt $max) { $max = $len }
                    }
                }
                $lens += $max
            }
            $total = ($lens | Measure-Object -Sum).Sum
            $widths = @()
            foreach ($l in $lens) { $widths += [int]($TextWidthTwips * $l / $total) }

            $tbl = '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/>' +
                   '<w:tblW w:w="' + $TextWidthTwips + '" w:type="dxa"/>' +
                   '<w:tblBorders>' +
                   '<w:top w:val="single" w:sz="6" w:space="0" w:color="A6B3C4"/>' +
                   '<w:left w:val="single" w:sz="6" w:space="0" w:color="A6B3C4"/>' +
                   '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="A6B3C4"/>' +
                   '<w:right w:val="single" w:sz="6" w:space="0" w:color="A6B3C4"/>' +
                   '<w:insideH w:val="single" w:sz="6" w:space="0" w:color="D5DCE6"/>' +
                   '<w:insideV w:val="single" w:sz="6" w:space="0" w:color="D5DCE6"/>' +
                   '</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
                   '<w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar>' +
                   '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>'
            $tbl += '<w:tblGrid>'
            foreach ($w in $widths) { $tbl += '<w:gridCol w:w="' + $w + '"/>' }
            $tbl += '</w:tblGrid>'

            for ($r = 0; $r -lt $b.Rows.Count; $r++) {
                $isHeader = ($r -eq 0)
                $fill = if ($isHeader) { 'E8EDF4' } elseif ($r % 2 -eq 0) { 'F7F9FB' } else { 'FFFFFF' }
                $tbl += '<w:tr>'
                if ($isHeader) { $tbl += '<w:trPr><w:tblHeader/></w:trPr>' }
                for ($c = 0; $c -lt $cols; $c++) {
                    $cell = if ($c -lt $b.Rows[$r].Count) { $b.Rows[$r][$c] } else { '' }
                    $runs = if ($isHeader) {
                        '<w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">' + (Esc ($cell -replace '\*\*|`', '')) + '</w:t></w:r>'
                    } else { Runs $cell }
                    $tbl += '<w:tc><w:tcPr><w:tcW w:w="' + $widths[$c] + '" w:type="dxa"/>' +
                            '<w:shd w:val="clear" w:color="auto" w:fill="' + $fill + '"/>' +
                            '<w:vAlign w:val="top"/></w:tcPr>' +
                            '<w:p><w:pPr><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>' + $runs + '</w:p></w:tc>'
                }
                $tbl += '</w:tr>'
            }
            $tbl += '</w:tbl>'
            Add-Body $tbl
            Add-Body '<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>'
        }
    }
}

# ---- figures -------------------------------------------------------------------------------------
# The section-13 table is the list of figures; the images themselves are appended as "Appendix A".
$figureRows = @()
foreach ($b in $blocks) {
    if ($b.Kind -ne 'table') { continue }
    foreach ($r in $b.Rows) {
        foreach ($cell in $r) {
            if ($cell -match '`(Diagrams/[^`]+\.png)`') {
                # Capture immediately: the Where-Object below would overwrite $Matches.
                $figurePath = $Matches[1]
                $captionCells = @($r | Where-Object { $_ -notmatch 'Diagrams/[^`]+\.png' })
                $figureRows += ,@($captionCells + $figurePath)
            }
        }
    }
}

$media = New-Object System.Collections.ArrayList
$imageRels = New-Object System.Collections.ArrayList
$relId = 10
$figureXml = New-Object System.Text.StringBuilder
$figNo = 0

foreach ($row in $figureRows) {
    $path = $row[-1]
    $file = Join-Path $RepoRoot ($path -replace '/', '\')
    $name = [System.IO.Path]::GetFileName($file)
    if ($ImageOverrides.ContainsKey($name)) { $file = $ImageOverrides[$name] }
    if (-not (Test-Path -LiteralPath $file)) {
        Write-Output ('  MISSING FIGURE ' + $path)
        continue
    }
    $figNo++
    $caption = ($row[0] -replace '\*\*|`', '').Trim()

    $bmp = [System.Drawing.Bitmap]::FromFile($file)
    $w = $bmp.Width; $h = $bmp.Height
    $bmp.Dispose()
    $cx = [int]($w * $EmuPerInch / 96)
    $cy = [int]($h * $EmuPerInch / 96)
    if ($cx -gt $MaxImageWidth) { $cy = [int]($cy * $MaxImageWidth / $cx); $cx = $MaxImageWidth }
    if ($cy -gt $MaxImageHeight) { $cx = [int]($cx * $MaxImageHeight / $cy); $cy = $MaxImageHeight }

    $entryName = 'image' + $figNo + '.png'
    [void]$media.Add([pscustomobject]@{ Entry = 'word/media/' + $entryName; File = $file })
    $rid = 'rId' + $relId
    [void]$imageRels.Add([pscustomobject]@{ Id = $rid; Target = 'media/' + $entryName })
    $relId++

    [void]$figureXml.Append('<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:after="120"/></w:pPr>' +
        '<w:r><w:rPr><w:b/><w:bCs/><w:sz w:val="20"/><w:szCs w:val="20"/><w:color w:val="1F4D78"/></w:rPr>' +
        '<w:t xml:space="preserve">Figure ' + $figNo + '. ' + (Esc $caption) + '</w:t></w:r></w:p>')
    [void]$figureXml.Append('<w:p><w:pPr><w:keepNext/><w:spacing w:after="60"/></w:pPr>' +
        '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
        '<wp:extent cx="' + $cx + '" cy="' + $cy + '"/>' +
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
        '<wp:docPr id="' + (100 + $figNo) + '" name="Figure ' + $figNo + '"/>' +
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:nvPicPr><pic:cNvPr id="' + (100 + $figNo) + '" name="' + $entryName + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + $rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + $cx + '" cy="' + $cy + '"/></a:xfrm>' +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>' +
        '</wp:inline></w:drawing></w:r></w:p>')
    [void]$figureXml.Append('<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' +
        '<w:r><w:rPr><w:i/><w:iCs/><w:sz w:val="17"/><w:szCs w:val="17"/><w:color w:val="6B7280"/></w:rPr>' +
        '<w:t xml:space="preserve">' + (Esc $path) + '</w:t></w:r></w:p>')
}

Add-Body (Para 'Appendix A. Figures' 'Heading1')
Add-Body (Para ('Every figure below is generated from a script in `Diagrams/src/` and is stored in `Diagrams/`.'))
Add-Body $figureXml.ToString()

# ---- document.xml ---------------------------------------------------------------------------------
$sectPr = '<w:sectPr><w:headerReference w:type="default" r:id="rId4"/><w:footerReference w:type="default" r:id="rId5"/>' +
          '<w:type w:val="nextPage"/><w:pgSz w:w="11908" w:h="16833" w:orient="portrait"/>' +
          '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>' +
          '<w:pgNumType/><w:docGrid w:linePitch="360"/></w:sectPr>'

$sha = ''
try { $sha = (git rev-parse --short HEAD 2>$null) } catch { }
$today = (Get-Date).ToString('yyyy-MM-dd')

$cover = New-Object System.Text.StringBuilder
[void]$cover.Append('<w:p><w:pPr><w:spacing w:before="2400" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="56"/><w:szCs w:val="56"/><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">' + (Esc $docTitle) + '</w:t></w:r></w:p>')
[void]$cover.Append('<w:p><w:pPr><w:spacing w:before="60" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="36"/><w:szCs w:val="36"/><w:color w:val="2E74B5"/></w:rPr><w:t xml:space="preserve">' + (Esc $docSubtitle) + '</w:t></w:r></w:p>')
[void]$cover.Append('<w:p><w:pPr><w:spacing w:before="3000" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="6B7280"/></w:rPr><w:t xml:space="preserve">DEPI graduation project ' + [char]0x00B7 + ' .NET 10 / ASP.NET Core ' + [char]0x00B7 + ' Angular</w:t></w:r></w:p>')
[void]$cover.Append('<w:p><w:pPr><w:spacing w:before="120" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="6B7280"/></w:rPr><w:t xml:space="preserve">Deliverable D4 ' + [char]0x00B7 + ' ' + (Esc $today) + '</w:t></w:r></w:p>')
if ($sha) {
    [void]$cover.Append('<w:p><w:pPr><w:spacing w:before="1200" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">Built from docs/design/system-analysis-and-design.md at ' + (Esc $sha) + '</w:t></w:r></w:p>')
}

$toc = '<w:p><w:pPr><w:pageBreakBefore/><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">Contents</w:t></w:r></w:p>' +
       '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
       '<w:r><w:instrText xml:space="preserve">TOC \o "1-2" \h \z \u</w:instrText></w:r>' +
       '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
       '<w:r><w:t xml:space="preserve">Right-click and choose Update Field to build the table of contents.</w:t></w:r>' +
       '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'

$documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
'xmlns:o="urn:schemas-microsoft-com:office:office" ' +
'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ' +
'xmlns:v="urn:schemas-microsoft-com:vml" ' +
'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">' +
'<w:body>' + $cover.ToString() + $toc + $body.ToString() + $sectPr + '</w:body></w:document>'

# ---- package parts ---------------------------------------------------------------------------------
$stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<w:styles xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" ' +
'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" mc:Ignorable="w14 w15">' +
'<w:docDefaults><w:rPrDefault><w:rPr>' +
'<w:rFonts w:ascii="Calibri" w:cs="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri"/>' +
'<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>' +
'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>' +
'<w:pPr><w:spacing w:after="140" w:line="264" w:lineRule="auto"/></w:pPr></w:style>' +
'<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
'<w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:sz w:val="56"/><w:szCs w:val="56"/></w:rPr></w:style>' +
'<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
'<w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="140"/><w:outlineLvl w:val="0"/></w:pPr>' +
'<w:rPr><w:b/><w:bCs/><w:color w:val="2E74B5"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>' +
'<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
'<w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="260" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr>' +
'<w:rPr><w:b/><w:bCs/><w:color w:val="2E74B5"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
'<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
'<w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="100"/><w:outlineLvl w:val="2"/></w:pPr>' +
'<w:rPr><w:b/><w:bCs/><w:color w:val="1F4D78"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
'<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr>' +
'<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar>' +
'</w:tblPr></w:style>' +
'<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr/></w:style>' +
'</w:styles>'

$headerXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<w:hdr xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
'<w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:cs="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri"/>' +
'<w:color w:val="6B7280"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>' +
'<w:t xml:space="preserve">MediPass+  |  ' + (Esc $docSubtitle) + '</w:t></w:r></w:p></w:hdr>'

$footerRPr = '<w:rPr><w:rFonts w:ascii="Calibri" w:cs="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri"/><w:color w:val="6B7280"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>'
$footerXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<w:ftr xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
'<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' +
'<w:r>' + $footerRPr + '<w:t xml:space="preserve">Page </w:t></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="begin"/></w:r>' +
'<w:r>' + $footerRPr + '<w:instrText xml:space="preserve">PAGE</w:instrText></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="separate"/></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="end"/></w:r>' +
'<w:r>' + $footerRPr + '<w:t xml:space="preserve"> of </w:t></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="begin"/></w:r>' +
'<w:r>' + $footerRPr + '<w:instrText xml:space="preserve">NUMPAGES</w:instrText></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="separate"/></w:r>' +
'<w:r>' + $footerRPr + '<w:fldChar w:fldCharType="end"/></w:r>' +
'</w:p></w:ftr>'

$settingsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
'<w:zoom w:percent="100"/><w:updateFields w:val="true"/>' +
'<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
'</w:settings>'

$contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
'<Default Extension="xml" ContentType="application/xml"/>' +
'<Default Extension="png" ContentType="image/png"/>' +
'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
'<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
'<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
'<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
'<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
'</Types>'

$rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
'<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
'</Relationships>'

$docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
'<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
'<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
foreach ($r in $imageRels) {
    $docRels += '<Relationship Id="' + $r.Id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' + $r.Target + '"/>'
}
$docRels += '</Relationships>'

$coreXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
'<dc:title>' + (Esc ($docTitle + ' ' + [char]0x2014 + ' ' + $docSubtitle)) + '</dc:title>' +
'<dc:creator>MediPass+ team</dc:creator>' +
'<cp:lastModifiedBy>MediPass+ team</cp:lastModifiedBy>' +
'<dcterms:created xsi:type="dcterms:W3CDTF">' + (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssZ') + '</dcterms:created>' +
'<dcterms:modified xsi:type="dcterms:W3CDTF">' + (Get-Date).ToString('yyyy-MM-ddTHH:mm:ssZ') + '</dcterms:modified>' +
'</cp:coreProperties>'

$appXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
'<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
'<Application>MediPass+</Application></Properties>'

# ---- write the package -------------------------------------------------------------------------
$outDir = Split-Path -Parent $OutputPath
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
if (Test-Path -LiteralPath $OutputPath) { Remove-Item -LiteralPath $OutputPath -Force }

$fs = [System.IO.File]::Open($OutputPath, [System.IO.FileMode]::CreateNew)
$zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
function Add-Entry([string]$name, [string]$content) {
    $e = $zip.CreateEntry($name, [System.IO.Compression.CompressionLevel]::Optimal)
    $s = $e.Open()
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($content)
    $s.Write($bytes, 0, $bytes.Length)
    $s.Dispose()
}
function Add-Binary([string]$name, [string]$path) {
    $e = $zip.CreateEntry($name, [System.IO.Compression.CompressionLevel]::Optimal)
    $s = $e.Open()
    $in = [System.IO.File]::OpenRead($path)
    $in.CopyTo($s)
    $in.Dispose()
    $s.Dispose()
}

Add-Entry '[Content_Types].xml' $contentTypes
Add-Entry '_rels/.rels' $rootRels
Add-Entry 'docProps/core.xml' $coreXml
Add-Entry 'docProps/app.xml' $appXml
Add-Entry 'word/document.xml' $documentXml
Add-Entry 'word/styles.xml' $stylesXml
Add-Entry 'word/settings.xml' $settingsXml
Add-Entry 'word/header1.xml' $headerXml
Add-Entry 'word/footer1.xml' $footerXml
Add-Entry 'word/_rels/document.xml.rels' $docRels
foreach ($m in $media) { Add-Binary $m.Entry $m.File }

$zip.Dispose()
$fs.Dispose()

$size = (Get-Item -LiteralPath $OutputPath).Length
Write-Output ('wrote ' + $OutputPath)
Write-Output ('  blocks: ' + $blocks.Count + ', figures: ' + $figNo + ', images: ' + $media.Count + ', bytes: ' + $size)
