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

$defaultUrl = 'https://ati.exacontable.com'
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object Windows.Forms.Form
$form.Text = 'EXA-ATI | Configurar conector SRI'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [Drawing.Size]::new(460,270)
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
function Add-Label($caption,$y) {
  $label = New-Object Windows.Forms.Label
  $label.Text = $caption
  $label.SetBounds(16,$y,420,20)
  $form.Controls.Add($label)
}
Add-Label 'Dirección de EXA-ATI' 15
$url = New-Object Windows.Forms.ComboBox
$url.SetBounds(16,38,425,24)
$url.DropDownStyle = 'DropDownList'
$url.Items.AddRange(@($defaultUrl,'http://127.0.0.1:3000'))
$url.SelectedIndex = 0
$form.Controls.Add($url)
Add-Label 'Correo o RUC de tu cuenta EXA-ATI' 79
$login = New-Object Windows.Forms.TextBox
$login.SetBounds(16,103,425,25)
$form.Controls.Add($login)
Add-Label 'Contraseña de EXA-ATI' 135
$password = New-Object Windows.Forms.TextBox
$password.UseSystemPasswordChar = $true
$password.SetBounds(16,158,425,25)
$form.Controls.Add($password)
Add-Label 'Se autorizará este equipo automáticamente al validar tu cuenta.' 190
$save = New-Object Windows.Forms.Button
$save.Text = 'Autorizar e instalar'
$save.SetBounds(270,220,170,32)
$form.Controls.Add($save)
$form.AcceptButton = $save
$script:serverUrl = $null
$script:connectorKey = $null
$save.Add_Click({
  if ([string]::IsNullOrWhiteSpace($login.Text)) {
    [Windows.Forms.MessageBox]::Show($form,'Indica tu correo o RUC de EXA-ATI.') | Out-Null
    return
  }
  if ([string]::IsNullOrWhiteSpace($password.Text)) {
    [Windows.Forms.MessageBox]::Show($form,'Indica la contraseña de EXA-ATI.') | Out-Null
    return
  }
  $server = $url.Text.Trim().TrimEnd('/')
  $bodyObj = @{ email = $login.Text.Trim(); password = $password.Text }
  $body = $bodyObj | ConvertTo-Json
  try {
    $response = Invoke-RestMethod -Method Post `
      -Uri "$server/api/sri/local-connector/register" `
      -ContentType 'application/json; charset=utf-8' `
      -Body ([Text.Encoding]::UTF8.GetBytes($body)) `
      -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 30
  } catch {
    $detail = $_.ErrorDetails.Message
    if (-not $detail) { $detail = $_.Exception.Message }
    [Windows.Forms.MessageBox]::Show($form,"No se pudo autorizar el conector.`n$detail") | Out-Null
    return
  }
  if (-not $response.connectorKey -or $response.connectorKey.Length -lt 32) {
    [Windows.Forms.MessageBox]::Show($form,'El servidor no devolvió una clave de conector válida.') | Out-Null
    return
  }
  $script:serverUrl = $server
  $script:connectorKey = [string]$response.connectorKey
  $password.Clear()
  $form.DialogResult = 'OK'
})
try {
  if ($form.ShowDialog() -ne 'OK') { exit 2 }
  $serverUrl = $script:serverUrl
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
