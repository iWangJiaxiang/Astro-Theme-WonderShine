param([Parameter(Mandatory)][ValidateSet('payload', 'setup', 'finish')][string]$Stage)

$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP 'studio-signpath'
$installerDirectory = "apps/studio/src-tauri/target/$env:STUDIO_TARGET/release/bundle/nsis"
$payload = @('wondershine-studio.exe', 'uninstall.exe')
$rehearsal = $env:STUDIO_SIGNING -eq 'signpath-test'
if (!$rehearsal -and $env:STUDIO_SIGNING -ne 'signpath') { throw 'Expected SignPath signing mode' }

function Confirm-StudioProduct($path) {
    $info = (Get-Item -LiteralPath $path).VersionInfo
    Write-Host "Checking $($info.FileName) [$($info.ProductName) $($info.ProductVersion)]"
    if ($info.ProductName -cne 'WonderShine Studio' -or $info.ProductVersion -cne $env:STUDIO_VERSION) {
        throw "Expected WonderShine Studio $env:STUDIO_VERSION in the PE product metadata"
    }
}

function Confirm-SignedFiles($batch, $files) {
    $directory = "$root/signed-$batch"
    if ($rehearsal) {
        # Never authorize the Foundation service or trust a test root during rehearsals.
        Copy-Item -LiteralPath "$root/$batch" -Destination $directory -Recurse
        $certificate = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Studio rehearsal only' -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddHours(6)
    }
    try {
        foreach ($name in $files) {
            $path = Join-Path $directory $name
            if ($rehearsal) {
                Set-AuthenticodeSignature -LiteralPath $path -Certificate $certificate -HashAlgorithm SHA256 | Out-Null
            }
            Confirm-StudioProduct $path
            $signature = Get-AuthenticodeSignature -LiteralPath $path
            if ($rehearsal) {
                if ($signature.SignerCertificate.Thumbprint -ne $certificate.Thumbprint -or $signature.Status -eq 'HashMismatch') {
                    throw "Invalid rehearsal signature for $name"
                }
            } elseif ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or
                $signature.SignerCertificate.GetNameInfo('SimpleName', $false) -cne 'SignPath Foundation') {
                throw "Expected a timestamped, trusted SignPath Foundation signature for $name"
            }
            Add-Content -LiteralPath "$env:RUNNER_TEMP/studio-signed-hashes.txt" -Value (Get-FileHash -LiteralPath $path).Hash
            Write-Host "Verified $name ($env:STUDIO_SIGNING)"
        }
    } finally {
        if ($rehearsal) { Remove-Item -LiteralPath $certificate.PSPath -DeleteKey }
    }
}

if ($Stage -eq 'finish') {
    Confirm-SignedFiles 'setup' @('setup.exe')
    $installer = Get-Item "$installerDirectory/*.exe"
    Copy-Item -LiteralPath "$root/signed-setup/setup.exe" -Destination $installer.FullName -Force
    # The standalone signer distinguishes paths from encoded keys, unlike tauri bundle.
    if (Test-Path -LiteralPath $env:TAURI_SIGNING_PRIVATE_KEY -PathType Leaf -ErrorAction SilentlyContinue) {
        $env:TAURI_SIGNING_PRIVATE_KEY_PATH = $env:TAURI_SIGNING_PRIVATE_KEY
        Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY
    }
    npm exec -w @wondershine/studio -- tauri signer sign --app-version $env:STUDIO_VERSION $installer.FullName
    if ($LASTEXITCODE -ne 0) { throw 'Signing the final updater failed' }
    $signature = Get-Content -LiteralPath "$($installer.FullName).sig" -Raw
    $packet = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($signature))
    if (!$packet.Contains(([char]9 + "version:$env:STUDIO_VERSION" + [char]10))) {
        throw 'Updater signature is missing the expected version'
    }
    exit 0
}

if ($Stage -eq 'setup') { Confirm-SignedFiles 'payload' $payload }
New-Item -ItemType Directory -Path "$root/$Stage" -Force | Out-Null
$env:STUDIO_SIGNPATH_STAGE = $Stage
$hook = (Join-Path $PSScriptRoot 'signpath-files.ps1').Replace('\', '/')
$command = @{ cmd = 'pwsh.exe'; args = @('-NoProfile', '-NonInteractive', '-File', $hook, '%1') }
$config = Join-Path $root 'bundle.json'
@{ bundle = @{ createUpdaterArtifacts = $false; windows = @{ signCommand = $command } } } | ConvertTo-Json -Depth 8 | Set-Content $config
npm exec -w @wondershine/studio -- tauri bundle --ci --target $env:STUDIO_TARGET --bundles nsis --config $config
if ($LASTEXITCODE -ne 0) { throw "NSIS packaging failed for $Stage" }
$installer = Get-Item "$installerDirectory/*.exe"
if ($Stage -eq 'payload') {
    foreach ($name in $payload) { Confirm-StudioProduct "$root/payload/$name" }
    # This first installer contains unsigned files. It is never submitted or collected.
    Remove-Item -LiteralPath $installer.FullName
} else {
    $embedded = Get-Content -LiteralPath "$root/embedded.txt"
    if (Compare-Object $payload $embedded) { throw 'NSIS did not embed both approved executables' }
    Confirm-StudioProduct $installer.FullName
    Copy-Item -LiteralPath $installer.FullName -Destination "$root/setup/setup.exe"
}
