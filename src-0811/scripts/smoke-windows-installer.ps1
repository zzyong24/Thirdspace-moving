param(
  [Parameter(Mandatory = $true)][string]$InstallerPath
)

$ErrorActionPreference = "Stop"
$installDir = Join-Path $env:RUNNER_TEMP "MeicuoMovingInstall"
$stdout = Join-Path $env:RUNNER_TEMP "moving-package-smoke.stdout.log"
$stderr = Join-Path $env:RUNNER_TEMP "moving-package-smoke.stderr.log"

$installer = Start-Process -FilePath $InstallerPath -ArgumentList @("/S", "/D=$installDir") -Wait -PassThru
if ($installer.ExitCode -ne 0) { throw "NSIS installer failed with exit code $($installer.ExitCode)" }

$appExe = Get-ChildItem -Path $installDir -Filter "*.exe" -File |
  Where-Object { $_.Name -notlike "Uninstall*" } |
  Select-Object -First 1
if (-not $appExe) { throw "Installed application executable was not found" }

$smoke = Start-Process -FilePath $appExe.FullName -ArgumentList "--package-smoke" -Wait -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
$output = (Get-Content $stdout -Raw) + (Get-Content $stderr -Raw)
Write-Output $output
if ($smoke.ExitCode -ne 0) { throw "Installed application smoke failed with exit code $($smoke.ExitCode)" }
if ($output -notmatch "MOVING_PACKAGE_SMOKE_V1" -or $output -notmatch '"ok":true') { throw "Package smoke receipt is incomplete" }

$uninstaller = Get-ChildItem -Path $installDir -Filter "Uninstall*.exe" -File | Select-Object -First 1
if ($uninstaller) {
  $uninstall = Start-Process -FilePath $uninstaller.FullName -ArgumentList "/S" -Wait -PassThru
  if ($uninstall.ExitCode -ne 0) { throw "Uninstaller failed with exit code $($uninstall.ExitCode)" }
}
