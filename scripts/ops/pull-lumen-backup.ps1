param(
  [string]$HostName = 'tencent_a',
  [string]$SshConfig = "$env:USERPROFILE\.ssh\config",
  [string]$Destination = "$env:LOCALAPPDATA\lumen\vps-backups",
  [string]$PublicBase = 'https://kuwaaa3984.cloud/lumen'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
# This directory holds production data and signing keys. Restrict before downloading.
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $Destination /inheritance:r /grant:r "${identity}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Cannot protect backup directory' }
$findings = New-Object System.Collections.Generic.List[string]
$checks = [ordered]@{ checkedAt = [DateTime]::UtcNow.ToString('o') }
try {
  $remoteName = & ssh.exe -F $SshConfig -o BatchMode=yes -o ConnectTimeout=10 $HostName 'readlink /opt/lumen/backups/scheduled/latest.tar.gz'
  if ($LASTEXITCODE -ne 0 -or $remoteName -notmatch '^lumen-\d{8}T\d{12}Z\.tar\.gz$') { throw 'Cannot discover a completed backup' }
  $target = Join-Path $Destination $remoteName
  if (-not (Test-Path -LiteralPath $target)) {
    $partial = "$target.partial"
    & scp.exe -F $SshConfig -o BatchMode=yes -o ConnectTimeout=10 "${HostName}:/opt/lumen/backups/scheduled/$remoteName" $partial
    if ($LASTEXITCODE -ne 0) { throw 'Backup download failed' }
    $remoteHashLine = & ssh.exe -F $SshConfig -o BatchMode=yes -o ConnectTimeout=10 $HostName "sha256sum /opt/lumen/backups/scheduled/$remoteName"
    if ($LASTEXITCODE -ne 0) { throw 'Cannot verify remote checksum' }
    $remoteHash = ($remoteHashLine -split '\s+')[0]
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ine $remoteHash) { throw 'Backup checksum mismatch' }
    Move-Item -LiteralPath $partial -Destination $target
  }
  $checks.backup = $remoteName
  $checks.backupAgeMinutes = [math]::Round(([DateTime]::UtcNow - (Get-Item -LiteralPath $target).LastWriteTimeUtc).TotalMinutes, 1)
  # Use the archive name's UTC creation time; SCP may assign a fresh local mtime.
  $created = [DateTime]::ParseExact($remoteName.Substring(6, 22), "yyyyMMdd'T'HHmmssffffff'Z'", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal).ToUniversalTime()
  $checks.backupAgeMinutes = [math]::Round(([DateTime]::UtcNow - $created).TotalMinutes, 1)
  if ($checks.backupAgeMinutes -gt 120) { throw 'Latest server backup is older than two hours' }
  Get-ChildItem -LiteralPath $Destination -File | Where-Object Name -Match '^lumen-\d{8}T\d{12}Z\.tar\.gz$' | Sort-Object Name -Descending | Select-Object -Skip 168 | Remove-Item -Force
} catch { $findings.Add($_.Exception.Message) }

try {
  $timer = [Diagnostics.Stopwatch]::StartNew()
  $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri "$PublicBase/api/health"
  if ($response.StatusCode -ne 200 -or -not ($response.Content | ConvertFrom-Json).ok) { throw 'Public HTTP health failed' }
  $checks.publicHealthMs = $timer.ElapsedMilliseconds
} catch { $findings.Add('Public HTTPS health failed') }

try {
  $headers = @('Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==')
  $curlArguments = @('-sS', '--max-time', '15', '-o', 'NUL', '-w', '%{http_code}')
  foreach ($header in $headers) { $curlArguments += @('-H', $header) }
  $code = & curl.exe @curlArguments "$PublicBase/ws"
  if ($LASTEXITCODE -ne 0 -or $code -ne '401') { throw 'WebSocket entry failed' }
  $checks.unauthenticatedWsStatus = [int]$code
} catch { $findings.Add('Public WebSocket entry failed') }

try {
  $tlsHostname = ([uri]$PublicBase).Host
  $tcp = New-Object Net.Sockets.TcpClient
  try {
    $connection = $tcp.ConnectAsync($tlsHostname, 443)
    if (-not $connection.Wait(15000)) { throw 'TLS connection timed out' }
    $tls = New-Object Net.Security.SslStream($tcp.GetStream(), $false)
    try {
      $tls.ReadTimeout = 15000
      $tls.WriteTimeout = 15000
      $tls.AuthenticateAsClient($tlsHostname)
      $certificate = New-Object Security.Cryptography.X509Certificates.X509Certificate2($tls.RemoteCertificate)
      $checks.certificateDaysRemaining = [math]::Floor(($certificate.NotAfter.ToUniversalTime() - [DateTime]::UtcNow).TotalDays)
      if ($checks.certificateDaysRemaining -lt 30) { throw 'Certificate expires within 30 days' }
    } finally { $tls.Dispose() }
  } finally { $tcp.Dispose() }
} catch { $findings.Add('Public TLS certificate check failed or expires within 30 days') }

$checks.ok = $findings.Count -eq 0
$checks.findings = @($findings.ToArray())
$json = $checks | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText((Join-Path $Destination 'health.json'), $json, [Text.UTF8Encoding]::new($false))
Write-Output $json
if ($findings.Count -gt 0) { exit 1 }
