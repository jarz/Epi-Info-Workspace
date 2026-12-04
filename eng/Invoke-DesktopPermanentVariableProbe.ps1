[CmdletBinding()]
param(
    [string]$Root,
    [string]$DesktopTestBinDirectory
)

$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Path $PSScriptRoot -Parent
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = Split-Path -Path $workspace -Parent }
if ([string]::IsNullOrWhiteSpace($DesktopTestBinDirectory)) {
    $DesktopTestBinDirectory = Join-Path $workspace 'artifacts\bin\DesktopTests\Release'
}

$support = Join-Path $Root 'Epi-Info-Community-Edition\Epi.UnitTests\CheckCode\CheckCodeTestSupport.cs'
$source = Join-Path $PSScriptRoot 'probes\DesktopPermanentVariables\Program.cs'
foreach ($path in @($support, $source)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Required probe source is missing: $path" }
}
foreach ($name in @('Epi.Core.dll', 'Epi.Core.EnterInterpreter.dll', 'EpiInfo.Plugin.dll', 'GoldParserEngine.dll')) {
    if (-not (Test-Path -LiteralPath (Join-Path $DesktopTestBinDirectory $name) -PathType Leaf)) {
        throw "Desktop test output is missing $name. Build Epi.UnitTests first."
    }
}

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path -LiteralPath $vswhere)) { throw 'Visual Studio MSBuild discovery is unavailable.' }
$installationPath = & $vswhere -latest -products '*' -requires Microsoft.Component.MSBuild -property installationPath
if ($LASTEXITCODE -ne 0 -or -not $installationPath) { throw 'Visual Studio MSBuild was not found.' }
$csc = Join-Path $installationPath 'MSBuild\Current\Bin\Roslyn\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw "Roslyn compiler was not found: $csc" }
$referenceDirectory = "${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8"
$frameworkAssemblies = @('mscorlib.dll', 'System.dll', 'System.Core.dll', 'System.Data.dll',
    'System.Data.DataSetExtensions.dll', 'System.Xml.dll', 'System.Device.dll')
foreach ($name in $frameworkAssemblies) {
    if (-not (Test-Path -LiteralPath (Join-Path $referenceDirectory $name) -PathType Leaf)) {
        throw ".NET Framework 4.8 reference assembly is missing: $name"
    }
}

$stage = Join-Path ([IO.Path]::GetTempPath()) ('epiinfo-permanent-probe-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $stage) { throw "Refusing to reuse an existing probe directory: $stage" }
New-Item -ItemType Directory -Path $stage | Out-Null
$stagedFiles = New-Object System.Collections.Generic.List[string]
$exe = Join-Path $stage 'Probe.exe'
$config = Join-Path $stage 'synthetic-config.xml'
try {
    foreach ($file in Get-ChildItem -LiteralPath $DesktopTestBinDirectory -Filter '*.dll' -File) {
        $target = Join-Path $stage $file.Name
        $stagedFiles.Add($target)
        Copy-Item -LiteralPath $file.FullName -Destination $target
    }
    $references = @($frameworkAssemblies | ForEach-Object { '/reference:' + (Join-Path $referenceDirectory $_) })
    $references += @('GoldParserEngine.dll', 'EpiInfo.Plugin.dll', 'Epi.Core.dll', 'Epi.Core.EnterInterpreter.dll') |
        ForEach-Object { '/reference:' + (Join-Path $stage $_) }
    & $csc /nologo /noconfig /nostdlib+ /target:exe /platform:x86 /optimize+ /langversion:7.3 "/out:$exe" @references $source $support
    if ($LASTEXITCODE -ne 0) { throw "Permanent-variable probe compilation failed: $LASTEXITCODE" }

    & $exe
    if ($LASTEXITCODE -ne 0) { throw "Permanent-variable probe failed: $LASTEXITCODE" }
}
finally {
    foreach ($path in @($stagedFiles) + @($exe, $config)) {
        if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path -Force }
    }
    [IO.Directory]::Delete($stage, $false)
}
