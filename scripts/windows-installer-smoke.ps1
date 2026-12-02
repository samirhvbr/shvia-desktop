#requires -Version 7
<#
  scripts/windows-installer-smoke.ps1 - what a Windows CI runner can measure of the installer (1.45.9).

  It runs after `build-local.ps1 -NoAnna -NoSign -SkipGitPull` in .github/workflows/windows-installer.yml,
  on a clean windows-latest runner, and does what a person does on a Windows machine before signing in:

    1. downloads the newest Windows installer published on a Release (1.44.1 when this was written),
       checks it against its .sha256, and installs it silently (NSIS `/S`);
    2. installs the installer this build made over it. That is the update a Windows person runs by hand:
       the app's updater would run the same NSIS installer, but production offers nothing to Windows;
    3. checks the installed version and that the two runner sources the "Instalar runner" button needs
       are inside the install;
    4. starts the installed app and waits for it to stay up, for WebView2 to create its profile, and for
       the first-start runner install (ADR-040) to leave both runners in %LOCALAPPDATA%;
    5. runs each bundled runner installer the way the app does: Windows PowerShell 5.1 with
       `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File` (motores.rs). CI's other Windows job
       runs the repository's codex-runner installer under pwsh, which is not what the button runs;
    6. asks each installed runner for --version.

  It never signs in, never authorizes a folder and never runs a Code task: those need the owner's
  account and a person at the window (docs/roteiro-validacao-windows.md, section W). The installers
  are unsigned test builds and are never published.

  Every check is written to <Out>\result.md and to the job summary. A failed check makes the script
  exit 1 after all the others ran, so one red line does not hide the rest.
#>
param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [Parameter(Mandatory = $true)][string]$Out,
  [int]$StartSeconds = 360
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$Version = (Get-Content -Raw -LiteralPath (Join-Path $Root 'version.md')).Trim()
$Results = [System.Collections.Generic.List[object]]::new()
$script:Failed = $false

function Add-Result([string]$Step, [string]$State, [string]$Detail) {
  # $State: ok | fail | info
  $Results.Add([pscustomobject]@{ Step = $Step; State = $State; Detail = $Detail })
  if ($State -eq 'fail') { $script:Failed = $true }
  $mark = @{ ok = 'OK  '; fail = 'FAIL'; info = 'INFO' }[$State]
  Write-Host "[$mark] $Step - $Detail"
}

function Get-InstalledShvia {
  $roots = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  )
  Get-ItemProperty -Path $roots -ErrorAction SilentlyContinue |
    Where-Object { $_.PSObject.Properties['DisplayName'] -and "$($_.DisplayName)" -like 'ShvIA*' } |
    Select-Object -First 1
}

function Get-InstallDir($Entry) {
  $dir = if ($Entry -and $Entry.PSObject.Properties['InstallLocation']) { "$($Entry.InstallLocation)".Trim('"', ' ') } else { '' }
  if (-not $dir) { $dir = Join-Path $env:LOCALAPPDATA 'ShvIA' }
  return $dir
}

function Invoke-Installer([string]$Setup) {
  $p = Start-Process -FilePath $Setup -ArgumentList '/S' -Wait -PassThru
  return $p.ExitCode
}

function Test-Sha256([string]$File) {
  $line = (Get-Content -Raw -LiteralPath "$File.sha256").Trim()
  $want = ($line -split '\s+')[0].ToLowerInvariant()
  $got = (Get-FileHash -Algorithm SHA256 -LiteralPath $File).Hash.ToLowerInvariant()
  return @{ Ok = ($want -eq $got); Want = $want; Got = $got }
}

function Stop-Tree([int]$ProcessId) {
  & taskkill.exe /PID $ProcessId /T /F *> $null
}

# ── The machine ──────────────────────────────────────────────────────────────────────────────────
$os = Get-CimInstance Win32_OperatingSystem
Add-Result 'machine' 'info' "$($os.Caption) build $($os.BuildNumber), $([System.Environment]::OSVersion.VersionString)"
$wv2 = Get-ItemProperty -ErrorAction SilentlyContinue -Path @(
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
) | Select-Object -First 1
Add-Result 'WebView2 runtime' 'info' $(if ($wv2) { "version $($wv2.pv)" } else { 'not found in the registry' })
Add-Result 'node' 'info' ((& node --version) -join ' ')

# ── 1. The last published Windows installer ─────────────────────────────────────────────────────
$prevSetup = $null
$releasesJson = (& gh api "repos/$Repo/releases?per_page=100") | Out-String
if ($LASTEXITCODE -ne 0) {
  Add-Result 'previous installer' 'fail' "could not list the Releases of $Repo (gh exit $LASTEXITCODE)"
} else {
  $prev = $releasesJson | ConvertFrom-Json | Where-Object { @($_.assets | Where-Object { $_.name -like '*_x64-setup.exe' }).Count -gt 0 } | Select-Object -First 1
  if (-not $prev) {
    Add-Result 'previous installer' 'info' 'no Release carries a Windows installer: the update case is skipped'
  } else {
    $prevDir = Join-Path $Out 'previous'
    New-Item -ItemType Directory -Force -Path $prevDir | Out-Null
    & gh release download $prev.tag_name -R $Repo -p '*_x64-setup.exe' -p '*_x64-setup.exe.sha256' -D $prevDir --clobber
    $prevSetup = Get-ChildItem -LiteralPath $prevDir -Filter '*_x64-setup.exe' | Select-Object -First 1
    if (-not $prevSetup) {
      Add-Result 'previous installer' 'fail' "Release $($prev.tag_name) lists a Windows installer, but it did not download"
    } elseif (-not (Test-Path -LiteralPath "$($prevSetup.FullName).sha256")) {
      Add-Result 'previous installer' 'fail' "$($prevSetup.Name) has no .sha256 beside it on Release $($prev.tag_name)"
      $prevSetup = $null
    } else {
      $h = Test-Sha256 $prevSetup.FullName
      if (-not $h.Ok) {
        Add-Result 'previous installer' 'fail' "$($prevSetup.Name): sha256 $($h.Got) is not the published $($h.Want)"
        $prevSetup = $null
      } else {
        Add-Result 'previous installer' 'ok' "$($prevSetup.Name) from Release $($prev.tag_name), sha256 matches"
      }
    }
  }
}

if ($prevSetup) {
  $code = Invoke-Installer $prevSetup.FullName
  $entry = Get-InstalledShvia
  if ($code -ne 0 -or -not $entry) {
    Add-Result "install $($prev.tag_name)" 'fail' "installer exit $code; installed entry: $(if ($entry) { $entry.DisplayVersion } else { 'none' })"
  } elseif ("$($entry.DisplayVersion)" -ne $prev.tag_name) {
    Add-Result "install $($prev.tag_name)" 'fail' "installed version reads $($entry.DisplayVersion)"
  } else {
    Add-Result "install $($prev.tag_name)" 'ok' "silent install, $($entry.DisplayName) $($entry.DisplayVersion) in $(Get-InstallDir $entry)"
  }
}

# ── 2. This build, over it ───────────────────────────────────────────────────────────────────────
$newSetup = Get-ChildItem -LiteralPath (Join-Path $Root 'src-tauri\target\release\bundle\nsis') -Filter "*_${Version}_x64-setup.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
$msi = Get-ChildItem -LiteralPath (Join-Path $Root 'src-tauri\target\release\bundle\msi') -Filter "*_${Version}_x64_*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $newSetup) {
  Add-Result "build $Version" 'fail' 'build-local.ps1 left no *_x64-setup.exe in src-tauri\target\release\bundle\nsis'
} else {
  $sizes = "$($newSetup.Name) $([math]::Round($newSetup.Length / 1MB, 1)) MB"
  if ($msi) { $sizes += ", $($msi.Name) $([math]::Round($msi.Length / 1MB, 1)) MB" } else { $sizes += ', no .msi' }
  Add-Result "build $Version" $(if ($msi) { 'ok' } else { 'fail' }) $sizes
}

$installDir = $null
if ($newSetup) {
  $label = if ($prevSetup) { "update $($prev.tag_name) -> $Version" } else { "install $Version" }
  $code = Invoke-Installer $newSetup.FullName
  $entry = Get-InstalledShvia
  $installDir = Get-InstallDir $entry
  if ($code -ne 0 -or -not $entry) {
    Add-Result $label 'fail' "installer exit $code; installed entry: $(if ($entry) { $entry.DisplayVersion } else { 'none' })"
  } elseif ("$($entry.DisplayVersion)" -ne $Version) {
    Add-Result $label 'fail' "installed version still reads $($entry.DisplayVersion)"
  } else {
    Add-Result $label 'ok' "silent install, $($entry.DisplayName) $($entry.DisplayVersion) in $installDir"
  }
}

# ── 3. What the install carries ──────────────────────────────────────────────────────────────────
$exe = $null
if ($installDir -and (Test-Path -LiteralPath $installDir)) {
  $exes = @(Get-ChildItem -LiteralPath $installDir -Filter '*.exe')
  Add-Result 'executables in the install' 'info' (($exes | ForEach-Object { "$($_.Name) ($([math]::Round($_.Length / 1MB, 1)) MB, $($_.LastWriteTime.ToString('yyyy-MM-dd')))" }) -join ', ')
  # The app's own executable is the one the uninstall entry shows as its icon. Not "the first .exe": the
  # first run of this smoke (1.45.9) picked anna.exe, which a 1.44.1 install had left in the folder.
  $icon = if ($entry -and $entry.PSObject.Properties['DisplayIcon']) { ("$($entry.DisplayIcon)" -replace ',\d+$', '').Trim('"', ' ') } else { '' }
  $exe = if ($icon -and (Test-Path -LiteralPath $icon)) { Get-Item -LiteralPath $icon } else {
    $exes | Where-Object { $_.Name -notlike 'uninstall*' -and $_.Name -notlike 'anna*' } | Select-Object -First 1
  }
  Add-Result 'app executable' $(if ($exe) { 'ok' } else { 'fail' }) $(if ($exe) { "$($exe.FullName) (uninstall entry icon: $(if ($icon) { $icon } else { 'none' }))" } else { "no app .exe in $installDir" })
  # This build carries no engine (-NoAnna). An anna.exe here was left by the previous install, and the app
  # finds an engine beside its executable first, so the gateway engine would run that one.
  $staleAnna = Join-Path $installDir 'anna.exe'
  if (Test-Path -LiteralPath $staleAnna) {
    $annaVersion = (& $staleAnna --version 2>&1 | Out-String).Trim()
    Add-Result 'anna.exe left by the previous install' 'info' "$annaVersion, written $((Get-Item -LiteralPath $staleAnna).LastWriteTime.ToString('yyyy-MM-dd')): the update did not remove a file the new build does not carry"
  }
  foreach ($r in 'claude-runner', 'codex-runner') {
    $found = @((Join-Path $installDir "_up_\$r\install.ps1"), (Join-Path $installDir "$r\install.ps1")) |
      Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    Add-Result "$r source in the install" $(if ($found) { 'ok' } else { 'fail' }) $(if ($found) { $found } else { "no $r\install.ps1 under $installDir" })
  }
}

# ── 4. The first start ───────────────────────────────────────────────────────────────────────────
$claudeMjs = Join-Path $env:LOCALAPPDATA 'shvia-claude-runner\claude-runner.mjs'
$codexMjs = Join-Path $env:LOCALAPPDATA 'shvia-codex-runner\codex-runner.mjs'
$webviewDir = Join-Path $env:LOCALAPPDATA 'cloud.blue3.shvia\EBWebView'
if ($exe) {
  Remove-Item Env:\SHVIA_RUNNERS_AUTO -ErrorAction SilentlyContinue   # the default: install a missing runner
  $appOut = Join-Path $Out 'app-stdout.txt'
  $appErr = Join-Path $Out 'app-stderr.txt'
  $app = Start-Process -FilePath $exe.FullName -PassThru -RedirectStandardOutput $appOut -RedirectStandardError $appErr
  $started = Get-Date
  $deadline = $started.AddSeconds($StartSeconds)
  while ((Get-Date) -lt $deadline) {
    if ($app.HasExited) { break }
    if ((Test-Path -LiteralPath $claudeMjs) -and (Test-Path -LiteralPath $codexMjs)) { break }
    Start-Sleep -Seconds 5
  }
  $waited = [int]((Get-Date) - $started).TotalSeconds
  if ($app.HasExited) {
    $tail = if (Test-Path -LiteralPath $appErr) { (Get-Content -LiteralPath $appErr -Tail 5) -join ' | ' } else { '' }
    Add-Result 'first start' 'fail' "the app exited after ${waited} s with code $($app.ExitCode). stderr: $tail"
  } else {
    Add-Result 'first start' 'ok' "the app was still running after ${waited} s"
  }
  Add-Result 'WebView2 profile' $(if (Test-Path -LiteralPath $webviewDir) { 'ok' } else { 'fail' }) $webviewDir
  foreach ($pair in @(@('claude-runner', $claudeMjs), @('codex-runner', $codexMjs))) {
    Add-Result "$($pair[0]) installed by the first start" $(if (Test-Path -LiteralPath $pair[1]) { 'ok' } else { 'fail' }) $pair[1]
  }
  if (-not $app.HasExited) { Stop-Tree $app.Id }
  Start-Sleep -Seconds 3
  if (Test-Path -LiteralPath $appErr) {
    foreach ($l in (Get-Content -LiteralPath $appErr | Where-Object { $_ -like 'ShvIA:*' })) { Add-Result 'app said' 'info' $l }
  }
}

# ── 5. The button's installers, the way the app runs them ────────────────────────────────────────
if ($installDir) {
  foreach ($r in 'claude-runner', 'codex-runner') {
    $script = @((Join-Path $installDir "_up_\$r\install.ps1"), (Join-Path $installDir "$r\install.ps1")) |
      Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $script) { continue }
    $log = Join-Path $Out "install-$r.txt"
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $script *> $log
    $code = $LASTEXITCODE
    $last = (Get-Content -LiteralPath $log | Where-Object { $_.Trim() } | Select-Object -Last 1)
    $ok = ($code -eq 0) -and ((Get-Content -Raw -LiteralPath $log) -match 'instalado em')
    Add-Result "$r installer under Windows PowerShell 5.1" $(if ($ok) { 'ok' } else { 'fail' }) "exit $code; last line: $last"
  }
}

# ── 6. Each installed runner answers ─────────────────────────────────────────────────────────────
foreach ($pair in @(@('claude-runner', $claudeMjs), @('codex-runner', $codexMjs))) {
  if (-not (Test-Path -LiteralPath $pair[1])) { continue }
  $text = (& node $pair[1] --version 2>&1 | Out-String).Trim()
  Add-Result "$($pair[0]) --version" $(if ($LASTEXITCODE -eq 0) { 'ok' } else { 'fail' }) "exit $LASTEXITCODE; $text"
}

# ── Report ───────────────────────────────────────────────────────────────────────────────────────
$md = [System.Collections.Generic.List[string]]::new()
$md.Add("## Windows installer smoke, ShvIA $Version")
$md.Add('')
$md.Add('Unsigned test build: never attach it to a Release. Signing in, the folder and the first Code task are the owner''s run (docs/roteiro-validacao-windows.md, section W).')
$md.Add('')
$md.Add('| step | result | detail |')
$md.Add('|---|---|---|')
foreach ($r in $Results) {
  $mark = @{ ok = 'ok'; fail = '**FAIL**'; info = 'info' }[$r.State]
  $md.Add("| $($r.Step) | $mark | $(($r.Detail -replace '\|', '/') -replace '\r?\n', ' ') |")
}
$md | Set-Content -LiteralPath (Join-Path $Out 'result.md') -Encoding utf8
if ($env:GITHUB_STEP_SUMMARY) { $md | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Encoding utf8 }

if ($script:Failed) { exit 1 }
exit 0
