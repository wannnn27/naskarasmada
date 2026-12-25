param([ValidateSet('init','start','stop','status','test','probe','uat','restart')][string]$Action='status')
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$root=Join-Path $env:LOCALAPPDATA 'SIPENA\Staging'
$pg='C:\Program Files\PostgreSQL\18\bin'
$ssl='C:\Program Files\Git\usr\bin\openssl.exe'
$env:SIPENA_STAGE=$root
function Confirm-StageCommand {if($LASTEXITCODE -ne 0){throw "Tahap staging gagal ($LASTEXITCODE)"}}
if($Action -eq 'init'){
  if(Test-Path -LiteralPath $root){throw 'Direktori staging sudah ada. Gunakan start.'}
  foreach($exe in @("$pg\pg_ctl.exe",$ssl,"$env:LOCALAPPDATA\SIPENA\LibreOffice-26.8.3\program\soffice.com")){
    if(!(Test-Path -LiteralPath $exe)){throw "Tidak ditemukan $exe"}
  }
  New-Item -ItemType Directory $root | Out-Null
  $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  icacls.exe $root /inheritance:r /grant:r "*$($sid):(OI)(CI)F" | Out-Null
  Confirm-StageCommand
  node ops/stage.mjs init
  Confirm-StageCommand
  & $ssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout "$root\key.pem" -out "$root\cert.pem" -quiet
  Confirm-StageCommand
  & "$pg\initdb.exe" -D "$root\db" -U sipena_stage --pwfile="$root\pgpass" -A scram-sha-256 -E UTF8 --locale=C | Out-Null
  Confirm-StageCommand
  Add-Content -Path "$root\db\postgresql.conf" -Value "listen_addresses='127.0.0.1'`nport=56484" -Encoding ascii
}
if($Action -in 'stop','restart'){
  if(Test-Path "$root\gateway.pid"){
    Set-Content "$root\stop" 'stop'
    for($i=0;$i -lt 20 -and (Test-Path "$root\gateway.pid");$i++){Start-Sleep -Milliseconds 500}
    if(Test-Path "$root\gateway.pid"){throw 'Gateway masih aktif, periksa gateway.log'}
  }
  if($Action -eq 'stop'){
    if(Test-Path "$root\db\postmaster.pid"){
      & "$pg\pg_ctl.exe" stop -D "$root\db" -m fast
      Confirm-StageCommand
    }
    return
  }
}
if($Action -in 'init','start','restart'){
  if(Test-Path "$root\gateway.pid"){throw 'Periksa status gateway sebelum menjalankan ulang'}
  if(!(Test-Path "$root\db\postmaster.pid")){
    & "$pg\pg_ctl.exe" start -D "$root\db" -l "$root\postgres.log" -w
    Confirm-StageCommand
  }
  node ops/stage.mjs prepare
  Confirm-StageCommand
  $server=Start-Process -WindowStyle Hidden -FilePath (Get-Command node.exe).Source -ArgumentList 'ops/gateway.mjs' -WorkingDirectory (Get-Location).Path -PassThru -RedirectStandardOutput "$root\gateway.log" -RedirectStandardError "$root\error.log"
  for($i=0;$i -lt 45;$i++){
    if($server.HasExited){throw 'Gateway gagal. Periksa error.log'}
    if(Test-Path "$root\gateway.pid"){break} # Tunggu readiness
    Start-Sleep -Seconds 1
  }
}
if($Action -eq 'uat'){node ops/uat.mjs}
elseif($Action -eq 'test'){node ops/load.mjs}
else {node ops/probe.mjs}
Confirm-StageCommand
