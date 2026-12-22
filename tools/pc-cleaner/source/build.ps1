# Builds OPRX-PC-Cleaner.exe with the C# compiler that ships with Windows (.NET Framework 4.8).
# Run from this folder:  powershell -ExecutionPolicy Bypass -File .\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$site = Resolve-Path (Join-Path $here '..\..\..')
$out  = Join-Path $here '..\OPRX-PC-Cleaner.exe'
$csc  = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$fw   = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'

# Shared website files are embedded so the app looks and sounds like the site.
$res = @(
  "/resource:$(Join-Path $here 'ui.html'),ui.html",
  "/resource:$(Join-Path $site 'tools\shared\tool.css'),tool.css",
  "/resource:$(Join-Path $site 'assets\sfx.js'),sfx.js",
  "/resource:$(Join-Path $site 'assets\intro.js'),intro.js",
  "/resource:$(Join-Path $site 'assets\logo-512.webp'),logo-512.webp",
  "/resource:$(Join-Path $here 'icon.png'),icon.png"
)
& $csc /nologo /target:winexe /optimize+ /platform:anycpu "/out:$out" "/win32icon:$(Join-Path $here 'icon.ico')" "/win32manifest:$(Join-Path $here 'app.manifest')" `
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "/r:$fw\System.Web.Extensions.dll" `
  @res (Join-Path $here 'Program.cs')
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
$f = Get-Item $out
$sha = (Get-FileHash $out -Algorithm SHA256).Hash
"Built $($f.FullName)  ($([math]::Round($f.Length/1KB)) KB)"
"SHA-256: $sha"

# Keep version.json (read by the app's update check and the download page) in sync.
$ver = [regex]::Match((Get-Content (Join-Path $here 'Program.cs') -Raw), 'const string Version = "([^"]+)"').Groups[1].Value
$vj = Join-Path $here '..\version.json'
$j = if (Test-Path $vj) { Get-Content $vj -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{ notes = @() } }
$j | Add-Member -Force NoteProperty version $ver
$j | Add-Member -Force NoteProperty file 'OPRX-PC-Cleaner.exe'
$j | Add-Member -Force NoteProperty size $f.Length
$j | Add-Member -Force NoteProperty sha256 $sha
[IO.File]::WriteAllText($vj, ($j | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
"version.json -> v$ver"
