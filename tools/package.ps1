# Builds the upload ZIP for the Chrome Web Store and Mozilla Add-ons.
#   pwsh tools/package.ps1            -> dist/youtube-easytool-<version>.zip
# Only the files the extension ships are included: no tests, tools or docs.
# They must be committed, so nothing left in those folders gets published.
#   pwsh tools/package.ps1 -AllowDirty   packages uncommitted files too, for local tests
param([switch]$AllowDirty)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version

$include = @('manifest.json', 'LICENSE', 'icons', 'popup', 'content', 'shared')

function Invoke-Git {
  # Drives without file ownership need safe.directory; this sets it for one command.
  $lines = git -c "safe.directory=$($root.Replace('\', '/'))" -c core.quotePath=false -C $root @args
  if ($LASTEXITCODE -ne 0) { throw "git $($args[0]) failed" }
  $lines
}

foreach ($item in $include) {
  if (-not (Test-Path (Join-Path $root $item))) { throw "Missing: $item" }
}

if ($AllowDirty) {
  $files = Invoke-Git ls-files --cached --others --exclude-standard '--' $include | Where-Object { Test-Path (Join-Path $root $_) }
} else {
  $changes = Invoke-Git status --porcelain --untracked-files=all --ignored '--' $include
  if ($changes) {
    throw "These files are not committed. Commit or remove them, or use -AllowDirty for a local test:`n$($changes -join "`n")"
  }
  $files = Invoke-Git ls-files '--' $include
}

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$out = Join-Path $dist "youtube-easytool-$version.zip"
if (Test-Path $out) { Remove-Item $out -Force }

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($out, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($f in $files) {
    # Entry names use forward slashes, as git prints them: Mozilla rejects backslashes.
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip, (Join-Path $root $f), $f, [System.IO.Compression.CompressionLevel]::Optimal)
    Write-Host "  $f"
  }
} finally {
  $zip.Dispose()
}

$size = [Math]::Round((Get-Item $out).Length / 1KB, 1)
Write-Host "Packaged $($files.Count) files ($size KB): $out"
