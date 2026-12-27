$ErrorActionPreference = 'Stop'
$testSigning = $env:STUDIO_SIGNING -eq 'test'
if (!$testSigning -and $env:GITHUB_REF -ne 'refs/heads/main') { throw 'Sign only on main' }

$signTool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\signtool.exe" |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending |
    Select-Object -First 1
if (!$signTool -or [version]$signTool.Directory.Parent.Name -lt [version]'10.0.22621.0') {
    throw 'Install Windows SDK 10.0.22621 or newer'
}
$env:STUDIO_SIGNTOOL = $signTool.FullName
$env:STUDIO_SIGNING_DIR = Join-Path $env:RUNNER_TEMP 'studio-signing'
New-Item -ItemType Directory -Path $env:STUDIO_SIGNING_DIR | Out-Null

function Install-SigningClient($url, $sha256) {
    $archive = Join-Path $env:STUDIO_SIGNING_DIR 'client.zip'
    curl.exe --fail --silent --show-error --location --proto '=https' --retry 3 -o $archive $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash $archive).Hash -ne $sha256) {
        throw 'Signing client download failed or changed. Review the official package before changing its SHA-256.'
    }
    [System.IO.Compression.ZipFile]::ExtractToDirectory($archive, $env:STUDIO_SIGNING_DIR)
}

try {
    if (!$testSigning -and !$env:STUDIO_WINDOWS_PUBLISHER) { throw 'Set STUDIO_WINDOWS_PUBLISHER to the certificate common name' }
    # Each rehearsal also checks one pinned client without contacting a signing account.
    $client = $env:STUDIO_SIGNING
    if ($testSigning) {
        $client = if ($env:STUDIO_PLATFORM -eq 'windows-x64') { 'sslcom' } else { 'azure' }
    }
    if ($client -eq 'sslcom') {
        if (!$testSigning -and (!$env:ESIGNER_USERNAME -or !$env:ESIGNER_PASSWORD -or !$env:ESIGNER_CREDENTIAL_ID -or !$env:ESIGNER_TOTP_SECRET)) {
            throw 'Configure all four ESIGNER secrets'
        }
        Install-SigningClient 'https://www.ssl.com/download/codesigntool-for-windows/' '317d429be3aa12a5f2c1ffdd575eab0cb0ce5e2408ab0056bcdcaab29875f73d'
        $env:STUDIO_JAVA = (Get-Item "$env:JAVA_HOME_17_X64/bin/java.exe").FullName
        $env:STUDIO_SIGN_JAR = Join-Path $env:STUDIO_SIGNING_DIR 'jar/code_sign_tool-1.3.3.jar'
        Push-Location $env:STUDIO_SIGNING_DIR
        try {
            '-jar', 'jar/code_sign_tool-1.3.3.jar', 'sign', '--help' | Set-Content 'help.args' -Encoding utf8NoBOM
            & $env:STUDIO_JAVA '@help.args'
            if ($LASTEXITCODE -ne 0) { throw 'CodeSignTool failed to start' }
        } finally {
            Pop-Location
        }
    } elseif ($client -eq 'azure') {
        if (!(dotnet --list-runtimes | Select-String '^Microsoft.NETCore.App 10\.')) { throw 'Install .NET 10 x64' }
        Install-SigningClient 'https://api.nuget.org/v3-flatcontainer/microsoft.artifactsigning.client/1.0.151/microsoft.artifactsigning.client.1.0.151.nupkg' '35375a4bc4e1102da729fc3d8d9925f774c3baae6b8b7ff6398d948ca9ab0d8a'
        $env:STUDIO_AZURE_LIBRARY = (Get-Item "$env:STUDIO_SIGNING_DIR/bin/x64/Azure.CodeSigning.Dlib.dll").FullName
        if (!$testSigning) {
            if ($env:STUDIO_AZURE_ENDPOINT -notmatch '^https://[a-z0-9-]+\.codesigning\.azure\.net/?$' -or !$env:STUDIO_AZURE_ACCOUNT -or !$env:STUDIO_AZURE_PROFILE) {
                throw 'Configure the Azure Artifact Signing endpoint, account and profile'
            }
            $env:STUDIO_AZURE_METADATA = Join-Path $env:STUDIO_SIGNING_DIR 'metadata.json'
            @{
                Endpoint = $env:STUDIO_AZURE_ENDPOINT
                CodeSigningAccountName = $env:STUDIO_AZURE_ACCOUNT
                CertificateProfileName = $env:STUDIO_AZURE_PROFILE
                # azure/login populated the runner's Azure CLI session using OIDC.
                ExcludeCredentials = @(
                    'EnvironmentCredential', 'ManagedIdentityCredential', 'WorkloadIdentityCredential',
                    'SharedTokenCacheCredential', 'VisualStudioCredential', 'VisualStudioCodeCredential',
                    'AzurePowerShellCredential', 'AzureDeveloperCliCredential', 'InteractiveBrowserCredential'
                )
            } | ConvertTo-Json | Set-Content $env:STUDIO_AZURE_METADATA
        }
    } else {
        throw 'Unknown Windows signing provider'
    }
    if ($testSigning) {
        $certificate = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Studio CI test only' -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddHours(6)
        $env:STUDIO_TEST_CERTIFICATE = $certificate.Thumbprint
    }

    # Tauri signs the app and NSIS uninstaller before compression, then the installer before the updater signature.
    $config = Join-Path $env:STUDIO_SIGNING_DIR 'bundle.json'
    $hook = (Join-Path $PSScriptRoot 'windows-sign.ps1').Replace('\', '/')
    $command = @{
        cmd = 'pwsh.exe'
        args = @('-NoProfile', '-NonInteractive', '-File', $hook, '%1')
    }
    @{ bundle = @{ windows = @{ signCommand = $command } } } | ConvertTo-Json -Depth 8 | Set-Content $config
    npm exec -w @wondershine/studio -- tauri bundle --ci --target $env:STUDIO_TARGET --bundles nsis --config $config
    if ($LASTEXITCODE -ne 0) { throw 'Windows signing or bundling failed' }

    $verified = Get-Content "$env:STUDIO_SIGNING_DIR/verified.txt"
    $installer = Get-Item "apps/studio/src-tauri/target/$env:STUDIO_TARGET/release/bundle/nsis/*.exe"
    if ($verified -notcontains 'wondershine-studio.exe' -or $verified -notcontains $installer.Name -or
        @($verified | Where-Object { $_ -notlike '*.dll' }).Count -lt 3) {
        throw 'Missing signed executable, uninstaller or setup program'
    }
    Write-Host "Verified $($verified.Count) Authenticode signatures for $env:STUDIO_PLATFORM ($env:STUDIO_SIGNING)"
    $verified | Write-Host
} finally {
    if ($certificate) { Remove-Item -LiteralPath $certificate.PSPath -DeleteKey }
    Remove-Item -LiteralPath $env:STUDIO_SIGNING_DIR -Recurse -Force
}
