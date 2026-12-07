[CmdletBinding()]
param(
    [string]$Root,
    [string]$NuGet,
    [string]$OutputDirectory,
    # Optional overrides so a separate Web Survey worktree can be tested without writing to shared artifacts.
    [string]$WebSurveyDirectory,
    [string]$BinaryDirectory,
    [string]$VisualStudioInstallation
)

$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Path $PSScriptRoot -Parent
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = Split-Path -Path $workspace -Parent }
if ([string]::IsNullOrWhiteSpace($NuGet)) { $NuGet = Join-Path $workspace 'scratch\nuget.exe' }
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) { $OutputDirectory = Join-Path $workspace 'artifacts\tests\WebSurvey' }

$platformArguments = @{}
if ($PSBoundParameters.ContainsKey('VisualStudioInstallation')) {
    $platformArguments.InstallationPath = $VisualStudioInstallation
}
$testPlatform = & (Join-Path $PSScriptRoot 'Get-WebTestPlatform.ps1') @platformArguments
$msbuild = $testPlatform.MSBuild
$testRunner = $testPlatform.VSTest
if (-not (Test-Path $msbuild)) { throw "Visual Studio MSBuild was not found: $msbuild" }
if (-not (Test-Path $testRunner)) { throw "VSTest console was not found: $testRunner" }
if (-not (Test-Path $NuGet)) { throw "NuGet CLI is missing: $NuGet. Run eng\Initialize-Build.ps1 first." }
& (Join-Path $PSScriptRoot 'Test-LegacyFrameworkReferences.ps1')

if ([string]::IsNullOrWhiteSpace($WebSurveyDirectory)) { $WebSurveyDirectory = Join-Path $Root 'Epi-Info-Web-Survey' }
if ([string]::IsNullOrWhiteSpace($BinaryDirectory)) { $BinaryDirectory = Join-Path $workspace 'artifacts\bin\WebSurveyTests\Release' }
$webSurveyDirectory = $WebSurveyDirectory
$solution = Join-Path $webSurveyDirectory 'Epi Info Web Survey.sln'
$project = Join-Path $webSurveyDirectory 'Epi.Web.Test\Epi.Web.Test.csproj'
$packageDirectory = Join-Path $webSurveyDirectory 'packages'
# MSBuild OutDir must end with a directory separator.
$binaryDirectory = $BinaryDirectory.TrimEnd('\', '/') + '\'
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmssfff'
# Every discovered test must run; a drop in this count means tests were silently lost.
# 60 controller/model tests + 2 source-table mapping tests + 27 display-mode tests
# + 20 static layout asset tests
# + 39 key-material/admin-key/key-rotation tests + 10 WCF service-authentication tests.
$expectedTotal = 160

foreach ($path in @($solution, $project)) {
    if (-not (Test-Path $path)) { throw "Required Web Survey test input does not exist: $path" }
}
$packageLayout = & (Join-Path $PSScriptRoot 'Get-WebTestPackageLayout.ps1') -Project $project -PackageDirectory $packageDirectory -BinaryDirectory $binaryDirectory
$adapterPath = $packageLayout.AdapterPath

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$solutionRestoreLog = Join-Path $OutputDirectory "websurvey-solution-restore-$timestamp.log"
$testRestoreLog = Join-Path $OutputDirectory "websurvey-tests-restore-$timestamp.log"
$buildLog = Join-Path $OutputDirectory "websurvey-tests-build-$timestamp.log"
$buildConsoleLog = Join-Path $OutputDirectory "websurvey-tests-build-console-$timestamp.log"
$testLog = Join-Path $OutputDirectory "websurvey-tests-vstest-$timestamp.log"
$trx = Join-Path $OutputDirectory "websurvey-tests-$timestamp.trx"
$resultPath = Join-Path $OutputDirectory "websurvey-tests-result-$timestamp.json"

Write-Output '=== Restoring Web Survey solution packages ==='
& $NuGet restore $solution -NonInteractive -MSBuildPath (Split-Path $msbuild -Parent) -Source 'https://api.nuget.org/v3/index.json' -Verbosity quiet *> $solutionRestoreLog
if ($LASTEXITCODE -ne 0) { throw "Web Survey solution package restore failed. See $solutionRestoreLog" }

Write-Output '=== Restoring Web Survey test packages ==='
if ($packageLayout.PackageReference) {
    & $NuGet restore $packageLayout.RestorePath -NonInteractive -MSBuildPath (Split-Path $msbuild -Parent) -SolutionDirectory (Resolve-Path -LiteralPath $webSurveyDirectory).ProviderPath -Source 'https://api.nuget.org/v3/index.json' -Verbosity quiet *> $testRestoreLog
} else {
    & $NuGet restore $packageLayout.RestorePath -NonInteractive -PackagesDirectory $packageDirectory -Source 'https://api.nuget.org/v3/index.json' -Verbosity quiet *> $testRestoreLog
}
if ($LASTEXITCODE -ne 0) { throw "Web Survey test package restore failed. See $testRestoreLog" }

Write-Output '=== Building Epi.Web.Test (Release, AnyCPU) ==='
New-Item -ItemType Directory -Path $binaryDirectory -Force | Out-Null
$frameworkTargets = Join-Path $PSScriptRoot 'LegacyFrameworkReferences.targets'
& $msbuild $project /nologo /m:2 /nr:false /t:Rebuild /p:Configuration=Release /p:Platform=AnyCPU "/p:OutDir=$binaryDirectory" /p:RestorePackages=false /p:Disable_CopyWebApplication=true "/p:CustomAfterMicrosoftCommonTargets=$frameworkTargets" /v:minimal "/flp:logfile=$buildLog;verbosity=normal" *> $buildConsoleLog
if ($LASTEXITCODE -ne 0) { throw "Web Survey test build failed. See $buildLog and $buildConsoleLog" }
if (-not (Test-Path -LiteralPath (Join-Path $adapterPath 'NUnit3.TestAdapter.dll') -PathType Leaf)) { throw "NUnit adapter not found: $adapterPath" }

$assembly = Join-Path $binaryDirectory 'Epi.Web.Test.dll'
if (-not (Test-Path $assembly)) { throw "Test assembly was not produced: $assembly" }

# Not run here; each needs infrastructure this unit-test stage deliberately avoids.
$excludedTests = @(
    'Epi.Web.SurveyManager.Test (separate project): uses EntitySurveyInfoDao against a SQL database.',
    'HomeController POST Index (Begin Survey) and SurveyController GET/POST success paths: create or save responses through the survey service/repository (WCF) and execute check code over a live response hierarchy.',
    'Built-in MVC "Mobile" display mode under a browser-override cookie: needs ASP.NET browser-capability detection from a hosted AppDomain (custom Android/Opera Mobi/iPad modes are covered through DisplayModeConfig).',
    'Razor rendering, the real view engine, and browser runtime of layouts (script execution, CDN loads, CSS url() images): need an IIS-hosted application with a root Web.config and WCF/database services; layout assets are checked statically only.',
    'FinalController POST Index and email notification: send through the survey service and SMTP.'
)

Write-Output '=== Running Web Survey unit tests ==='
$previousErrorActionPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & $testRunner $assembly "/TestAdapterPath:$adapterPath" "/Logger:trx;LogFileName=$trx" *> $testLog
    $testExitCode = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $previousErrorActionPreference
}
if (-not (Test-Path $trx)) { throw "VSTest did not write the TRX result. See $testLog" }

[xml]$testResults = Get-Content -LiteralPath $trx -Raw
$counters = $testResults.SelectSingleNode("//*[local-name()='Counters']")
if (-not $counters) { throw "VSTest TRX has no test counters: $trx" }

$total = [int]$counters.GetAttribute('total')
$executed = [int]$counters.GetAttribute('executed')
$passed = [int]$counters.GetAttribute('passed')
$failed = [int]$counters.GetAttribute('failed')
$status = if ($testExitCode -eq 0 -and $total -gt 0 -and $total -eq $expectedTotal -and $executed -eq $total -and $passed -eq $total -and $failed -eq 0) { 'Passed' } else { 'Failed' }

$result = [pscustomobject]@{
    TestProject = 'Epi-Info-Web-Survey/Epi.Web.Test'
    Configuration = 'Release'
    Platform = 'AnyCPU'
    TestFramework = 'NUnit 5.0.0 / NUnit3TestAdapter 6.3.1 / VSTest (Build Tools)'
    ExpectedTotal = $expectedTotal
    Total = $total
    Executed = $executed
    Passed = $passed
    Failed = $failed
    VSTestExitCode = $testExitCode
    Status = $status
    ExcludedTests = $excludedTests
    TRX = $trx
    RestoreLogs = @($solutionRestoreLog, $testRestoreLog)
    BuildLog = $buildLog
    VSTestLog = $testLog
}
$result | ConvertTo-Json | Set-Content -LiteralPath $resultPath

$result | Format-List TestProject, Configuration, Platform, ExpectedTotal, Total, Executed, Passed, Failed, VSTestExitCode, Status, TRX
if ($total -eq 0) { throw "VSTest discovered no Web Survey tests. See $testLog" }
if ($status -ne 'Passed') { throw "Web Survey unit tests failed. See $testLog and $trx" }
