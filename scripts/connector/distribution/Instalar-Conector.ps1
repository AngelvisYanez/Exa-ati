$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $node -or -not $npm) {
  throw 'Instale Node.js 20.9 o superior antes de continuar.'
}
$nodeMajor = [int](& node.exe -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 20) {
  throw 'El conector requiere Node.js 20.9 o superior.'
}

$serverUrl = 'https://ati.exacontable.com'
$brandRed = [Drawing.Color]::FromArgb(160, 37, 37)
$gray50 = [Drawing.Color]::FromArgb(245, 245, 243)
$gray500 = [Drawing.Color]::FromArgb(111, 111, 109)
$gray700 = [Drawing.Color]::FromArgb(64, 64, 62)
$white = [Drawing.Color]::White

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object Windows.Forms.Form
$form.Text = 'EXA-ATI | Configurar conector SRI'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [Drawing.Size]::new(440, 320)
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.BackColor = $gray50
$form.Font = [Drawing.Font]::new('Segoe UI', 9)

$header = New-Object Windows.Forms.Panel
$header.SetBounds(0, 0, 440, 56)
$header.BackColor = $brandRed
$form.Controls.Add($header)

$title = New-Object Windows.Forms.Label
$title.Text = 'EXA-ATI · Autorizar conector'
$title.ForeColor = $white
$title.Font = [Drawing.Font]::new('Segoe UI Semibold', 12)
$title.SetBounds(16, 16, 400, 24)
$header.Controls.Add($title)

$card = New-Object Windows.Forms.Panel
$card.SetBounds(20, 72, 400, 220)
$card.BackColor = $white
$form.Controls.Add($card)

$info = New-Object Windows.Forms.Label
$info.Text = "Se conectará a $serverUrl. Ingresa tu cuenta de EXA-ATI para autorizar este equipo."
$info.ForeColor = $gray700
$info.SetBounds(16, 12, 368, 36)
$card.Controls.Add($info)

$lblLogin = New-Object Windows.Forms.Label
$lblLogin.Text = 'CORREO O RUC'
$lblLogin.ForeColor = $gray500
$lblLogin.Font = [Drawing.Font]::new('Segoe UI Semibold', 8)
$lblLogin.SetBounds(16, 56, 368, 16)
$card.Controls.Add($lblLogin)

$login = New-Object Windows.Forms.TextBox
$login.SetBounds(16, 76, 368, 28)
$login.BorderStyle = 'FixedSingle'
$card.Controls.Add($login)

$lblPass = New-Object Windows.Forms.Label
$lblPass.Text = 'CONTRASEÑA DE EXA-ATI'
$lblPass.ForeColor = $gray500
$lblPass.Font = [Drawing.Font]::new('Segoe UI Semibold', 8)
$lblPass.SetBounds(16, 116, 368, 16)
$card.Controls.Add($lblPass)

$password = New-Object Windows.Forms.TextBox
$password.UseSystemPasswordChar = $true
$password.SetBounds(16, 136, 368, 28)
$password.BorderStyle = 'FixedSingle'
$card.Controls.Add($password)

$save = New-Object Windows.Forms.Button
$save.Text = 'Autorizar e instalar'
$save.SetBounds(16, 176, 368, 36)
$save.FlatStyle = 'Flat'
$save.FlatAppearance.BorderSize = 0
$save.BackColor = $brandRed
$save.ForeColor = $white
$save.Font = [Drawing.Font]::new('Segoe UI Semibold', 10)
$card.Controls.Add($save)
$form.AcceptButton = $save

$script:connectorKey = $null
$save.Add_Click({
  if ([string]::IsNullOrWhiteSpace($login.Text)) {
    [Windows.Forms.MessageBox]::Show($form, 'Indica tu correo o RUC de EXA-ATI.') | Out-Null
    return
  }
  if ([string]::IsNullOrWhiteSpace($password.Text)) {
    [Windows.Forms.MessageBox]::Show($form, 'Indica la contraseña de EXA-ATI.') | Out-Null
    return
  }
  $bodyObj = @{ email = $login.Text.Trim(); password = $password.Text }
  $body = $bodyObj | ConvertTo-Json
  try {
    $response = Invoke-RestMethod -Method Post `
      -Uri "$serverUrl/api/sri/local-connector/register" `
      -ContentType 'application/json; charset=utf-8' `
      -Body ([Text.Encoding]::UTF8.GetBytes($body)) `
      -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 30
  } catch {
    $detail = $_.ErrorDetails.Message
    if (-not $detail) { $detail = $_.Exception.Message }
    [Windows.Forms.MessageBox]::Show($form, "No se pudo autorizar el conector.`n$detail") | Out-Null
    return
  }
  if (-not $response.connectorKey -or $response.connectorKey.Length -lt 32) {
    [Windows.Forms.MessageBox]::Show($form, 'El servidor no devolvió una clave de conector válida.') | Out-Null
    return
  }
  $script:connectorKey = [string]$response.connectorKey
  $password.Clear()
  $form.DialogResult = 'OK'
})

try {
  if ($form.ShowDialog() -ne 'OK') { exit 2 }
  $secureKey = ConvertTo-SecureString $script:connectorKey -AsPlainText -Force
  $script:connectorKey = $null
} finally { $form.Dispose() }

$configDir = Join-Path $env:APPDATA 'EXA-ATI'
New-Item -ItemType Directory -Path $configDir -Force | Out-Null
$configPath = Join-Path $configDir 'conector-sri.json'
@{
  serverUrl = $serverUrl
  protectedKey = ConvertFrom-SecureString $secureKey
} | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8

Push-Location $root
try {
  Write-Host 'Instalando dependencias del conector. Esto puede tardar varios minutos...'
  & npm.cmd ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm ci no pudo completar la instalación.' }
} finally {
  Pop-Location
}

Write-Host 'Instalación terminada. Ejecute Iniciar-Conector.cmd desde esta carpeta.'
