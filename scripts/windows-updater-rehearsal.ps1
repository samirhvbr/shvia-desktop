#requires -Version 5.1
<#
  scripts/windows-updater-rehearsal.ps1 - the Windows updater, rehearsed through the app (1.46.3).

  The question it answers: does an installed ShvIA A, asked from its own menu "Ajuda > Verificar
  atualizacoes...", find version B on the server it is configured for, ask the question the product
  asks, check B's signature and come back up as B? scripts/windows-installer-smoke.ps1 already runs
  the installer by hand; this script never does that for B. Only the app's updater does.

  It runs in .github/workflows/windows-updater-rehearsal.yml on a disposable windows-latest runner,
  in two phases, and it can be run the same way on a disposable Windows VM:

  -Phase Build (Windows PowerShell 5.1, after `npm ci`)
    1. generates two minisign key pairs for this run only (`tauri signer generate`): the rehearsal key
       and a second key. They live in <Work>\keys and are deleted at the end of the phase;
    2. builds A and B with the owner's build-local.ps1 (-NoAnna -NoSign -SkipGitPull -SkipNpmCi). The
       only differences from a normal build are in the runner's checkout, never committed: version.md
       says A or B, TAURI_SIGNING_PRIVATE_KEY is the rehearsal key, and TAURI_CONFIG replaces
       plugins.updater.pubkey with the rehearsal public key (plus externalBin [] for -NoAnna, which
       build-local.ps1 adds itself when TAURI_CONFIG is unset). The bundler signs the installers and
       scripts/release-manifest.mjs writes release.json, as for a release;
    3. signs B's installers again with the second key, for the invalid-signature case;
    4. writes the three manifests the server will serve and <Work>\builds\build.json. <Work>\builds is
       what the workflow uploads for the Run phase: installers, .sig files, manifests, public keys.

  -Phase Run (Windows PowerShell 5.1)
    1. makes a throwaway CA and a localhost certificate, and trusts the CA in LocalMachine\Root, so the
       updater's TLS check (rustls with the Windows verifier) passes the way it does for ai.shvia.org;
    2. installs A silently and points it at https://localhost:<Port> through its server.json;
    3. runs three scenarios, each from A, each with the server started on its own manifest:
         3. no Windows package  -> 204, the manual check says there is no update, nothing downloads;
         2. invalid signature   -> B with a second-key signature, the app reports the failure, A stays
                                   installed and opens again;
         1. update available    -> B, offered with A still installed, accepted in the native dialog,
                                   installed by the app's own updater, and running as B.
       They run in that order so that each one starts from the A the previous one proved untouched,
       without reinstalling; scenario 1 runs last because it is the one that leaves B installed;
    4. writes <Out>\result.md, the job summary, the server's request logs, screenshots and the UI
       Automation dumps of every dialog.

  How it drives the app: the menu item through UI Automation (expand "Ajuda", invoke the item), or,
  if UI Automation cannot reach a Win32 menu, the same WM_COMMAND a click sends. The task dialog's
  buttons through UI Automation's Invoke, or TDM_CLICK_BUTTON, the task dialog's own "click this
  button" message (rfd 0.17.2 gives "Instalar e reiniciar" the id 1000). Each step records which one
  was used.

  Nothing here is published. The installers carry a public key whose private half is deleted with the
  runner; they can never install an update from ai.shvia.org. No production key, tag or Release.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidateSet('Build', 'Run')][string]$Phase,
  [Parameter(Mandatory = $true)][string]$Work,
  [string]$Out,
  [string]$VersionA,
  [string]$VersionB,
  [int]$Port = 8443
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$Root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $Root
$Utf8 = New-Object System.Text.UTF8Encoding $false
New-Item -ItemType Directory -Force -Path $Work | Out-Null
$Work = (Resolve-Path -LiteralPath $Work).Path
$Builds = Join-Path $Work 'builds'
$Results = New-Object System.Collections.Generic.List[object]
$script:Failed = $false

function Write-Text([string]$Path, [string]$Text) {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null
  [System.IO.File]::WriteAllText($Path, $Text, $Utf8)
}

function Add-Result([string]$Step, [string]$State, [string]$Detail) {
  # $State: ok | fail | info
  $Results.Add([pscustomobject]@{ Step = $Step; State = $State; Detail = $Detail })
  if ($State -eq 'fail') { $script:Failed = $true }
  $mark = @{ ok = 'OK  '; fail = 'FAIL'; info = 'INFO' }[$State]
  Write-Host "[$mark] $Step - $Detail"
}

# Native tools write progress to stderr; under CI, Windows PowerShell 5.1 turns captured stderr into a
# terminating error when $ErrorActionPreference is Stop (build-local.ps1's Invoke-Native, same reason).
function Invoke-Native([scriptblock]$Cmd) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  # Out-Host: the tool's output goes to the log as it comes, never into this function's return value.
  try { & $Cmd | Out-Host } finally { $ErrorActionPreference = $prev }
  return $LASTEXITCODE
}

function Get-Sha256([string]$File) { (Get-FileHash -Algorithm SHA256 -LiteralPath $File).Hash.ToLowerInvariant() }

# The minisign key id a Tauri public key (base64 of the .pub text) names.
function Get-KeyId([string]$PubKeyBase64) {
  $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($PubKeyBase64.Trim()))
  $m = [regex]::Match($text, 'public key: ([0-9A-Fa-f]+)')
  if ($m.Success) { return $m.Groups[1].Value }
  return '?'
}

# ================================================================================================
#  Build
# ================================================================================================

function Invoke-BuildPhase {
  $repoVersion = (Get-Content -Raw -LiteralPath (Join-Path $Root 'version.md')).Trim()
  $xy = (($repoVersion -split '\.')[0..1]) -join '.'
  # Two versions no real build will ever have: the patch number of a real release is far below 9000,
  # and both stay under the MSI limit of 65535.
  $a = if ($VersionA) { $VersionA } else { "$xy.9001" }
  $b = if ($VersionB) { $VersionB } else { "$xy.9002" }
  Add-Result 'versions' 'info' "repository $repoVersion; A = $a, B = $b"

  $cli = Join-Path $Root 'node_modules\@tauri-apps\cli\tauri.js'
  if (-not (Test-Path -LiteralPath $cli)) { throw "no ${cli}: run npm ci first" }

  # The production updater settings, read before anything touches the checkout.
  $confPath = Join-Path $Root 'src-tauri\tauri.conf.json'
  $updaterBefore = ((Get-Content -Raw -LiteralPath $confPath | ConvertFrom-Json).plugins.updater | ConvertTo-Json -Depth 10 -Compress)

  $keys = Join-Path $Work 'keys'
  New-Item -ItemType Directory -Force -Path $keys | Out-Null
  New-Item -ItemType Directory -Force -Path $Builds | Out-Null
  $password = [guid]::NewGuid().ToString('N')
  if ($env:GITHUB_ACTIONS) { Write-Host "::add-mask::$password" }
  foreach ($k in 'rehearsal', 'second') {
    $file = Join-Path $keys "$k.key"
    $code = Invoke-Native { & node $cli signer generate --ci -p $password -w $file | Out-Null }
    if ($code -ne 0 -or -not (Test-Path -LiteralPath "$file.pub")) { throw "tauri signer generate ($k) failed with exit $code" }
  }
  $pub1 = (Get-Content -Raw -LiteralPath (Join-Path $keys 'rehearsal.key.pub')).Trim()
  $pub2 = (Get-Content -Raw -LiteralPath (Join-Path $keys 'second.key.pub')).Trim()
  $prodPub = ((Get-Content -Raw -LiteralPath $confPath | ConvertFrom-Json).plugins.updater.pubkey)
  Add-Result 'ephemeral keys' 'ok' "rehearsal key $(Get-KeyId $pub1), second key $(Get-KeyId $pub2); production key in tauri.conf.json: $(Get-KeyId $prodPub)"

  $built = @{}
  foreach ($pair in @(@('A', $a), @('B', $b))) {
    $label = $pair[0]; $version = $pair[1]
    Write-Text (Join-Path $Root 'version.md') "$version`n"
    $manifestFile = Join-Path $Root 'release.json'
    if (Test-Path -LiteralPath $manifestFile) { Remove-Item -LiteralPath $manifestFile -Force }

    $env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw -LiteralPath (Join-Path $keys 'rehearsal.key')).Trim()
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $password
    $env:TAURI_CONFIG = '{"bundle":{"externalBin":[]},"plugins":{"updater":{"pubkey":"' + $pub1 + '"}}}'
    $started = Get-Date
    $code = Invoke-Native { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'build-local.ps1') -NoAnna -NoSign -SkipGitPull -SkipNpmCi }
    Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY, Env:\TAURI_SIGNING_PRIVATE_KEY_PASSWORD, Env:\TAURI_CONFIG -ErrorAction SilentlyContinue
    $minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
    if ($code -ne 0) { Add-Result "build $label $version" 'fail' "build-local.ps1 exit $code after $minutes min"; continue }

    $bundle = Join-Path $Root 'src-tauri\target\release\bundle'
    $setup = Join-Path $bundle "nsis\ShvIA_${version}_x64-setup.exe"
    $msi = Get-ChildItem -LiteralPath (Join-Path $bundle 'msi') -Filter "ShvIA_${version}_x64_*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
    $missing = @($setup, "$setup.sig", $manifestFile) | Where-Object { -not (Test-Path -LiteralPath $_) }
    if ($missing) { Add-Result "build $label $version" 'fail' "missing after the build: $($missing -join ', ')"; continue }
    $release = Get-Content -Raw -LiteralPath $manifestFile | ConvertFrom-Json
    $winArtifacts = @($release.platforms.windows.artifacts)
    $signed = @($winArtifacts | Where-Object { $_.signature })
    if ($release.version -ne $version -or $signed.Count -lt 1) {
      Add-Result "build $label $version" 'fail' "release.json says version $($release.version) with $($signed.Count) signed Windows artifact(s)"
      continue
    }
    $dest = Join-Path $Builds $label
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Copy-Item -LiteralPath $setup, "$setup.sig" -Destination $dest
    if (Test-Path -LiteralPath "$setup.sha256") { Copy-Item -LiteralPath "$setup.sha256" -Destination $dest }
    Copy-Item -LiteralPath $manifestFile -Destination (Join-Path $dest 'release.json')
    Add-Result "build $label $version" 'ok' ("build-local.ps1 in $minutes min: $(Split-Path -Leaf $setup) $([math]::Round((Get-Item -LiteralPath $setup).Length / 1MB, 1)) MB, " +
      ".sig written by the bundler, release.json with $($signed.Count) signed Windows artifact(s): $(($signed | ForEach-Object { $_.file }) -join ', ')")

    # Which public key the built app carries: Tauri embeds the plugin config as text in the binary.
    $exe = Join-Path $Root 'src-tauri\target\release\shvia-desktop.exe'
    if (Test-Path -LiteralPath $exe) {
      $bytes = [System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($exe))
      $hasEphemeral = $bytes.Contains($pub1); $hasProd = $bytes.Contains($prodPub)
      Add-Result "public key inside $label's executable" $(if ($hasEphemeral -and -not $hasProd) { 'ok' } else { 'info' }) "rehearsal key text present: $hasEphemeral; production key text present: $hasProd"
    }
    $built[$label] = @{ Version = $version; Setup = $setup; Msi = $(if ($msi) { $msi.FullName } else { $null }); Release = $release }

    if ($label -eq 'B') {
      # The same package, signed by the second key: a copy with the same file name (the name is part of
      # the signed trusted comment), so only the key differs.
      $second = Join-Path $Work 'second-key'
      New-Item -ItemType Directory -Force -Path $second | Out-Null
      $sigs = @{}
      foreach ($f in @($setup, $(if ($msi) { $msi.FullName }))) {
        if (-not $f) { continue }
        $copy = Join-Path $second (Split-Path -Leaf $f)
        Copy-Item -LiteralPath $f -Destination $copy -Force
        $keyFile = Join-Path $keys 'second.key'
        $code = Invoke-Native { & node $cli signer sign -f $keyFile -p $password --app-version $version $copy | Out-Null }
        if ($code -ne 0 -or -not (Test-Path -LiteralPath "$copy.sig")) { throw "tauri signer sign with the second key failed on $(Split-Path -Leaf $f)" }
        if ((Get-Sha256 $copy) -ne (Get-Sha256 $f)) { throw 'the copy signed with the second key is not the same bytes' }
        $sigs[(Split-Path -Leaf $f)] = (Get-Content -Raw -LiteralPath "$copy.sig").Trim()
        New-Item -ItemType Directory -Force -Path (Join-Path $Builds 'second-key') | Out-Null
        Copy-Item -LiteralPath "$copy.sig" -Destination (Join-Path $Builds 'second-key')
      }
      $built['SecondKeySigs'] = $sigs
    }
  }

  # The production updater settings are the same after both builds (only the version moved).
  $updaterAfter = ((Get-Content -Raw -LiteralPath $confPath | ConvertFrom-Json).plugins.updater | ConvertTo-Json -Depth 10 -Compress)
  Add-Result 'tauri.conf.json plugins.updater' $(if ($updaterAfter -eq $updaterBefore) { 'ok' } else { 'fail' }) $(if ($updaterAfter -eq $updaterBefore) { "unchanged: production key $(Get-KeyId $prodPub) and the ai.shvia.org endpoint; the rehearsal key reached the build only through TAURI_CONFIG" } else { 'changed by the build' })

  if ($built.ContainsKey('A') -and $built.ContainsKey('B') -and $built.ContainsKey('SecondKeySigs')) {
    $manifests = Join-Path $Builds 'manifests'
    New-Item -ItemType Directory -Force -Path $manifests | Out-Null
    $releaseB = Get-Content -Raw -LiteralPath (Join-Path $Builds 'B\release.json')
    Write-Text (Join-Path $manifests 'offer.json') $releaseB
    $bad = $releaseB | ConvertFrom-Json
    foreach ($art in @($bad.platforms.windows.artifacts)) {
      if ($built['SecondKeySigs'].ContainsKey($art.file)) { $art.signature = $built['SecondKeySigs'][$art.file] }
    }
    Write-Text (Join-Path $manifests 'second-key.json') ($bad | ConvertTo-Json -Depth 10)
    $none = $releaseB | ConvertFrom-Json
    $none.platforms.PSObject.Properties.Remove('windows')
    Write-Text (Join-Path $manifests 'no-windows.json') ($none | ConvertTo-Json -Depth 10)
    Add-Result 'manifests' 'ok' 'offer.json (B as built), second-key.json (the same files, second-key signatures), no-windows.json (B without platforms.windows)'
  }

  # A pscustomobject and a plain array: Windows PowerShell 5.1's ConvertTo-Json throws "Argument types do
  # not match" on an [ordered] dictionary holding a List's contents (run 47395648408).
  $meta = [pscustomobject]@{
    versionA = $a; versionB = $b; repositoryVersion = $repoVersion
    rehearsalPublicKey = $pub1; rehearsalKeyId = (Get-KeyId $pub1)
    secondPublicKey = $pub2; secondKeyId = (Get-KeyId $pub2)
    productionKeyId = (Get-KeyId $prodPub)
    results = $Results.ToArray()
  }
  Write-Text (Join-Path $Builds 'build.json') ($meta | ConvertTo-Json -Depth 6)

  # The private keys never leave this phase.
  Remove-Item -LiteralPath $keys -Recurse -Force
  Remove-Item -LiteralPath (Join-Path $Work 'second-key') -Recurse -Force -ErrorAction SilentlyContinue
  Add-Result 'private keys' 'ok' 'deleted from the runner before the upload; only public keys and signatures go on'
  if ($script:Failed) { exit 1 }
  exit 0
}

# ================================================================================================
#  Run
# ================================================================================================

function Initialize-Ui {
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing, System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class RehearsalWin {
    private delegate bool EnumProc(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc cb, IntPtr data);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] private static extern bool GetMenuItemRect(IntPtr hwnd, IntPtr menu, uint item, out Rect r);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder s, int n);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] private static extern IntPtr GetMenu(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll")] private static extern IntPtr GetSubMenu(IntPtr menu, int pos);
    [DllImport("user32.dll")] private static extern uint GetMenuItemID(IntPtr menu, int pos);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetMenuString(IntPtr menu, uint item, StringBuilder s, int n, uint flags);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect r);

    public static string Title(IntPtr hwnd) { var s = new StringBuilder(512); GetWindowText(hwnd, s, s.Capacity); return s.ToString(); }
    public static string ClassOf(IntPtr hwnd) { var s = new StringBuilder(256); GetClassName(hwnd, s, s.Capacity); return s.ToString(); }

    // A left click where a person would click: the cursor moves there, the button goes down and up.
    public static void Click(int x, int y) {
        SetCursorPos(x, y);
        Thread.Sleep(120);
        mouse_event(0x0002 /* LEFTDOWN */, 0, 0, 0, UIntPtr.Zero);
        Thread.Sleep(80);
        mouse_event(0x0004 /* LEFTUP */, 0, 0, 0, UIntPtr.Zero);
    }

    // The top-level window under a screen point: what a click there reaches.
    public static IntPtr RootAt(int x, int y) {
        var p = new Point(); p.X = x; p.Y = y;
        IntPtr h = WindowFromPoint(p);
        return h == IntPtr.Zero ? h : GetAncestor(h, 2 /* GA_ROOT */);
    }

    // Where the item whose text starts with prefix sits: its menu-bar entry and its place in that submenu.
    public static bool FindMenuItem(IntPtr hwnd, string prefix, out int barIndex, out IntPtr sub, out int itemIndex) {
        barIndex = -1; sub = IntPtr.Zero; itemIndex = -1;
        IntPtr bar = GetMenu(hwnd);
        if (bar == IntPtr.Zero) return false;
        int n = GetMenuItemCount(bar);
        for (int i = 0; i < n; i++) {
            IntPtr s = GetSubMenu(bar, i);
            if (s == IntPtr.Zero) continue;
            int m = GetMenuItemCount(s);
            for (int j = 0; j < m; j++) {
                var t = new StringBuilder(512);
                GetMenuString(s, (uint)j, t, t.Capacity, 0x400 /* MF_BYPOSITION */);
                if (t.ToString().Replace("&", "").StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) {
                    barIndex = i; sub = s; itemIndex = j; return true;
                }
            }
        }
        return false;
    }
    public static bool BarItemRect(IntPtr hwnd, int barIndex, out Rect r) { return GetMenuItemRect(hwnd, GetMenu(hwnd), (uint)barIndex, out r); }
    // hwnd NULL: for an open popup menu the system finds the menu window itself.
    public static bool PopupItemRect(IntPtr sub, int itemIndex, out Rect r) { return GetMenuItemRect(IntPtr.Zero, sub, (uint)itemIndex, out r); }

    // Visible top-level windows of a process.
    public static IntPtr[] Windows(uint processId) {
        var found = new List<IntPtr>();
        EnumWindows((hwnd, data) => {
            uint owner;
            GetWindowThreadProcessId(hwnd, out owner);
            if (owner == processId && IsWindowVisible(hwnd)) found.Add(hwnd);
            return true;
        }, IntPtr.Zero);
        return found.ToArray();
    }

    // The command id of the first menu item (menu bar and its submenus) whose text starts with prefix.
    public static uint FindMenuCommand(IntPtr hwnd, string prefix) {
        IntPtr bar = GetMenu(hwnd);
        return bar == IntPtr.Zero ? 0u : Search(bar, prefix, 0);
    }
    private static uint Search(IntPtr menu, string prefix, int depth) {
        int n = GetMenuItemCount(menu);
        for (int i = 0; i < n; i++) {
            IntPtr sub = GetSubMenu(menu, i);
            if (sub != IntPtr.Zero) {
                if (depth < 3) { uint r = Search(sub, prefix, depth + 1); if (r != 0) return r; }
                continue;
            }
            var s = new StringBuilder(512);
            GetMenuString(menu, (uint)i, s, s.Capacity, 0x400 /* MF_BYPOSITION */);
            if (s.ToString().Replace("&", "").StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) {
                uint id = GetMenuItemID(menu, i);
                if (id != 0xFFFFFFFF) return id;
            }
        }
        return 0;
    }
}
'@
$script:AE = [System.Windows.Automation.AutomationElement]
$script:TS = [System.Windows.Automation.TreeScope]
$script:CT = [System.Windows.Automation.ControlType]
}

$WM_COMMAND = 0x0111
$WM_CANCELMODE = 0x001F
$TDM_CLICK_BUTTON = 0x0466
$ID_INSTALL = 1000   # rfd 0.17.2, MessageButtons::OkCancelCustom: the first custom button
$ID_OK = 1           # IDOK, the only button of the app's Info/Warning/Error dialogs
# The updater writes the downloaded installer to %TEMP% as "<app>-<version>-installer.exe"
# (tauri-plugin-updater 2.14.1, write_to_temp) and starts it from there; *setup.exe covers a manual run.
$InstallerFilter = "Name LIKE '%-installer.exe' OR Name LIKE '%setup.exe'"


function New-Cond($Property, $Value) { New-Object System.Windows.Automation.PropertyCondition($Property, $Value) }

$script:Timeline = New-Object System.Collections.Generic.List[string]
function Add-Event([string]$Text) {
  $line = "$((Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff'))Z $Text"
  $script:Timeline.Add($line)
  Write-Host "    $line"
}

function Wait-Until([scriptblock]$Condition, [int]$Seconds, [int]$StepMs = 500) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  do {
    $r = & $Condition
    if ($r) { return $r }
    Start-Sleep -Milliseconds $StepMs
  } while ((Get-Date) -lt $deadline)
  return $null
}

# A visible window of the process whose title matches the regex.
function Find-Window([int]$ProcessId, [string]$TitleRegex) {
  foreach ($h in [RehearsalWin]::Windows([uint32]$ProcessId)) {
    if ([RehearsalWin]::Title($h) -match $TitleRegex) { return $h }
  }
  return $null
}

function Save-Shot([string]$Name, $Handle) {
  try {
    if ($Handle) {
      $r = New-Object RehearsalWin+Rect
      [void][RehearsalWin]::GetWindowRect([IntPtr]$Handle, [ref]$r)
      $x = $r.Left; $y = $r.Top; $w = $r.Right - $r.Left; $h = $r.Bottom - $r.Top
    } else {
      $v = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $x = $v.Left; $y = $v.Top; $w = $v.Width; $h = $v.Height
    }
    if ($w -le 0 -or $h -le 0) { return }
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size)
      $dir = Join-Path $Out 'screenshots'
      New-Item -ItemType Directory -Force -Path $dir | Out-Null
      $bmp.Save((Join-Path $dir "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $g.Dispose(); $bmp.Dispose() }
  } catch { Write-Host "    (screenshot $Name failed: $($_.Exception.Message))" }
}

# Every UI Automation element of a window: kept as evidence, and the dialog's text is read from it.
function Get-UiaDump($Handle, [string]$Name) {
  $rows = @()
  try {
    $el = $AE::FromHandle([IntPtr]$Handle)
    foreach ($e in $el.FindAll($TS::Subtree, [System.Windows.Automation.Condition]::TrueCondition)) {
      $c = $e.Current
      $rows += [pscustomobject]@{ type = $c.ControlType.ProgrammaticName; name = $c.Name; automationId = $c.AutomationId; className = $c.ClassName }
    }
  } catch { $rows += [pscustomobject]@{ type = 'error'; name = $_.Exception.Message; automationId = ''; className = '' } }
  Write-Text (Join-Path $Out "uia\$Name.json") ($rows | ConvertTo-Json -Depth 3)
  return $rows
}

# The dialog's text: its Text elements (the title is the window's, the buttons are Panes), on one line.
function Get-DialogText($Rows) { ((@($Rows | Where-Object { $_.name -and $_.type -eq 'ControlType.Text' } | ForEach-Object { $_.name })) -join ' / ') -replace '\s*\r?\n\s*', ' ' }

# Press a task dialog button the way a person does: a mouse click on it. The button is found through UI
# Automation by its id (comctl32 exposes task dialog buttons as Pane elements named "CommandButton_<id>",
# not as Buttons, which is why a search by control type finds none). The click is checked to land on
# the dialog, and to close it; only if it does not is the dialog's own TDM_CLICK_BUTTON sent, and the
# step says so.
function Invoke-DialogButton($Handle, [string]$Label, [int]$ButtonId) {
  $notes = @()
  $btn = Wait-Until {
    try { $AE::FromHandle([IntPtr]$Handle).FindFirst($TS::Descendants, (New-Cond $AE::AutomationIdProperty "CommandButton_$ButtonId")) } catch { $null }
  } 5 250
  if (-not $btn) { $notes += "no CommandButton_$ButtonId in UI Automation" } else {
    $name = $btn.Current.Name
    $b = $btn.Current.BoundingRectangle
    $x = [int]($b.Left + $b.Width / 2); $y = [int]($b.Top + $b.Height / 2)
    [void][RehearsalWin]::SetForegroundWindow([IntPtr]$Handle)
    Start-Sleep -Milliseconds 300
    $root = [RehearsalWin]::RootAt($x, $y)
    if ($name -notlike $Label) { $notes += "CommandButton_$ButtonId is named '$name', not '$Label'" }
    elseif ($root -ne [IntPtr]$Handle) { $notes += "the point ($x,$y) of '$name' belongs to '$([RehearsalWin]::Title($root))'" }
    else {
      [RehearsalWin]::Click($x, $y)
      $gone = Wait-Until { (-not [RehearsalWin]::IsWindow([IntPtr]$Handle)) -or (-not [RehearsalWin]::IsWindowVisible([IntPtr]$Handle)) } 5 100
      if ($gone) { return "mouse click on the button '$name' at ($x,$y)" }
      $notes += "a click at ($x,$y) on '$name' left the dialog open"
    }
  }
  [void][RehearsalWin]::PostMessage([IntPtr]$Handle, $TDM_CLICK_BUTTON, [IntPtr]$ButtonId, [IntPtr]::Zero)
  return "TDM_CLICK_BUTTON($ButtonId) to the task dialog ($($notes -join '; '))"
}
function Get-ShortClick([string]$How) { if ($How -like 'mouse click*') { 'mouse click' } else { 'TDM_CLICK_BUTTON' } }

# "Ajuda > Verificar atualizacoes..." of the app's window, clicked with the mouse: on "Ajuda" in the menu
# bar, then on the item in the menu that opens. The positions come from the window's own menu
# (GetMenuItemRect); UI Automation does not show this window's menu bar. Each click is checked to land on
# the right window. Only if the clicks cannot be made is the item's WM_COMMAND sent, and the step says so.
function Invoke-CheckFromMenu([int]$ProcessId, $Handle) {
  $notes = @()
  $bar = 0; $sub = [IntPtr]::Zero; $item = 0
  if (-not [RehearsalWin]::FindMenuItem([IntPtr]$Handle, 'Verificar atualiza', [ref]$bar, [ref]$sub, [ref]$item)) {
    throw "the window's menu has no 'Verificar atualizacoes' item"
  }
  [void][RehearsalWin]::SetForegroundWindow([IntPtr]$Handle)
  Start-Sleep -Milliseconds 300
  $r = New-Object RehearsalWin+Rect
  if (-not [RehearsalWin]::BarItemRect([IntPtr]$Handle, $bar, [ref]$r)) { $notes += 'no rectangle for the Ajuda entry' } else {
    $x = [int](($r.Left + $r.Right) / 2); $y = [int](($r.Top + $r.Bottom) / 2)
    $root = [RehearsalWin]::RootAt($x, $y)
    if ($root -ne [IntPtr]$Handle) { $notes += "the point ($x,$y) of 'Ajuda' belongs to '$([RehearsalWin]::Title($root))'" } else {
      [RehearsalWin]::Click($x, $y)
      $popup = Wait-Until {
        foreach ($h in [RehearsalWin]::Windows([uint32]$ProcessId)) { if ([RehearsalWin]::ClassOf($h) -eq '#32768') { return $h } }
        return $null
      } 3 150
      if (-not $popup) { $notes += "a click at ($x,$y) on 'Ajuda' opened no menu" } else {
        Save-Shot 'menu-ajuda-open' $null
        $r2 = New-Object RehearsalWin+Rect
        if (-not [RehearsalWin]::PopupItemRect($sub, $item, [ref]$r2)) { $notes += 'no rectangle for the item in the open menu' } else {
          $x2 = [int](($r2.Left + $r2.Right) / 2); $y2 = [int](($r2.Top + $r2.Bottom) / 2)
          $root2 = [RehearsalWin]::RootAt($x2, $y2)
          if ($root2 -ne $popup) { $notes += "the point ($x2,$y2) of the item belongs to '$([RehearsalWin]::Title($root2))'" } else {
            [RehearsalWin]::Click($x2, $y2)
            return "mouse clicks on 'Ajuda' ($x,$y) and on 'Verificar atualizacoes...' ($x2,$y2)"
          }
        }
      }
    }
  }
  [void][RehearsalWin]::PostMessage([IntPtr]$Handle, $WM_CANCELMODE, [IntPtr]::Zero, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 300
  $id = [RehearsalWin]::FindMenuCommand([IntPtr]$Handle, 'Verificar atualiza')
  [void][RehearsalWin]::PostMessage([IntPtr]$Handle, $WM_COMMAND, [IntPtr][int]$id, [IntPtr]::Zero)
  return "WM_COMMAND $id, the menu item's own command ($($notes -join '; '))"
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

# What is installed right now: the uninstall entry's version, and the executable's version and hash.
function Get-InstallState {
  $entry = Get-InstalledShvia
  if (-not $entry) { return [pscustomobject]@{ Entry = $null; Exe = $null; ExeVersion = $null; Sha256 = $null } }
  $icon = if ($entry.PSObject.Properties['DisplayIcon']) { ("$($entry.DisplayIcon)" -replace ',\d+$', '').Trim('"', ' ') } else { '' }
  $exe = if ($icon -and (Test-Path -LiteralPath $icon)) { $icon } else { $null }
  return [pscustomobject]@{
    Entry = "$($entry.DisplayVersion)"
    Exe = $exe
    ExeVersion = $(if ($exe) { (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion } else { $null })
    Sha256 = $(if ($exe) { Get-Sha256 $exe } else { $null })
  }
}
function Format-State($s) { "uninstall entry $($s.Entry), $(Split-Path -Leaf "$($s.Exe)") ProductVersion $($s.ExeVersion), sha256 $("$($s.Sha256)".Substring(0, [math]::Min(12, "$($s.Sha256)".Length)))" }

# The executable a running process was started from, with that file's version.
function Get-RunningImage([int]$ProcessId) {
  try {
    $p = Get-Process -Id $ProcessId -ErrorAction Stop
    $m = $p.MainModule
    return [pscustomobject]@{ Pid = $ProcessId; Path = $m.FileName; ProductVersion = $m.FileVersionInfo.ProductVersion; FileVersion = $m.FileVersionInfo.FileVersion; Started = $p.StartTime; Sha256 = (Get-Sha256 $m.FileName) }
  } catch { return $null }
}

function Get-AppProcesses {
  @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -and $script:Exe -and $_.ExecutablePath -ieq $script:Exe })
}

function Stop-App {
  foreach ($p in Get-AppProcesses) { [void](Invoke-Native { & taskkill.exe /PID $p.ProcessId /T /F *> $null }) }
  [void](Wait-Until { -not (Get-AppProcesses) } 20)
}

function Start-App([string]$Tag) {
  # No runner or engine install on the side: this run is about the updater only.
  $env:SHVIA_RUNNERS_AUTO = '0'
  $env:SHVIA_CODEX_AUTO = '0'
  $p = Start-Process -FilePath $script:Exe -WorkingDirectory (Split-Path -Parent $script:Exe) -PassThru `
    -RedirectStandardOutput (Join-Path $Out "app-$Tag.stdout.txt") -RedirectStandardError (Join-Path $Out "app-$Tag.stderr.txt")
  $null = $p.Handle   # Windows PowerShell only reports ExitCode for a process whose handle was opened early
  Add-Event "started $(Split-Path -Leaf $script:Exe) (PID $($p.Id)) [$Tag]"
  return $p
}

function Get-Uptime($Process) { ((Get-Date) - $Process.StartTime).TotalSeconds }

function Start-UpdateServer([string]$Name, [string]$Manifest) {
  $env:REHEARSAL_PFX_PASSPHRASE = $script:PfxPass
  $q = { param($s) '"' + $s + '"' }
  $argList = @((& $q (Join-Path $Root 'scripts\updater-rehearsal-server.mjs')), '--port', $Port, '--pfx', (& $q $script:Pfx),
    '--manifest', (& $q $Manifest), '--files', (& $q (Join-Path $Builds 'B')), '--log', (& $q (Join-Path $Out "requests-$Name.jsonl")))
  $p = Start-Process -FilePath 'node' -ArgumentList $argList -PassThru `
    -RedirectStandardOutput (Join-Path $Out "server-$Name.stdout.txt") -RedirectStandardError (Join-Path $Out "server-$Name.stderr.txt")
  Remove-Item Env:\REHEARSAL_PFX_PASSPHRASE -ErrorAction SilentlyContinue
  # The health check goes through Windows' own TLS stack and certificate store, as the app's does.
  $ok = Wait-Until {
    try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "https://localhost:$Port/__rehearsal/health").StatusCode -eq 200 } catch { $false }
  } 30
  if (-not $ok) { throw "the update server did not answer on https://localhost:$Port ($Name)" }
  Add-Event "update server up with $(Split-Path -Leaf $Manifest) (PID $($p.Id))"
  return $p
}

function Stop-UpdateServer($Process) { if ($Process -and -not $Process.HasExited) { Stop-Process -Id $Process.Id -Force -ErrorAction SilentlyContinue } }

function Read-Requests([string]$Name) {
  $f = Join-Path $Out "requests-$Name.jsonl"
  if (-not (Test-Path -LiteralPath $f)) { return @() }
  $rows = @()
  foreach ($line in [System.IO.File]::ReadAllLines($f)) {
    if (-not $line.Trim()) { continue }
    try { $r = $line | ConvertFrom-Json } catch { continue }
    if (-not $r.PSObject.Properties['method']) { continue }
    $t = if ($r.t -is [datetime]) { $r.t.ToUniversalTime() } else { [datetime]::Parse($r.t, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() }
    $r | Add-Member -NotePropertyName at -NotePropertyValue $t -Force
    $rows += $r
  }
  return $rows
}
function Get-Checks([string]$Name) { @(Read-Requests $Name | Where-Object { $_.kind -eq 'update-check' }) }
function Get-Downloads([string]$Name) { @(Read-Requests $Name | Where-Object { $_.kind -eq 'download' }) }
function Format-Check($c) { "GET $($c.path)$($c.query) -> $($c.status) ($($c.reason))" }

# Start A, wait for its window, ask for the check from the menu. Returns the process, window and when.
function Start-ManualCheck([string]$Tag) {
  $p = Start-App $Tag
  $win = Wait-Until { Find-Window $p.Id '^ShvIA$' } 90
  if (-not $win) { throw "A's window never appeared ($Tag)" }
  Add-Event "window 'ShvIA' (0x$('{0:X}' -f [int64]$win)) after $([int](Get-Uptime $p)) s"
  $at = (Get-Date).ToUniversalTime()
  $how = Invoke-CheckFromMenu $p.Id $win
  if ($how -like 'mouse clicks*') {
    # The clicks count only if they asked for the check: a dialog of the check must follow.
    if (-not (Wait-Until { Find-Window $p.Id '^Atualiza' } 15)) {
      $id = [RehearsalWin]::FindMenuCommand([IntPtr]$win, 'Verificar atualiza')
      [void][RehearsalWin]::PostMessage([IntPtr]$win, $WM_COMMAND, [IntPtr][int]$id, [IntPtr]::Zero)
      $how = "WM_COMMAND $id, the menu item's own command (the $how showed no dialog in 15 s)"
    }
  }
  Add-Event "Verificar atualizacoes: $how"
  $short = if ($how -like 'mouse clicks*') { 'mouse clicks on the menu' } else { "the menu item's WM_COMMAND" }
  return [pscustomobject]@{ Process = $p; Window = $win; At = $at; How = $how; Short = $short; Uptime = (Get-Uptime $p) }
}

# Windows PowerShell unrolls a function's one-element array into the element itself, whose .Count is
# empty in 5.1: callers wrap these in @() (run 47397122832 failed three checks on exactly that).
# The app runs its automatic check 20 s after starting (updater.rs, ATRASO_INICIAL). A dialog of the
# manual check holds the check's guard, so keeping it open past that mark lets the automatic one return
# without asking the server: every request in the log is the manual check's.
function Wait-PastAutomaticCheck($Process) {
  $left = 30 - (Get-Uptime $Process)
  if ($left -gt 0) { Start-Sleep -Seconds ([math]::Ceiling($left)) }
}

function Assert-StartsFromA([string]$Scenario) {
  $s = Get-InstallState
  $ok = ($s.Entry -eq $script:A) -and ($s.ExeVersion -eq $script:A) -and ($s.Sha256 -eq $script:ShaA)
  Add-Result "$Scenario - starts from A" $(if ($ok) { 'ok' } else { 'fail' }) (Format-State $s)
  return $ok
}

function Invoke-RunPhase {
  if (-not $Out) { throw '-Out is required for -Phase Run' }
  New-Item -ItemType Directory -Force -Path $Out | Out-Null
  $script:Out = (Resolve-Path -LiteralPath $Out).Path
  Initialize-Ui
  $meta = Get-Content -Raw -LiteralPath (Join-Path $Builds 'build.json') | ConvertFrom-Json
  foreach ($r in @($meta.results)) { $Results.Add($r); if ($r.State -eq 'fail') { $script:Failed = $true } }
  $script:A = $meta.versionA; $script:B = $meta.versionB
  $setupA = Join-Path $Builds "A\ShvIA_$($script:A)_x64-setup.exe"
  $manifests = Join-Path $Builds 'manifests'
  Copy-Item -LiteralPath $manifests -Destination (Join-Path $Out 'manifests-served') -Recurse -Force
  $rows = @()

  $os = Get-CimInstance Win32_OperatingSystem
  Add-Result 'machine' 'info' "$($os.Caption) build $($os.BuildNumber); user $env:USERNAME; session $((Get-Process -Id $PID).SessionId)"

  # -- TLS: a CA for this run only, trusted machine-wide; its private key is deleted at once --------
  $tls = Join-Path $Work 'tls'
  New-Item -ItemType Directory -Force -Path $tls | Out-Null
  $ca = New-SelfSignedCertificate -Type Custom -Subject 'CN=ShvIA updater rehearsal CA (test only)' -KeyUsage CertSign, CRLSign, DigitalSignature `
    -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(2) -CertStoreLocation 'Cert:\CurrentUser\My' `
    -TextExtension @('2.5.29.19={critical}{text}ca=1&pathlength=0')
  $leaf = New-SelfSignedCertificate -Type Custom -Subject 'CN=localhost' -Signer $ca -KeyUsage DigitalSignature, KeyEncipherment `
    -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(2) -CertStoreLocation 'Cert:\CurrentUser\My' `
    -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.1', '2.5.29.17={text}DNS=localhost&IPAddress=127.0.0.1&IPAddress=::1')
  $caFile = Join-Path $tls 'rehearsal-ca.cer'
  Export-Certificate -Cert $ca -FilePath $caFile | Out-Null
  Import-Certificate -FilePath $caFile -CertStoreLocation 'Cert:\LocalMachine\Root' | Out-Null
  $script:PfxPass = [guid]::NewGuid().ToString('N')
  $script:Pfx = Join-Path $tls 'server.pfx'
  Export-PfxCertificate -Cert $leaf -FilePath $script:Pfx -Password (ConvertTo-SecureString $script:PfxPass -AsPlainText -Force) -CryptoAlgorithmOption AES256_SHA256 | Out-Null
  Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($ca.Thumbprint)" -DeleteKey
  Add-Result 'test HTTPS' 'ok' "https://localhost:$Port, CA $($ca.Thumbprint.Substring(0, 12)) trusted in LocalMachine\Root for this run; its private key deleted"

  try {
    # -- A, installed the way a person installs it, and pointed at the test server -----------------
    $code = (Start-Process -FilePath $setupA -ArgumentList '/S' -Wait -PassThru).ExitCode
    $s = Get-InstallState
    if ($code -ne 0 -or $s.Entry -ne $script:A -or $s.ExeVersion -ne $script:A) {
      Add-Result "install A $($script:A)" 'fail' "installer exit $code; $(Format-State $s)"
      throw 'A did not install'
    }
    $script:Exe = $s.Exe; $script:ShaA = $s.Sha256
    Add-Result "install A $($script:A)" 'ok' "silent NSIS install: $(Format-State $s), in $(Split-Path -Parent $s.Exe)"
    # An instance the installer may have started would receive our start as a second instance and keep it.
    Stop-App
    $config = Join-Path $env:APPDATA 'cloud.blue3.shvia\server.json'
    Write-Text $config ('{"url":"https://localhost:' + $Port + '"}')
    Add-Result 'configured server' 'ok' "$config = https://localhost:$Port (the app builds its update URL from it, updater.rs endpoint())"

    # -- Scenario 3: no Windows package -----------------------------------------------------------
    $sc = '3. no Windows package'
    Add-Event "== $sc"
    $server = Start-UpdateServer 'no-windows' (Join-Path $manifests 'no-windows.json')
    $row = [ordered]@{ Scenario = $sc; Server = ''; Effect = ''; Final = '' }
    try {
      if (Assert-StartsFromA $sc) {
        $run = Start-ManualCheck 'no-windows'
        $dlg = Wait-Until { Find-Window $run.Process.Id '^Atualiza..o$' } 60
        if (-not $dlg) { Add-Result "$sc - answer" 'fail' 'no "Atualizacao" dialog within 60 s'; Save-Shot 'no-windows-missing-dialog' $null } else {
          $dump = Get-UiaDump $dlg 'no-windows-dialog'
          $text = Get-DialogText $dump
          Save-Shot 'no-windows-dialog' $dlg
          Add-Event "dialog: $text"
          $says = $text -match ('mais recente \(' + [regex]::Escape($script:A) + '\)')
          Add-Result "$sc - answer" $(if ($says) { 'ok' } else { 'fail' }) "dialog '$([RehearsalWin]::Title($dlg))': $text"
          Wait-PastAutomaticCheck $run.Process
          $how = Invoke-DialogButton $dlg 'OK' $ID_OK
          Add-Event "closed the dialog: $how"
        }
        Start-Sleep -Seconds 2
        $checks = @(Get-Checks 'no-windows'); $downloads = @(Get-Downloads 'no-windows')
        $c = $checks | Select-Object -First 1
        $okCheck = ($checks.Count -eq 1) -and $c.target -eq 'windows-x86_64' -and $c.current -eq $script:A -and $c.status -eq 204 -and $c.at -ge $run.At.AddSeconds(-1)
        Add-Result "$sc - server" $(if ($okCheck) { 'ok' } else { 'fail' }) ("$($checks.Count) update check(s): " + (($checks | ForEach-Object { Format-Check $_ }) -join ' | '))
        Add-Result "$sc - downloads" $(if ($downloads.Count -eq 0) { 'ok' } else { 'fail' }) "$($downloads.Count) download(s)"
        $alive = -not $run.Process.HasExited
        $after = Get-InstallState
        $kept = $alive -and $after.Entry -eq $script:A -and $after.Sha256 -eq $script:ShaA
        Add-Result "$sc - A preserved" $(if ($kept) { 'ok' } else { 'fail' }) "app still running: $alive; $(Format-State $after)"
        $row.Server = "204 to ``windows-x86_64/$($script:A)?bundle=nsis`` ($($c.reason)); $($checks.Count) check, $($downloads.Count) downloads"
        $row.Effect = "manual check ($($run.Short)) answered: ""$text""; nothing downloaded or installed"
        $row.Final = "A $($after.ExeVersion), app still running"
      }
    } finally { Stop-App; Stop-UpdateServer $server }
    $rows += [pscustomobject]$row

    # -- Scenario 2: invalid signature -----------------------------------------------------------
    $sc = '2. invalid signature'
    Add-Event "== $sc"
    $server = Start-UpdateServer 'second-key' (Join-Path $manifests 'second-key.json')
    $row = [ordered]@{ Scenario = $sc; Server = ''; Effect = ''; Final = '' }
    try {
      if (Assert-StartsFromA $sc) {
        $run = Start-ManualCheck 'second-key'
        $offer = Wait-Until { Find-Window $run.Process.Id '^Atualiza.* dispon' } 60
        if (-not $offer) { Add-Result "$sc - offer" 'fail' 'no "Atualizacao disponivel" dialog within 60 s'; Save-Shot 'second-key-missing-offer' $null } else {
          $text = Get-DialogText (Get-UiaDump $offer 'second-key-offer')
          Save-Shot 'second-key-offer' $offer
          $both = ($text -match [regex]::Escape($script:A)) -and ($text -match [regex]::Escape($script:B))
          Add-Result "$sc - offer" $(if ($both) { 'ok' } else { 'fail' }) $text
          $how = Invoke-DialogButton $offer 'Instalar*' $ID_INSTALL
          Add-Event "accepted: $how"
          $st = @{ Setup = New-Object System.Collections.Generic.List[string] }
          $err = Wait-Until {
            foreach ($q in @(Get-CimInstance Win32_Process -Filter $InstallerFilter -ErrorAction SilentlyContinue)) { $st.Setup.Add("$($q.CommandLine)") }
            if ($run.Process.HasExited) { return 'exited' }
            Find-Window $run.Process.Id '^Atualiza..o$'
          } 300 250
          $setupSeen = @($st.Setup | Select-Object -Unique)
          if (-not $err -or $err -eq 'exited') { Add-Result "$sc - failure reported" 'fail' "$(if ($err) { 'A exited' } else { 'no failure dialog within 300 s' })"; Save-Shot 'second-key-no-error' $null } else {
            $etext = Get-DialogText (Get-UiaDump $err 'second-key-error')
            Save-Shot 'second-key-error' $err
            Add-Event "dialog: $etext"
            $reported = ($etext -match 'ser conclu') -and ($etext -match 'segue na vers')
            Add-Result "$sc - failure reported" $(if ($reported) { 'ok' } else { 'fail' }) "dialog '$([RehearsalWin]::Title($err))': $etext"
            Wait-PastAutomaticCheck $run.Process
            $how2 = Invoke-DialogButton $err 'OK' $ID_OK
            Add-Event "closed the dialog: $how2"
          }
          Add-Result "$sc - no installer started" $(if (-not $setupSeen) { 'ok' } else { 'fail' }) $(if ($setupSeen) { ($setupSeen | Select-Object -Unique) -join ' | ' } else { 'no installer process while the update ran' })
        }
        Start-Sleep -Seconds 2
        $checks = @(Get-Checks 'second-key'); $downloads = @(Get-Downloads 'second-key')
        $c = $checks | Select-Object -First 1
        $okCheck = ($checks.Count -eq 1) -and $c.current -eq $script:A -and $c.status -eq 200 -and $c.offered -eq $script:B -and $c.at -ge $run.At.AddSeconds(-1)
        Add-Result "$sc - server" $(if ($okCheck) { 'ok' } else { 'fail' }) ("$($checks.Count) update check(s): " + (($checks | ForEach-Object { Format-Check $_ }) -join ' | '))
        $d = $downloads | Select-Object -First 1
        Add-Result "$sc - download" $(if ($downloads.Count -eq 1 -and $d.complete) { 'ok' } else { 'fail' }) "$($downloads.Count) download(s): $(($downloads | ForEach-Object { "$($_.file) $($_.sent)/$($_.size) bytes" }) -join ' | ')"
        $alive = -not $run.Process.HasExited
        $mid = Get-InstallState
        Add-Result "$sc - A still installed" $(if ($alive -and $mid.Entry -eq $script:A -and $mid.Sha256 -eq $script:ShaA) { 'ok' } else { 'fail' }) "app still running: $alive; $(Format-State $mid)"
        $stderr = Join-Path $Out 'app-second-key.stderr.txt'
        if (Test-Path -LiteralPath $stderr) { foreach ($l in (Get-Content -LiteralPath $stderr | Where-Object { $_ -like '*updater*' })) { Add-Result "$sc - app said" 'info' $l } }
        Stop-App

        # Reopen: A starts again, shows its window and loads the configured server's page.
        $reopen = Start-App 'second-key-reopen'
        $rwin = Wait-Until { Find-Window $reopen.Id '^ShvIA$' } 90
        $page = Wait-Until { @(Read-Requests 'second-key' | Where-Object { $_.kind -eq 'page' -and $_.at -ge $reopen.StartTime.ToUniversalTime().AddSeconds(-1) }) | Select-Object -First 1 } 60
        Start-Sleep -Seconds 5
        $img = Get-RunningImage $reopen.Id
        if ($rwin) { Save-Shot 'second-key-reopened' $rwin }
        $usable = $rwin -and $page -and $img -and -not $reopen.HasExited -and $img.ProductVersion -eq $script:A
        Add-Result "$sc - A reopened" $(if ($usable) { 'ok' } else { 'fail' }) ("window: $([bool]$rwin); page from the configured server: $(if ($page) { "GET $($page.path) $($page.status)" } else { 'none' }); " +
          "running image: $(if ($img) { "$($img.Path) ProductVersion $($img.ProductVersion)" } else { 'none' })")
        $row.Server = "200 offering B ($($c.offered)) with a second-key signature; $($downloads.Count) download of $($d.file)"
        $row.Effect = "menu ($($run.Short)), offer accepted ($(Get-ShortClick $how)); the app reported ""$etext""; no installer ran; reopened with its window and the server's page"
        $row.Final = "A $($img.ProductVersion)"
      }
    } finally { Stop-App; Stop-UpdateServer $server }
    $rows += [pscustomobject]$row

    # -- Scenario 1: update available ------------------------------------------------------------
    $sc = '1. update available'
    Add-Event "== $sc"
    $server = Start-UpdateServer 'offer' (Join-Path $manifests 'offer.json')
    $row = [ordered]@{ Scenario = $sc; Server = ''; Effect = ''; Final = '' }
    try {
      if (Assert-StartsFromA $sc) {
        $run = Start-ManualCheck 'offer'
        $offer = Wait-Until { Find-Window $run.Process.Id '^Atualiza.* dispon' } 60
        if (-not $offer) { Add-Result "$sc - offer" 'fail' 'no "Atualizacao disponivel" dialog within 60 s'; Save-Shot 'offer-missing' $null } else {
          $text = Get-DialogText (Get-UiaDump $offer 'offer-dialog')
          Save-Shot 'offer-dialog' $offer
          $both = ($text -match [regex]::Escape($script:A)) -and ($text -match [regex]::Escape($script:B))
          Add-Result "$sc - offer" $(if ($both) { 'ok' } else { 'fail' }) $text
          $c0 = Get-Checks 'offer' | Select-Object -First 1
          Add-Result "$sc - query" $(if ($c0 -and $c0.target -eq 'windows-x86_64' -and $c0.current -eq $script:A -and $c0.status -eq 200 -and $c0.at -ge $run.At.AddSeconds(-1)) { 'ok' } else { 'fail' }) $(if ($c0) { Format-Check $c0 } else { 'no update check in the log' })

          # Before accepting: A is what is installed and what is running.
          $before = Get-InstallState
          $img0 = Get-RunningImage $run.Process.Id
          $stillA = $before.Entry -eq $script:A -and $before.Sha256 -eq $script:ShaA -and $img0 -and $img0.ProductVersion -eq $script:A
          Add-Result "$sc - before accepting" $(if ($stillA) { 'ok' } else { 'fail' }) "$(Format-State $before); running PID $($run.Process.Id) from $($img0.Path), ProductVersion $($img0.ProductVersion)"

          $how = Invoke-DialogButton $offer 'Instalar*' $ID_INSTALL
          Add-Event "accepted: $how"
          $st = @{ Setup = New-Object System.Collections.Generic.List[string]; ExitedAt = $null; ErrText = $null }
          $relaunched = Wait-Until {
            foreach ($q in @(Get-CimInstance Win32_Process -Filter $InstallerFilter -ErrorAction SilentlyContinue)) {
              $line = "$($q.CommandLine)"
              if (-not $st.Setup.Contains($line)) { $st.Setup.Add($line); Add-Event "installer process: $line" }
            }
            if (-not $st.ExitedAt -and $run.Process.HasExited) { $st.ExitedAt = Get-Date; Add-Event "A (PID $($run.Process.Id)) exited with code $($run.Process.ExitCode)" }
            if (-not $run.Process.HasExited) {
              $e = Find-Window $run.Process.Id '^Atualiza..o$'
              if ($e) { $st.ErrText = Get-DialogText (Get-UiaDump $e 'offer-error'); Save-Shot 'offer-error' $e; return 'error' }
            }
            $s = Get-InstalledShvia
            if ($st.ExitedAt -and $s -and "$($s.DisplayVersion)" -eq $script:B) {
              return (Get-AppProcesses | Where-Object { $_.ProcessId -ne $run.Process.Id } | Select-Object -First 1)
            }
            return $null
          } 300 250
          $setupSeen = @($st.Setup); $exitedAt = $st.ExitedAt; $errText = $st.ErrText

          if ($relaunched -is [string]) {
            Add-Result "$sc - installed and reopened" 'fail' "the app reported a failure: $errText"
          } elseif (-not $relaunched) {
            Save-Shot 'offer-no-relaunch' $null
            $s = Get-InstallState
            Add-Result "$sc - installed and reopened" 'fail' "no relaunch within 300 s; A exited: $([bool]$exitedAt); $(Format-State $s)"
          } else {
            Add-Event "relaunched: PID $($relaunched.ProcessId) $($relaunched.ExecutablePath)"
            Add-Result "$sc - installer" $(if ($setupSeen) { 'ok' } else { 'info' }) $(if ($setupSeen) { "started by the app's updater: $(($setupSeen | Select-Object -Unique) -join ' | ')" } else { 'the installer ran between two polls; its effect is below' })
            Add-Result "$sc - A exited for the installer" $(if ($exitedAt) { 'ok' } else { 'fail' }) "PID $($run.Process.Id) exit code $($run.Process.ExitCode)"
            Start-Sleep -Seconds 3
            $img = Get-RunningImage $relaunched.ProcessId
            $after = Get-InstallState
            $isB = $img -and $img.ProductVersion -eq $script:B -and $after.Entry -eq $script:B -and $img.Pid -ne $run.Process.Id
            Add-Result "$sc - running version" $(if ($isB) { 'ok' } else { 'fail' }) "running PID $($img.Pid) started $($img.Started.ToString('HH:mm:ss')) from $($img.Path): ProductVersion $($img.ProductVersion), FileVersion $($img.FileVersion), sha256 $($img.Sha256.Substring(0, 12)); $(Format-State $after)"
            # B's own automatic check, 20 s after it starts, tells the server the version the running code is.
            $own = Wait-Until { Get-Checks 'offer' | Where-Object { $_.current -eq $script:B } | Select-Object -First 1 } 90
            Add-Result "$sc - B reports itself" $(if ($own -and $own.status -eq 204) { 'ok' } else { 'fail' }) $(if ($own) { "the relaunched app's automatic check: $(Format-Check $own)" } else { 'no update check from B within 90 s' })
            $bwin = Wait-Until { Find-Window $relaunched.ProcessId '^ShvIA$' } 30
            if ($bwin) { Save-Shot 'offer-relaunched-b' $bwin }
            $downloads = @(Get-Downloads 'offer')
            $d = $downloads | Select-Object -First 1
            Add-Result "$sc - download" $(if ($downloads.Count -eq 1 -and $d.complete) { 'ok' } else { 'fail' }) "$($downloads.Count) download(s): $(($downloads | ForEach-Object { "$($_.file) $($_.sent)/$($_.size) bytes" }) -join ' | ')"
            $row.Server = "200 offering B to ``windows-x86_64/$($script:A)?bundle=nsis``; 1 download of $($d.file); then 204 to B's own check"
            $installerArgs = if ($setupSeen) { ($setupSeen[0] -replace '^.*?(installer|setup)\.exe"?\s*', '') } else { '?' }
            $row.Effect = "offer shown with A still installed and running; accepted ($(Get-ShortClick $how)); the updater verified the signature, ran the installer ``$installerArgs`` and exited; the installer reopened the app"
            $row.Final = "B $($img.ProductVersion) (running image), and B told the server ``$($script:B)``"
          }
        }
      }
    } finally { Stop-App; Stop-UpdateServer $server }
    $rows += [pscustomobject]$row
  } finally {
    Get-ChildItem -Path 'Cert:\LocalMachine\Root' | Where-Object { $_.Subject -like '*ShvIA updater rehearsal CA*' } | Remove-Item -ErrorAction SilentlyContinue
  }

  # -- Report -------------------------------------------------------------------------------------
  $md = New-Object System.Collections.Generic.List[string]
  $md.Add("## Windows updater rehearsal: A $($script:A) -> B $($script:B)")
  $md.Add('')
  $md.Add("Test builds signed with a key made for this run (rehearsal key $($meta.rehearsalKeyId), second key $($meta.secondKeyId)); the production key $($meta.productionKeyId) was not used. Nothing was published.")
  $md.Add('')
  $md.Add('| scenario | server response | effect observed | final version |')
  $md.Add('|---|---|---|---|')
  foreach ($r in $rows) { $md.Add("| $($r.Scenario) | $(($r.Server) -replace '\|', '/') | $(($r.Effect) -replace '\|', '/') | $(($r.Final) -replace '\|', '/') |") }
  $md.Add('')
  $md.Add('| step | result | detail |')
  $md.Add('|---|---|---|')
  foreach ($r in $Results) {
    $mark = @{ ok = 'ok'; fail = '**FAIL**'; info = 'info' }["$($r.State)"]
    $md.Add("| $($r.Step) | $mark | $((("$($r.Detail)") -replace '\|', '/') -replace '\r?\n', ' ') |")
  }
  $md.Add('')
  $md.Add('<details><summary>timeline (UTC)</summary>')
  $md.Add('')
  $md.Add('```')
  foreach ($l in $script:Timeline) { $md.Add($l) }
  $md.Add('```')
  $md.Add('</details>')
  [System.IO.File]::WriteAllLines((Join-Path $Out 'result.md'), $md, $Utf8)
  if ($env:GITHUB_STEP_SUMMARY) { [System.IO.File]::AppendAllLines($env:GITHUB_STEP_SUMMARY, $md, $Utf8) }
  if ($script:Failed) { exit 1 }
  exit 0
}

if ($Phase -eq 'Build') { Invoke-BuildPhase } else { Invoke-RunPhase }
