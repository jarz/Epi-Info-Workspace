[CmdletBinding()]
param(
    [string]$VsWhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $VsWhere)) {
    throw 'Install Visual Studio with MSBuild and the Test Platform first.'
}
$installations = @(& $VsWhere -products '*' -requires Microsoft.Component.MSBuild -property installationPath)
if ($LASTEXITCODE -ne 0) { throw 'Could not discover Visual Studio installations.' }
$installationPath = $installations | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_ 'MSBuild\Current\Bin\MSBuild.exe')) -and
    (Test-Path -LiteralPath (Join-Path $_ 'Common7\IDE\Extensions\TestPlatform\vstest.console.exe'))
} | Select-Object -First 1
if (-not $installationPath) { throw 'A Visual Studio installation with MSBuild and Test Platform was not found.' }

[pscustomobject]@{
    MSBuild = Join-Path $installationPath 'MSBuild\Current\Bin\MSBuild.exe'
    VSTest = Join-Path $installationPath 'Common7\IDE\Extensions\TestPlatform\vstest.console.exe'
}
