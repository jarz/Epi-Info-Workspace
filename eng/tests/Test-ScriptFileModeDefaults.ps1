[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$eng = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $eng -Parent
$root = Join-Path $workspace ("artifacts\tests\FileMode_" + [guid]::NewGuid().ToString('N'))
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$created = $false

function Invoke-FileMode {
    param([string]$Script, [string[]]$ScriptArguments = @())
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $lines = @(& $powershell -NoProfile -NonInteractive -File $Script @ScriptArguments 2>&1)
        $code = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previous
    }
    return [pscustomobject]@{ ExitCode = $code; Output = ($lines | Out-String -Width 4096) }
}

function Assert-FailureContains {
    param($Result, [string]$Expected)
    if ($Result.ExitCode -eq 0 -or -not (($Result.Output -replace '\s', '').Contains(($Expected -replace '\s', '')))) {
        throw "Expected failure containing '$Expected'; exit $($Result.ExitCode): $($Result.Output)"
    }
}

try {
    New-Item -ItemType Directory -Path $root | Out-Null
    $created = $true
    $mirror = Join-Path $root 'workspace'
    $mirrorEng = Join-Path $mirror 'eng'
    New-Item -ItemType Directory -Path $mirrorEng -Force | Out-Null
    foreach ($name in @('Invoke-Build.ps1', 'Get-Inventory.ps1', 'Get-WebSurveyAssetInventory.ps1', 'Test-WebEnterViewPackage.ps1', 'Test-LegacyFrameworkReferences.ps1', 'LegacyFrameworkReferenceVersion.props')) {
        Copy-Item -LiteralPath (Join-Path $eng $name) -Destination (Join-Path $mirrorEng $name)
    }

    $inventory = Join-Path $mirrorEng 'Get-Inventory.ps1'
    $result = Invoke-FileMode $inventory
    $inventoryDir = Join-Path $mirror 'artifacts\inventory'
    if ($result.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $inventoryDir 'repositories.csv'))) {
        throw "Default inventory failed: $($result.Output)"
    }
    $customRoot = Join-Path $root 'custom-root'
    $customOutput = Join-Path $root 'custom-inventory'
    New-Item -ItemType Directory -Path $customRoot | Out-Null
    $result = Invoke-FileMode $inventory @('-Root', $customRoot, '-OutputDirectory', $customOutput)
    if ($result.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $customOutput 'repositories.csv'))) {
        throw "Overridden inventory failed: $($result.Output)"
    }
    $missingRoot = Join-Path $root 'missing-custom-root'
    $result = Invoke-FileMode $inventory @('-Root', $missingRoot, '-OutputDirectory', $customOutput)
    Assert-FailureContains $result $missingRoot
    Write-Output 'PASS: inventory file mode uses default and overridden paths'

    $build = Join-Path $mirrorEng 'Invoke-Build.ps1'
    $result = Invoke-FileMode $build @('-Repository', 'Desktop')
    Assert-FailureContains $result (Join-Path $mirror 'scratch\nuget.exe')
    $customNuget = Join-Path $root 'missing-custom-nuget.exe'
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-NuGet', $customNuget)
    Assert-FailureContains $result $customNuget
    $customMsbuild = Join-Path $root 'missing-custom-msbuild.exe'
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-MSBuild', $customMsbuild)
    Assert-FailureContains $result $customMsbuild
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-SkipRestore')
    Assert-FailureContains $result 'Run eng\Initialize-Build.ps1 first'
    [xml]$versionDocument = Get-Content -LiteralPath (Join-Path $mirrorEng 'LegacyFrameworkReferenceVersion.props') -Raw
    $version = [string]$versionDocument.Project.PropertyGroup.LegacyFrameworkReferenceVersion
    foreach ($framework in @('net40', 'net45', 'net451', 'net452', 'net46', 'net461')) {
        $target = Join-Path $mirror "scratch\framework-packages\microsoft.netframework.referenceassemblies.$framework\$version\build\Microsoft.NETFramework.ReferenceAssemblies.$framework.targets"
        New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force | Out-Null
        [IO.File]::WriteAllText($target, '')
    }
    Remove-Item -LiteralPath $target
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-SkipRestore')
    Assert-FailureContains $result 'Microsoft.NETFramework.ReferenceAssemblies.net461.targets'
    [IO.File]::WriteAllText($target, '')
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-SkipRestore')
    Assert-FailureContains $result (Join-Path $root 'Epi-Info-Community-Edition\Epi Info 7.sln')
    if (-not (Test-Path -LiteralPath (Join-Path $mirror 'artifacts\build') -PathType Container)) {
        throw 'Default build output directory was not created.'
    }
    $customBuildOutput = Join-Path $root 'custom-build'
    $result = Invoke-FileMode $build @('-Repository', 'Desktop', '-SkipRestore', '-Root', $customRoot, '-OutputDirectory', $customBuildOutput)
    Assert-FailureContains $result (Join-Path $customRoot 'Epi-Info-Community-Edition\Epi Info 7.sln')
    if (-not (Test-Path -LiteralPath $customBuildOutput -PathType Container)) {
        throw 'Overridden build output directory was not created.'
    }
    & $build -Repository @() -SkipRestore | Out-Null
    Write-Output 'PASS: build file mode uses default and overridden paths'

    $survey = Join-Path $root 'Epi-Info-Web-Survey'
    $customSurvey = Join-Path $root 'custom-web-survey'
    foreach ($fixture in @(@($survey, 'test.png'), @($customSurvey, 'override.png'))) {
        $content = Join-Path $fixture[0] 'Epi.Web\Content'
        New-Item -ItemType Directory -Path $content -Force | Out-Null
        [IO.File]::WriteAllText((Join-Path $content $fixture[1]), 'synthetic')
        [IO.File]::WriteAllText((Join-Path $fixture[0] 'Epi.Web\Epi.Web.csproj'), "<Project><ItemGroup><Content Include=`"Content\$($fixture[1])`" /></ItemGroup></Project>")
        & git -C $fixture[0] init -q
        if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the synthetic asset repository.' }
        & git -C $fixture[0] add -- Epi.Web
        if ($LASTEXITCODE -ne 0) { throw 'Could not stage synthetic assets.' }
    }
    $assetScript = Join-Path $mirrorEng 'Get-WebSurveyAssetInventory.ps1'
    $result = Invoke-FileMode $assetScript
    if ($result.ExitCode -ne 0 -or -not $result.Output.Contains('test.png')) {
        throw "Default Web Survey asset inventory failed: $($result.Output)"
    }
    $result = Invoke-FileMode $assetScript @('-Repository', $customSurvey)
    if ($result.ExitCode -ne 0 -or -not $result.Output.Contains('override.png')) {
        throw "Overridden Web Survey asset inventory failed: $($result.Output)"
    }
    Write-Output 'PASS: asset inventory file mode uses default and overridden repository paths'

    $packageScript = Join-Path $mirrorEng 'Test-WebEnterViewPackage.ps1'
    $result = Invoke-FileMode $packageScript
    Assert-FailureContains $result (Join-Path $root 'Epi-Info-Web-Enter')
    $customWebEnter = Join-Path $root 'missing-custom-web-enter'
    $result = Invoke-FileMode $packageScript @('-WebEnterDirectory', $customWebEnter)
    Assert-FailureContains $result $customWebEnter
    Write-Output 'PASS: Web Enter package gate file mode uses default and overridden repository paths'
}
finally {
    if ($created -and (Test-Path -LiteralPath $root)) { Remove-Item -LiteralPath $root -Recurse -Force }
}
