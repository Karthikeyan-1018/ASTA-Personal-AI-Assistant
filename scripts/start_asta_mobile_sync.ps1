param([string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot))

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($ProjectRoot)
$profile = Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi'
if (-not $profile) { throw 'Wi-Fi network profile was not found.' }
$trustedPath = Join-Path $root 'certs\asta-mobile-trusted-wifi.txt'
if (-not (Test-Path $trustedPath)) {
    throw 'Trusted Wi-Fi is not configured. Connect to your trusted Wi-Fi, then run scripts\setup_asta_mobile_lan.ps1 once as Administrator with its exact network name.'
}
$trustedWifiName = (Get-Content $trustedPath -Raw).Trim()
if (-not $trustedWifiName -or $profile.Name -ne $trustedWifiName) {
    throw "ASTA mobile sync is configured only for '$trustedWifiName'. Current Wi-Fi is '$($profile.Name)'. Connect to the trusted Wi-Fi before starting sync."
}
if ($profile.NetworkCategory -notin @('Private','Public','DomainAuthenticated')) {
    throw "Unsupported Wi-Fi category '$($profile.NetworkCategory)'; ASTA sync was not started."
}
$rule = Get-NetFirewallRule -DisplayName 'ASTA Mobile Sync HTTPS (Trusted LAN)' -ErrorAction SilentlyContinue
if (-not $rule) { $rule = Get-NetFirewallRule -DisplayName 'ASTA Mobile Sync HTTPS (Private LAN)' -ErrorAction SilentlyContinue }
if (-not $rule -or -not $rule.Enabled -or $rule.Action -ne 'Allow') {
    throw 'ASTA LAN firewall rule is missing or disabled. Run scripts\setup_asta_mobile_lan.ps1 as Administrator on the trusted Wi-Fi.'
}
$portFilter = $rule | Get-NetFirewallPortFilter
$addressFilter = $rule | Get-NetFirewallAddressFilter
if ([string]$portFilter.Protocol -ne 'TCP' -or [string]$portFilter.LocalPort -ne '8443' -or $addressFilter.RemoteAddress -notcontains 'LocalSubnet') {
    throw 'ASTA firewall rule is not restricted to TCP 8443 from LocalSubnet. Run scripts\setup_asta_mobile_lan.ps1 as Administrator again.'
}
$allowedProfiles = @($rule.Profile -split ',\s*')
$expectedProfile = switch ($profile.NetworkCategory.ToString()) {
    'Private' { 'Private' }
    'Public' { 'Public' }
    'DomainAuthenticated' { 'Domain' }
}
if ($expectedProfile -notin $allowedProfiles -and 'Any' -notin $allowedProfiles) {
    throw "Firewall rule does not apply to the current $($profile.NetworkCategory) network. Run scripts\setup_asta_mobile_lan.ps1 as Administrator on the trusted Wi-Fi."
}
# A manually started sync server can already own 8443. Wait for it instead of
# repeatedly spawning Uvicorn and filling the desktop log with bind errors.
$portWaitNoticeShown = $false
while (Get-NetTCPConnection -LocalPort 8443 -State Listen -ErrorAction SilentlyContinue) {
    if (-not $portWaitNoticeShown) {
        Write-Host 'TCP 8443 is already in use. ASTA mobile sync will start when that listener exits.'
        $portWaitNoticeShown = $true
    }
    $currentProfile = Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -ErrorAction SilentlyContinue
    if (-not $currentProfile -or $currentProfile.Name -ne $trustedWifiName) {
        throw 'The trusted Wi-Fi changed while ASTA was waiting for port 8443.'
    }
    Start-Sleep -Seconds 5
}
$ipAddress = Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -AddressState Preferred |
    Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress
if (-not $ipAddress) { throw 'Could not find the laptop Wi-Fi IPv4 address.' }
$certDir = Join-Path $root 'certs'
$caCert = Join-Path $certDir 'asta-ca.crt'
$caKey = Join-Path $certDir 'asta-ca-key.pem'
$serverKey = Join-Path $certDir 'asta-key.pem'
$serverCert = Join-Path $certDir 'asta-cert.pem'
if (-not (Test-Path $caCert) -or -not (Test-Path $caKey)) { throw 'Local CA is missing. Contact ASTA support to recreate it safely.' }
$openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (-not $openssl) { $openssl = 'C:\msys64\ucrt64\bin\openssl.exe' }
$san = & $openssl x509 -in $serverCert -noout -ext subjectAltName 2>$null
if (($san -join '') -notmatch [regex]::Escape("IP Address:$ipAddress")) {
    $ext = Join-Path $certDir 'asta-server.ext'
    $csr = Join-Path $certDir 'asta-server.csr'
    @("subjectAltName=IP:$ipAddress,DNS:localhost",'extendedKeyUsage=serverAuth','basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment') | Set-Content -Encoding ascii $ext
    & $openssl req -newkey rsa:2048 -nodes -keyout $serverKey -out $csr -subj "/CN=$ipAddress"
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate the laptop HTTPS key.' }
    & $openssl x509 -req -in $csr -CA $caCert -CAkey $caKey -CAcreateserial -out $serverCert -days 825 -sha256 -extfile $ext
    if ($LASTEXITCODE -ne 0) { throw 'Could not sign the laptop HTTPS certificate.' }
    Remove-Item $ext,$csr -Force -ErrorAction SilentlyContinue
}
$envPath = Join-Path $root '.env'
$envText = Get-Content $envPath -Raw
if ($envText -match '(?m)^AUTH_COOKIE_SECURE=') { $envText = [regex]::Replace($envText,'(?m)^AUTH_COOKIE_SECURE=.*$','AUTH_COOKIE_SECURE=true',1) }
else { $envText += "`nAUTH_COOKIE_SECURE=true`n" }
$trusted = "TRUSTED_HOSTS=localhost,127.0.0.1,::1,$ipAddress,asta.local"
if ($envText -match '(?m)^TRUSTED_HOSTS=') { $envText = [regex]::Replace($envText,'(?m)^TRUSTED_HOSTS=.*$',[System.Text.RegularExpressions.MatchEvaluator]{ param($m) $trusted },1) }
else { $envText += "`n$trusted`n" }
[System.IO.File]::WriteAllText($envPath, $envText, [System.Text.UTF8Encoding]::new($false))
Write-Host "ASTA secure LAN server: https://$ipAddress`:8443"
Write-Host 'Keep the phone and laptop on the same trusted Wi-Fi. Install mobile\asta-home-ca.crt on Android, then sign in in ASTA Mobile.'
Push-Location (Join-Path $root 'backend')
try {
    & (Join-Path $root 'venv\Scripts\python.exe') -m uvicorn app.main:app --host 0.0.0.0 --port 8443 --ssl-keyfile $serverKey --ssl-certfile $serverCert
} finally { Pop-Location }
