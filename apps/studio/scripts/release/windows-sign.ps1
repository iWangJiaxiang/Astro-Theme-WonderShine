# Called by Tauri and by NSIS !uninstfinalize. The latter may pass a temporary filename.
param([Parameter(Mandatory)][string]$FilePath)

$ErrorActionPreference = 'Stop'
$target = Get-Item -LiteralPath $FilePath
$path = $target.FullName
if ($target.Extension -notin '.exe', '.dll') {
    $path = Join-Path $env:STUDIO_SIGNING_DIR 'uninstall.exe'
    Copy-Item -LiteralPath $target.FullName -Destination $path
}
switch ($env:STUDIO_SIGNING) {
    'test' {
        & $env:STUDIO_SIGNTOOL sign /fd SHA256 /sha1 $env:STUDIO_TEST_CERTIFICATE $path
    }
    'azure' {
        & $env:STUDIO_SIGNTOOL sign /fd SHA256 /tr http://timestamp.acs.microsoft.com /td SHA256 /dlib $env:STUDIO_AZURE_LIBRARY /dmdf $env:STUDIO_AZURE_METADATA $path
    }
    'sslcom' {
        # Keep credentials out of process arguments and the Actions log.
        $argumentsFile = Join-Path $env:STUDIO_SIGNING_DIR 'java.args'
        $arguments = @(
            '-jar', $env:STUDIO_SIGN_JAR, 'sign', '-override=true',
            "-username=$env:ESIGNER_USERNAME", "-password=$env:ESIGNER_PASSWORD",
            "-credential_id=$env:ESIGNER_CREDENTIAL_ID", "-totp_secret=$env:ESIGNER_TOTP_SECRET",
            "-input_file_path=$path"
        )
        Push-Location $env:STUDIO_SIGNING_DIR
        try {
            $arguments | ForEach-Object {
                if ($_ -match '[\r\n]') { throw 'Signing arguments must be single-line values' }
                '"' + $_.Replace('\', '\\').Replace('"', '\"') + '"'
            } | Set-Content -LiteralPath $argumentsFile -Encoding utf8NoBOM
            & $env:STUDIO_JAVA "@$argumentsFile" *> $null
        } finally {
            Remove-Item -LiteralPath $argumentsFile -Force
            Pop-Location
        }
    }
    default { throw 'Unsupported signing provider' }
}
if ($LASTEXITCODE -ne 0) { throw "Signing failed for $($target.Name)" }

$signature = Get-AuthenticodeSignature -LiteralPath $path
if ($env:STUDIO_SIGNING -eq 'test') {
    if (!$signature.SignerCertificate -or $signature.SignerCertificate.Thumbprint -ne $env:STUDIO_TEST_CERTIFICATE -or $signature.Status -eq 'HashMismatch') {
        throw "Invalid rehearsal signature for $($target.Name)"
    }
} else {
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) {
        throw "Expected trusted and timestamped Authenticode signature for $($target.Name)"
    }
    $publisher = $signature.SignerCertificate.GetNameInfo('SimpleName', $false)
    if ($publisher -cne $env:STUDIO_WINDOWS_PUBLISHER) { throw "Unexpected publisher for $($target.Name)" }
}
if ($path -ne $target.FullName) { Move-Item -LiteralPath $path -Destination $target.FullName -Force }
if ($target.Extension -ne '.dll') {
    $digest = (Get-FileHash -LiteralPath $target.FullName -Algorithm SHA256).Hash
    Add-Content -LiteralPath "$env:RUNNER_TEMP/studio-signed-hashes.txt" -Value $digest
}
Add-Content -LiteralPath "$env:STUDIO_SIGNING_DIR/verified.txt" -Value $target.Name
