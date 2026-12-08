$ErrorActionPreference = 'Stop'
# Compatibilidad: lanza el PanelHost WebView2 (UI alineada a EXA-ATI).
$here = $PSScriptRoot
$hostExe = Join-Path $here 'PanelHost.exe'
if (Test-Path -LiteralPath $hostExe) {
  Start-Process -FilePath $hostExe -WorkingDirectory $here -Wait
  exit $LASTEXITCODE
}

Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.MessageBox]::Show(
  "Falta PanelHost.exe. Regenera el instalador con scripts/connector/build-installer.ps1.",
  "EXA-ATI | Conector SRI"
) | Out-Null
exit 1
