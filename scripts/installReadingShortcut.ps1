# Compatibility entry point for older reading-link workers. No project icons.
param([string]$WorkspacePath, [string]$Name)
$ErrorActionPreference='Stop'
Write-Output 'Per-project desktop shortcuts are retired. Open Active Writing and choose the project from the folder menu.'
