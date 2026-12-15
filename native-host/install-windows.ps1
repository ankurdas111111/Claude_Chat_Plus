# Claude Chat Plus - installs the local Java runner for Chrome and Edge (current user only, no admin).
# What it does: copies JavaRunnerHost.java to %LOCALAPPDATA%\ClaudeChatPlus\JavaRunner, compiles it
# with your JDK, and registers it so ONLY the Claude Chat Plus extension can start it.
$ErrorActionPreference = 'Stop'
$extensionId = 'banepaheiakfaefehjmbnmjefnodnfmb'
$hostName = 'com.claudechatplus.javarunner'
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $env:LOCALAPPDATA 'ClaudeChatPlus\JavaRunner'

Write-Host 'Claude Chat Plus - local Java runner setup' -ForegroundColor Cyan

# 1. Find a JDK (javac), preferring JAVA_HOME, then PATH.
$javac = $null
if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\javac.exe'))) { $javac = Join-Path $env:JAVA_HOME 'bin\javac.exe' }
if (-not $javac) { $cmd = Get-Command javac -ErrorAction SilentlyContinue; if ($cmd) { $javac = $cmd.Source } }
if (-not $javac) {
  Write-Host 'javac was not found. Install a JDK 17 or newer (for example Eclipse Temurin), then run this again.' -ForegroundColor Red
  exit 1
}
$java = Join-Path (Split-Path $javac) 'java.exe'
Write-Host "Using JDK: $(Split-Path (Split-Path $javac))"

# 2. Copy and compile the runner.
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item (Join-Path $source 'JavaRunnerHost.java') $dest -Force
& $javac -encoding UTF-8 -d $dest (Join-Path $dest 'JavaRunnerHost.java')
if ($LASTEXITCODE -ne 0) { Write-Host 'Compiling the runner failed.' -ForegroundColor Red; exit 1 }

# Optional C++ compiler (MinGW g++ or clang++ on PATH) for C++ practice; Java works without it.
$cxx = $null
foreach ($name in @('g++', 'clang++')) { $c = Get-Command $name -ErrorAction SilentlyContinue; if ($c -and -not $cxx) { $cxx = $c.Source } }
if ($cxx) { Write-Host "Using C++ compiler: $cxx" } else { Write-Host 'No C++ compiler found (optional, for C++ practice): install MSYS2 + mingw-w64 gcc, add it to PATH, run this again.' -ForegroundColor Yellow }
$cxxProp = if ($cxx) { " `"-Dccp.cxx=$cxx`"" } else { '' }

# 3. Launcher Chrome starts (absolute java path, so PATH changes later don't break it).
$launcher = Join-Path $dest 'run-host.bat'
[IO.File]::WriteAllText($launcher, "@echo off`r`n`"$java`"$cxxProp -cp `"%~dp0.`" JavaRunnerHost`r`n")

# 4. Host manifest (written without a BOM) and registry entries.
$manifestPath = Join-Path $dest "$hostName.json"
$manifest = [ordered]@{
  name = $hostName
  description = 'Claude Chat Plus local Java runner'
  path = $launcher
  type = 'stdio'
  allowed_origins = @("chrome-extension://$extensionId/")
} | ConvertTo-Json
[IO.File]::WriteAllText($manifestPath, $manifest)
foreach ($browser in @('Google\Chrome', 'Microsoft\Edge')) {
  $key = "HKCU:\Software\$browser\NativeMessagingHosts\$hostName"
  New-Item -Path $key -Force | Out-Null
  Set-Item -Path $key -Value $manifestPath
}

# Firefox reads its own manifest (allowed_extensions holds the add-on id instead of an origin) from its own key.
$firefoxManifestPath = Join-Path $dest "$hostName.firefox.json"
$firefoxManifest = [ordered]@{
  name = $hostName
  description = 'Claude Chat Plus local Java runner'
  path = $launcher
  type = 'stdio'
  allowed_extensions = @('claude-chat-plus@ankurdas')
} | ConvertTo-Json
[IO.File]::WriteAllText($firefoxManifestPath, $firefoxManifest)
$firefoxKey = "HKCU:\Software\Mozilla\NativeMessagingHosts\$hostName"
New-Item -Path $firefoxKey -Force | Out-Null
Set-Item -Path $firefoxKey -Value $firefoxManifestPath

Write-Host ''
Write-Host 'Done. Restart Chrome or Firefox, then click Compile in the workspace.' -ForegroundColor Green
Write-Host "Installed to: $dest"
