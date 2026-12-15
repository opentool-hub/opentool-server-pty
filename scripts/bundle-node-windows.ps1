$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:HTTPS_PROXY) {
    $PSDefaultParameterValues['Invoke-WebRequest:Proxy'] = $env:HTTPS_PROXY
}
$version = '24.14.0'
$arch = switch ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()) {
    'X64' { 'x64' }
    'Arm64' { 'arm64' }
    default { throw 'This runtime bundler requires Windows x64 or arm64.' }
}
$projectDir = Split-Path $PSScriptRoot -Parent
$downloadDir = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString())
$archive = "node-v$version-win-$arch.zip"
$baseUrl = "https://nodejs.org/dist/v$version"

New-Item -ItemType Directory -Path $downloadDir | Out-Null
try {
    $archivePath = Join-Path $downloadDir $archive
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri "$baseUrl/$archive" -OutFile $archivePath
    $checksumsPath = Join-Path $downloadDir 'SHASUMS256.txt'
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri "$baseUrl/SHASUMS256.txt" -OutFile $checksumsPath
    $pattern = '^([a-fA-F0-9]{64})\s+' + [Regex]::Escape($archive) + '$'
    $checksum = Select-String -Path $checksumsPath -Pattern $pattern
    $actual = (Get-FileHash -Algorithm SHA256 -Path $archivePath).Hash
    if (@($checksum).Count -ne 1 -or $actual -ne $checksum.Matches[0].Groups[1].Value) {
        throw 'Node.js archive checksum verification failed.'
    }

    Expand-Archive -Path $archivePath -DestinationPath $downloadDir
    $runtimeDir = Join-Path $downloadDir "node-v$version-win-$arch"
    $buildDir = Join-Path $projectDir 'build'
    New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
    Copy-Item (Join-Path $runtimeDir 'node.exe') (Join-Path $buildDir 'node.exe') -Force
    Copy-Item (Join-Path $runtimeDir 'LICENSE') (Join-Path $buildDir 'node-LICENSE') -Force
    & (Join-Path $buildDir 'node.exe') --version
    if ($LASTEXITCODE -ne 0) { throw 'Bundled Node.js failed to start.' }
} finally {
    Remove-Item -Recurse -Force $downloadDir
}
