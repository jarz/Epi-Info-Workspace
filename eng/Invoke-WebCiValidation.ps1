[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('SurveyApi', 'WebSurvey', 'WebEnter')]
    [string]$Product,

    [ValidateRange(1024, 65535)]
    [int]$HttpsPort = 44500
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop' -or
    $env:GITHUB_ACTIONS -ne 'true' -or
    $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:RUNNER_OS -ne 'Windows') {
    throw 'CI validation requires Windows PowerShell on a GitHub-hosted Windows runner.'
}

$workspace = Split-Path $PSScriptRoot -Parent
$root = Split-Path $workspace -Parent
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path -LiteralPath $vswhere)) { throw 'Visual Studio Installer was not found.' }
$vs = & $vswhere -latest -products '*' -property installationPath
if ($LASTEXITCODE -ne 0 -or -not $vs) { throw 'Visual Studio was not found.' }
$testPlatform = & (Join-Path $PSScriptRoot 'Get-WebTestPlatform.ps1')
$sqlPackage = Join-Path $vs 'Common7\IDE\Extensions\Microsoft\SQLDB\DAC\SqlPackage.exe'
$inputs = @(
    $testPlatform.MSBuild,
    $testPlatform.VSTest,
    (Join-Path $vs 'MSBuild\Current\Bin\Roslyn\csc.exe'),
    (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8\mscorlib.dll'),
    $sqlPackage,
    'C:\Program Files\IIS Express\iisexpress.exe',
    'C:\Program Files\IIS Express\config\templates\PersonalWebServer\applicationhost.config',
    (Join-Path $root 'Epi-Info-Survey-API\Epi.Web.SurveyAPI.sln'),
    (Join-Path $root 'Epi-Info-Database-Web\EpiInfo.Database.EIWeb\EpiInfo.Database.EIWeb.sln')
)
if ($Product -eq 'WebSurvey') {
    $inputs += Join-Path $root 'Epi-Info-Web-Survey\Epi Info Web Survey.sln'
} elseif ($Product -eq 'WebEnter') {
    $inputs += Join-Path $root 'Epi-Info-Web-Enter\Epi Info Web Enter.sln'
}
foreach ($path in $inputs) {
    if (-not (Test-Path -LiteralPath $path)) { throw "Required CI input not found: $path" }
}

$localDb = Get-Command SqlLocalDB.exe -ErrorAction SilentlyContinue
if (-not $localDb) {
    $sqlRoot = Join-Path $env:ProgramFiles 'Microsoft SQL Server'
    $candidate = Get-ChildItem -LiteralPath $sqlRoot -Directory -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending |
        ForEach-Object { Join-Path $_.FullName 'Tools\Binn\SqlLocalDB.exe' } |
        Where-Object { Test-Path -LiteralPath $_ } |
        Select-Object -First 1
    if (-not $candidate) { throw 'SQL Server LocalDB was not found.' }
    $env:PATH = (Split-Path $candidate -Parent) + [IO.Path]::PathSeparator + $env:PATH
    $localDb = Get-Command SqlLocalDB.exe
}
Write-Output '=== Checking CI prerequisites ==='
$localDbVersions = @(& $localDb.Source versions)
if ($LASTEXITCODE -ne 0 -or -not (($localDbVersions -join '').Trim())) {
    throw 'SQL Server LocalDB could not report installed versions.'
}
$localDbVersions | ForEach-Object { Write-Output $_ }
& $sqlPackage /Version
if ($LASTEXITCODE -ne 0) { throw 'SqlPackage could not report its version.' }
& $testPlatform.MSBuild /version /nologo
if ($LASTEXITCODE -ne 0) { throw 'MSBuild could not report its version.' }
if ($Product -in @('SurveyApi', 'WebSurvey', 'WebEnter')) {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $node -or -not $npm) { throw 'Node.js and npm are required for browser validation.' }
    $nodeVersion = & $node.Source --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 20) {
        throw 'Node.js 20 or later is required for browser validation.'
    }
    $edgePaths = @(
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
        (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
    )
    if (-not @($edgePaths | Where-Object { Test-Path -LiteralPath $_ }).Count) {
        throw 'Microsoft Edge is required for browser validation.'
    }
    Write-Output "Node.js $nodeVersion and Microsoft Edge are available."
}

& (Join-Path $PSScriptRoot 'Initialize-Build.ps1')
& (Join-Path $PSScriptRoot 'tests\Test-WebTestPlatformDiscovery.ps1')
& (Join-Path $PSScriptRoot 'tests\Test-WebTestPackageLayout.ps1')
& (Join-Path $PSScriptRoot 'tests\Test-GitHubHostedWebValidation.ps1')
$repositories = @('SurveyApi', 'Database')
if ($Product -ne 'SurveyApi') { $repositories += $Product }
& (Join-Path $PSScriptRoot 'Invoke-Build.ps1') -Repository $repositories -Configuration Release -Rebuild

if ($Product -in @('SurveyApi', 'WebSurvey', 'WebEnter')) {
    Push-Location (Join-Path $PSScriptRoot 'browser-tests')
    try {
        try {
            $ErrorActionPreference = 'Continue'
            & $npm.Source ci --ignore-scripts
            $npmExitCode = $LASTEXITCODE
        }
        finally { $ErrorActionPreference = 'Stop' }
        if ($npmExitCode -ne 0) { throw "Browser dependency installation failed ($npmExitCode)." }
    }
    finally { Pop-Location }
}

if ($Product -eq 'SurveyApi') {
    & (Join-Path $PSScriptRoot 'tests\Test-SurveyApiDatabaseCleanup.ps1')
} elseif ($Product -eq 'WebSurvey') {
    & (Join-Path $PSScriptRoot 'Invoke-WebSurveyTestBaseline.ps1')
    & $node.Source (Join-Path $PSScriptRoot 'browser-tests\web-survey-mobile-smoke.js')
    if ($LASTEXITCODE -ne 0) { throw "Web Survey offline mobile smoke failed ($LASTEXITCODE)." }
    & $node.Source (Join-Path $PSScriptRoot 'browser-tests\web-survey-c3-smoke.js')
    if ($LASTEXITCODE -ne 0) { throw "Web Survey offline C3 smoke failed ($LASTEXITCODE)." }
} else {
    & (Join-Path $PSScriptRoot 'Invoke-WebEnterTestBaseline.ps1')
    $publishedWebEnter = & (Join-Path $PSScriptRoot 'Test-WebEnterViewPackage.ps1') -IncludeWcf
    $publishedWebEnterWcf = Join-Path (Split-Path $publishedWebEnter -Parent) 'Epi.Web.WCF.SurveyHost'
    & $node.Source (Join-Path $PSScriptRoot 'browser-tests\web-enter-report-smoke.js') $publishedWebEnter
    if ($LASTEXITCODE -ne 0) { throw "Web Enter offline Report browser smoke failed ($LASTEXITCODE)." }
    & $node.Source (Join-Path $PSScriptRoot 'browser-tests\web-enter-desktop-smoke.js') $publishedWebEnter
    if ($LASTEXITCODE -ne 0) { throw "Web Enter offline desktop browser smoke failed ($LASTEXITCODE)." }
    & $node.Source (Join-Path $PSScriptRoot 'browser-tests\web-enter-mobile-smoke.js') $publishedWebEnter
    if ($LASTEXITCODE -ne 0) { throw "Web Enter offline mobile browser smoke failed ($LASTEXITCODE)." }
}

& (Join-Path $PSScriptRoot 'tests\Test-GitHubHostedWebCleanup.ps1') -HttpsPort $HttpsPort
& (Join-Path $PSScriptRoot 'Invoke-GitHubHostedWebValidation.ps1') -HttpsPort $HttpsPort -Validation {
    param($port)
    if ($Product -eq 'SurveyApi') {
        & (Join-Path $PSScriptRoot 'Invoke-SurveyApiValidation.ps1') -SkipBuild -IncludeBrowserSmoke -HttpsPort $port
        & (Join-Path $PSScriptRoot 'tests\Test-SurveyApiHostedPath.ps1') -HttpsPort $port
    } elseif ($Product -eq 'WebEnter') {
        & (Join-Path $PSScriptRoot 'Invoke-WebHostedWcfProbe.ps1') -Product $Product -HttpsPort $port -PublishedMvcDirectory $publishedWebEnter -PublishedWcfDirectory $publishedWebEnterWcf
    } else {
        & (Join-Path $PSScriptRoot 'Invoke-WebHostedWcfProbe.ps1') -Product $Product -HttpsPort $port
    }
    & (Join-Path $PSScriptRoot 'tests\Test-WebHostedDatabaseCleanup.ps1') -Product $Product -HttpsPort $port
}
Write-Output "CI validation passed for $Product."
