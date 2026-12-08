param(
  [string]$WorkspaceDir = '',
  [switch]$Uninstall,
  [switch]$Rollback,
  [switch]$SkipNpmInstall
)

$ErrorActionPreference = 'Stop'
if ($Uninstall -and $Rollback) { throw 'Choose either -Uninstall or -Rollback.' }
if (-not $WorkspaceDir) {
  $WorkspaceDir = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'deepseek-harness\default-workspace'
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 20 or newer first.' }

$action = 'install'
if ($Uninstall) { $action = 'uninstall' }
if ($Rollback) { $action = 'rollback' }
$options = @()
if ($SkipNpmInstall) { $options += '--skip-npm' }
& node (Join-Path $PSScriptRoot 'install-runtime.mjs') $WorkspaceDir $action @options
exit $LASTEXITCODE
