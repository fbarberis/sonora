$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "dist-portable\Sonora"

Write-Host "Building Sonora (server + web + desktop)..."
Set-Location $root
npm run build:server
npm run build:web
npm run build:desktop

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force -Path $out | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $out "server") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $out "web") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $out "desktop") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $out "bridge") | Out-Null

Copy-Item -Recurse (Join-Path $root "server\dist") (Join-Path $out "server\dist")
Copy-Item (Join-Path $root "server\package.json") (Join-Path $out "server\package.json")
Copy-Item -Recurse (Join-Path $root "web\dist") (Join-Path $out "web\dist")
Copy-Item -Recurse (Join-Path $root "desktop\dist") (Join-Path $out "desktop\dist")
Copy-Item (Join-Path $root "desktop\package.json") (Join-Path $out "desktop\package.json")
Copy-Item -Recurse (Join-Path $root "bridge\*") (Join-Path $out "bridge\")
Copy-Item (Join-Path $root "package.json") (Join-Path $out "package.json")
Copy-Item (Join-Path $root "start_sonora.bat") (Join-Path $out "start_sonora.bat")
Copy-Item (Join-Path $root "README.md") (Join-Path $out "README.md")

if (Test-Path (Join-Path $root "sonora-mobile.apk")) {
  Copy-Item (Join-Path $root "sonora-mobile.apk") (Join-Path $out "sonora-mobile.apk")
}

Write-Host "Portable package created at: $out"
