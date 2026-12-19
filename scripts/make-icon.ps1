Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$resDir = Join-Path $root 'resources'
$buildDir = Join-Path $root 'build'
$tmpDir = Join-Path $buildDir 'icon-tmp'
New-Item -ItemType Directory -Force -Path $resDir, $buildDir, $tmpDir | Out-Null

function New-IconBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $pad = [float]($size * 0.06)
  $w = [float]($size - 2 * $pad)
  $r = [float]($size * 0.22)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($pad, $pad, $r, $r, 180, 90)
  $path.AddArc([float]($pad + $w - $r), $pad, $r, $r, 270, 90)
  $path.AddArc([float]($pad + $w - $r), [float]($pad + $w - $r), $r, $r, 0, 90)
  $path.AddArc($pad, [float]($pad + $w - $r), $r, $r, 90, 90)
  $path.CloseFigure()
  $rect = New-Object System.Drawing.RectangleF $pad, $pad, $w, $w
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 79, 140, 255)), ([System.Drawing.Color]::FromArgb(255, 46, 230, 168)), 45
  $g.FillPath($brush, $path)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([float]($size * 0.11))
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  [System.Drawing.PointF[]]$pts = @(
    (New-Object System.Drawing.PointF ([float]($size * 0.26)), ([float]($size * 0.53))),
    (New-Object System.Drawing.PointF ([float]($size * 0.43)), ([float]($size * 0.70))),
    (New-Object System.Drawing.PointF ([float]($size * 0.75)), ([float]($size * 0.33)))
  )
  $g.DrawLines($pen, $pts)
  $g.Dispose()
  $pen.Dispose()
  $brush.Dispose()
  $path.Dispose()
  return $bmp
}

$sizes = @(256, 128, 64, 48, 32, 16)
foreach ($s in $sizes) {
  $bmp = New-IconBitmap $s
  $out = Join-Path $tmpDir ("{0}.png" -f $s)
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  if ($s -eq 256) {
    Copy-Item $out (Join-Path $resDir 'icon.png') -Force
  }
}

$pngs = @()
foreach ($s in $sizes) {
  $pngs += ,@($s, [System.IO.File]::ReadAllBytes((Join-Path $tmpDir ("{0}.png" -f $s))))
}

$fs = [System.IO.File]::Create((Join-Path $buildDir 'icon.ico'))
$bw = New-Object System.IO.BinaryWriter $fs
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$pngs.Count)
$offset = 6 + 16 * $pngs.Count
foreach ($entry in $pngs) {
  $s = [int]$entry[0]
  $bytes = [byte[]]$entry[1]
  $dim = if ($s -ge 256) { [byte]0 } else { [byte]$s }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $bytes.Length
}
foreach ($entry in $pngs) {
  $bytes = [byte[]]$entry[1]
  $bw.Write($bytes)
}
$bw.Flush()
$bw.Close()
$fs.Close()
Remove-Item -Recurse -Force $tmpDir
Write-Output "icon generated: resources/icon.png, build/icon.ico"
