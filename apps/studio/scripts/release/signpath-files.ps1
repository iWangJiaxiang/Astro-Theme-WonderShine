# Tauri invokes this hook on the patched application, third-party NSIS plugins,
# the generated uninstaller and finally the setup executable, in that order.
param([Parameter(Mandatory)][string]$FilePath)

$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $FilePath
if ($file.Extension -eq '.dll') {
    Write-Host "Excluded upstream plugin $($file.Name)"
    exit 0
}
if ($file.Name -eq 'wondershine-studio.exe') {
    $name = $file.Name
} elseif ($file.Extension -eq '.tmp' -or $file.Name -eq 'uninstall.exe') {
    $name = 'uninstall.exe'
} elseif ($file.Name -like '*-setup.exe') {
    # The outer installer can only be submitted after the signed files have been embedded.
    exit 0
} else {
    throw "Unexpected signing target $($file.Name)"
}

$root = Join-Path $env:RUNNER_TEMP 'studio-signpath'
if ($env:STUDIO_SIGNPATH_STAGE -eq 'payload') {
    Copy-Item -LiteralPath $file.FullName -Destination "$root/payload/$name"
} elseif ($env:STUDIO_SIGNPATH_STAGE -eq 'setup') {
    # Both passes use the same build. Do not rebuild or modify either approved executable.
    if ($name -eq 'wondershine-studio.exe') {
        $original = Get-FileHash -LiteralPath "$root/payload/$name"
        if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne $original.Hash) {
            throw 'Application changed during signing'
        }
    }
    Copy-Item -LiteralPath "$root/signed-payload/$name" -Destination $file.FullName -Force
    Add-Content -LiteralPath "$root/embedded.txt" -Value $name
} else {
    throw 'Unknown SignPath packaging stage'
}
