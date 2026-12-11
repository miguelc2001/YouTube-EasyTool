# Builds the upload ZIP for the Chrome Web Store and Mozilla Add-ons.
#   pwsh tools/package.ps1            -> dist/youtube-easytool-<version>.zip
# Only the files the extension ships are included: no tests, tools or docs.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version

$include = @('manifest.json', 'LICENSE', 'icons', 'popup', 'content', 'shared')

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$out = Join-Path $dist "youtube-easytool-$version.zip"
if (Test-Path $out) { Remove-Item $out -Force }

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($out, [System.IO.Compression.ZipArchiveMode]::Create)
$count = 0
try {
  foreach ($item in $include) {
    $path = Join-Path $root $item
    if (-not (Test-Path $path)) { throw "Missing: $item" }
    $files = if ((Get-Item $path).PSIsContainer) { Get-ChildItem $path -Recurse -File } else { @(Get-Item $path) }
    foreach ($f in $files) {
      # Entry names use forward slashes: Mozilla rejects backslashes.
      $rel = [System.IO.Path]::GetRelativePath($root, $f.FullName).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip, $f.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal)
      $count++
    }
  }
} finally {
  $zip.Dispose()
}

$size = [Math]::Round((Get-Item $out).Length / 1KB, 1)
Write-Host "Packaged $count files ($size KB): $out"
