param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$')][string]$Target)
$ErrorActionPreference='Stop'
$script=Join-Path $PSScriptRoot 'sshRouteSignIn.ps1'
Start-Process powershell.exe -ArgumentList @('-NoProfile','-NoExit','-File',('"'+$script+'"'),'-Target',$Target)
