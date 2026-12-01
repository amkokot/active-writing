param([Parameter(Mandatory=$true)][string]$WorkspacePath,[switch]$PrepareOnly)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $WorkspacePath).Path
$file=Join-Path $root '.paperfocus/device-sync/auto/shared-reading-pool.json'
if(!(Test-Path -LiteralPath $file)){throw 'Prepare the exact existing reading scopes first.'}
$runtime=(Get-Command node).Source
$quote={param([string]$v) "'"+$v.Replace("'","''")+"'"}
$tool=Join-Path $PSScriptRoot 'awSyncPool.ts'
$log=Join-Path $root '.paperfocus/device-sync/auto/shared-reading-pool.log'
$command='& '+(& $quote $runtime)+' '+(& $quote $tool)+' --workspace '+(& $quote $root)+' --scopes '+(& $quote $file)+' > '+(& $quote $log)+' 2>&1; exit $LASTEXITCODE'
$encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
$launcher=Join-Path $PSScriptRoot 'runSyncHidden.vbs'
$ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$wscript=Join-Path $env:SystemRoot 'System32/wscript.exe'
$action=New-ScheduledTaskAction -Execute $wscript -Argument "//B //Nologo `"$launcher`" `"$ps`" $encoded `"$root`"" -WorkingDirectory $root
$triggers=@((New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 3)))
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
$settings.DisallowStartIfOnBatteries=$false
$settings.Enabled=-not $PrepareOnly
$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$existing=Get-ScheduledTask -TaskName 'Aw fast reading pool' -ErrorAction SilentlyContinue
if($existing){
  # Keep the existing task's principal, triggers and permissions. Root-folder
  # create rights can be more restrictive than updating this owned launcher.
  Set-ScheduledTask -TaskName 'Aw fast reading pool' -Action $action | Select-Object TaskName,State
  if($PrepareOnly){Disable-ScheduledTask -TaskName 'Aw fast reading pool' | Out-Null}
  else{Enable-ScheduledTask -TaskName 'Aw fast reading pool' | Out-Null;Start-ScheduledTask -TaskName 'Aw fast reading pool'}
}else{
  if(Get-ScheduledTask -TaskName 'Aw shared reading pool' -ErrorAction SilentlyContinue){throw 'Shared reading task already exists; preserve and inspect it.'}
  Register-ScheduledTask -TaskName 'Aw shared reading pool' -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description 'One low-priority reader for existing Aw pairs; preserves each text and notebook lane. No research execution.' | Select-Object TaskName,State
  if(!$PrepareOnly){Start-ScheduledTask -TaskName 'Aw shared reading pool'}
}
