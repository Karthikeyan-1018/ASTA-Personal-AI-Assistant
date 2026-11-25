param([Parameter(Mandatory=$true)][string]$TrustedWifiName)

# Run once from PowerShell opened with Run as administrator.
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Administrator rights are required. Close this window, search for PowerShell, choose Run as administrator, then run this script again.'
}

$profile = Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -ErrorAction Stop
if (-not $profile) { throw 'Wi-Fi network profile was not found.' }
if ($profile.Name -ne $TrustedWifiName) {
    throw "Refusing to change firewall settings: connected Wi-Fi '$($profile.Name)' does not match the trusted Wi-Fi you specified '$TrustedWifiName'."
}

switch ($profile.NetworkCategory.ToString()) {
    'Private' { $firewallProfile = 'Private' }
    'DomainAuthenticated' {
        # DomainAuthenticated is controlled by Windows/domain policy; leave it unchanged.
        $firewallProfile = 'Domain'
        Write-Host 'Wi-Fi is DomainAuthenticated; leaving its profile unchanged and scoping the rule to Domain + LocalSubnet.'
    }
    'Public' {
        # Some PCs enforce Public through Group Policy. Keep that policy intact;
        # the inbound exception is limited to the explicitly trusted SSID,
        # TCP 8443, and LocalSubnet, and the server rechecks that SSID at launch.
        $firewallProfile = 'Public'
        Write-Host "Wi-Fi remains Public by Windows policy. Restricting ASTA access to '$TrustedWifiName' and LocalSubnet only."
    }
    default { throw "Unsupported Wi-Fi category '$($profile.NetworkCategory)'; no firewall rule was created." }
}

$ruleName = 'ASTA Mobile Sync HTTPS (Trusted LAN)'
$legacyRuleName = 'ASTA Mobile Sync HTTPS (Private LAN)'
$legacyRule = Get-NetFirewallRule -DisplayName $legacyRuleName -ErrorAction SilentlyContinue
$rule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if (-not $rule -and $legacyRule) {
    $rule = $legacyRule | Set-NetFirewallRule -NewDisplayName $ruleName -PassThru -ErrorAction Stop
}
if ($rule) {
    Set-NetFirewallRule -DisplayName $ruleName -Enabled True -Profile $firewallProfile -ErrorAction Stop
    Get-NetFirewallRule -DisplayName $ruleName | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -Protocol TCP -LocalPort 8443 -ErrorAction Stop
    Get-NetFirewallRule -DisplayName $ruleName | Get-NetFirewallAddressFilter | Set-NetFirewallAddressFilter -RemoteAddress LocalSubnet -ErrorAction Stop
} else {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8443 -Profile $firewallProfile -RemoteAddress LocalSubnet -ErrorAction Stop | Out-Null
}
$verified = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction Stop
if (-not $verified.Enabled -or $verified.Action -ne 'Allow') { throw 'Windows did not enable the ASTA HTTPS firewall rule.' }
$portFilter = $verified | Get-NetFirewallPortFilter
$addressFilter = $verified | Get-NetFirewallAddressFilter
if ($portFilter.Protocol -ne 'TCP' -or [string]$portFilter.LocalPort -ne '8443') { throw 'ASTA firewall rule must allow only TCP 8443.' }
if ($addressFilter.RemoteAddress -notcontains 'LocalSubnet') { throw 'ASTA firewall rule must be limited to LocalSubnet.' }
$certDir = Join-Path $PSScriptRoot '..\certs'
New-Item -ItemType Directory -Path $certDir -Force | Out-Null
$trustedPath = Join-Path $certDir 'asta-mobile-trusted-wifi.txt'
[System.IO.File]::WriteAllText($trustedPath, $TrustedWifiName, [System.Text.UTF8Encoding]::new($false))
Write-Host "ASTA mobile sync firewall rule is enabled for $firewallProfile networks on TCP 8443 from LocalSubnet only."
