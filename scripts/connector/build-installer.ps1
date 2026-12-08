$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "../..")
try {
  # Generar isologo .ico desde assets/connector/exa-isologo.png (marca EXA circular)
  Add-Type -AssemblyName System.Drawing
  $pngPath = Join-Path (Get-Location) "assets\connector\exa-isologo.png"
  if (-not (Test-Path $pngPath)) { $pngPath = Join-Path (Get-Location) "public\exa-mark.png" }
  $icoPath = Join-Path (Get-Location) "assets\connector\exa-ati.ico"
  $distIco = Join-Path (Get-Location) "scripts\connector\distribution\exa-ati.ico"
  New-Item -ItemType Directory -Force -Path (Split-Path $icoPath) | Out-Null

  $src = [System.Drawing.Bitmap]::FromFile($pngPath)
  try {
    $sizes = @(16, 32, 48, 64, 128, 256)
    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter $ms
    $bw.Write([uint16]0)      # reserved
    $bw.Write([uint16]1)      # type icon
    $bw.Write([uint16]$sizes.Count)
    $frames = @()
    foreach ($size in $sizes) {
      $bmp = New-Object System.Drawing.Bitmap $size, $size
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.Clear([System.Drawing.Color]::Transparent)
      $g.DrawImage($src, 0, 0, $size, $size)
      $g.Dispose()
      $pngMs = New-Object System.IO.MemoryStream
      $bmp.Save($pngMs, [System.Drawing.Imaging.ImageFormat]::Png)
      $frames += , @{ Size = $size; Bytes = $pngMs.ToArray() }
      $pngMs.Dispose()
      $bmp.Dispose()
    }
    $offset = 6 + (16 * $frames.Count)
    foreach ($frame in $frames) {
      $s = [int]$frame.Size
      $bw.Write([byte]($(if ($s -ge 256) { 0 } else { $s })))
      $bw.Write([byte]($(if ($s -ge 256) { 0 } else { $s })))
      $bw.Write([byte]0)
      $bw.Write([byte]0)
      $bw.Write([uint16]1)
      $bw.Write([uint16]32)
      $bw.Write([uint32]$frame.Bytes.Length)
      $bw.Write([uint32]$offset)
      $offset += $frame.Bytes.Length
    }
    foreach ($frame in $frames) { $bw.Write($frame.Bytes) }
    $bw.Flush()
    [IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
    Copy-Item -Force $icoPath $distIco
    $ms.Dispose()
  } finally {
    $src.Dispose()
  }

  & powershell -NoProfile -ExecutionPolicy Bypass -File scripts\connector\build-panel-host.ps1
  if ($LASTEXITCODE) { throw "Error al compilar PanelHost" }

  node scripts/connector/build-package.mjs
  if ($LASTEXITCODE) { throw "Error al preparar el paquete" }

  $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  & $csc /nologo /target:winexe /win32icon:assets\connector\exa-ati.ico `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll `
    /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    /resource:assets\connector\conector-sri-windows.zip,connector.zip `
    /resource:assets\connector\exa-ati.ico,exa.ico `
    /out:assets\connector\Conector-SRI.exe `
    scripts\connector\Installer.cs
  if ($LASTEXITCODE) { throw "Error al compilar el instalador" }

  Write-Host "Instalador listo: assets\connector\Conector-SRI.exe"
} finally { Pop-Location }
