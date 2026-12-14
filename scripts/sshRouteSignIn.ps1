param([Parameter(Mandatory=$true)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$')][string]$Target)
$Host.UI.RawUI.WindowTitle='Aw desktop access - private Aalto sign-in'
Write-Host 'Automatic key-only recovery could not authenticate. You may sign in privately here.'
Write-Host 'No password is saved by this window or sent to the assistant. Closing it is safe.'
& "$env:SystemRoot\System32\OpenSSH\ssh.exe" -tt -oBatchMode=no -oStrictHostKeyChecking=yes -oConnectTimeout=15 -oConnectionAttempts=1 -oNumberOfPasswordPrompts=1 -oPubkeyAuthentication=no '-oPreferredAuthentications=keyboard-interactive,password' $Target 'hostname; klist -s'
Write-Host "SSH exit code: $LASTEXITCODE"
Read-Host 'Press Enter to close'
