$ErrorActionPreference = "Stop"
$root = Resolve-Path (Join-Path $PSScriptRoot "../..")
Set-Location $root

$ver = "1.0.2903.40"
$pkgName = "microsoft.web.webview2.$ver"
$cache = Join-Path $env:TEMP "exa-webview2-$ver"
$nupkg = Join-Path $cache "$pkgName.nupkg"
$extract = Join-Path $cache "pkg"
$dist = Join-Path $root "scripts\connector\distribution"
$libDir = Join-Path $dist "webview2"

New-Item -ItemType Directory -Force -Path $cache, $libDir | Out-Null

if (-not (Test-Path (Join-Path $extract "lib\net462\Microsoft.Web.WebView2.WinForms.dll"))) {
  $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$ver/$pkgName.nupkg"
  Write-Host "Descargando WebView2 $ver..."
  Invoke-WebRequest -Uri $url -OutFile $nupkg -UseBasicParsing
  if (Test-Path $extract) { Remove-Item -Recurse -Force $extract }
  $zip = Join-Path $cache "$pkgName.zip"
  Copy-Item -Force $nupkg $zip
  Expand-Archive -LiteralPath $zip -DestinationPath $extract -Force
}

$winForms = Join-Path $extract "lib\net462\Microsoft.Web.WebView2.WinForms.dll"
$core = Join-Path $extract "lib\net462\Microsoft.Web.WebView2.Core.dll"
$loader = Join-Path $extract "runtimes\win-x64\native\WebView2Loader.dll"
foreach ($f in @($winForms, $core, $loader)) {
  if (-not (Test-Path $f)) { throw "Falta dependencia WebView2: $f" }
}

Copy-Item -Force $winForms, $core, $loader $libDir
# CLR y el loader nativo deben vivir junto a PanelHost.exe
Copy-Item -Force $winForms, $core, $loader $dist

$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "No se encontró csc.exe ( .NET Framework 4.x )" }

$out = Join-Path $dist "PanelHost.exe"
$ico = Join-Path $root "assets\connector\exa-ati.ico"
$iconArg = @()
if (Test-Path $ico) { $iconArg = @("/win32icon:$ico") }

& $csc /nologo /target:winexe /platform:x64 @iconArg `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll `
  /r:"$core" /r:"$winForms" `
  /out:"$out" `
  "scripts\connector\PanelHost.cs"

if ($LASTEXITCODE) { throw "Error al compilar PanelHost.exe" }
Write-Host "PanelHost listo: $out"
