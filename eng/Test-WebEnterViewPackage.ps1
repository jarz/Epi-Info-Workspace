[CmdletBinding()]
param(
    [string]$WebEnterDirectory,
    [switch]$IncludeWcf
)

$ErrorActionPreference = 'Stop'
if (-not $PSBoundParameters.ContainsKey('WebEnterDirectory')) {
    $WebEnterDirectory = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'Epi-Info-Web-Enter'
}
$WebEnterDirectory = (Resolve-Path -LiteralPath $WebEnterDirectory).ProviderPath
$workspace = Split-Path $PSScriptRoot -Parent
$id = [guid]::NewGuid().ToString('N')
$work = (New-Item -ItemType Directory -Path (Join-Path $workspace "artifacts\validation\webenter-razor-$id") -Force).FullName
$msbuild = (& (Join-Path $PSScriptRoot 'Get-WebTestPlatform.ps1')).MSBuild
$website = Join-Path $WebEnterDirectory 'Epi.Web'
& $msbuild (Join-Path $website 'Epi.Web.csproj') /nologo /nr:false /m:2 /t:Rebuild `
    /p:Configuration=Release /p:Platform=AnyCPU "/p:OutDir=$work\out\" `
    /p:Disable_CopyWebApplication=false /p:RestorePackages=false `
    "/p:CustomAfterMicrosoftCommonTargets=$PSScriptRoot\LegacyFrameworkReferences.targets" `
    "/p:CustomBeforeMicrosoftCommonTargets=$PSScriptRoot\IsolatedIntermediates.targets" "/p:IsolatedIntermediateRoot=$work\obj" `
    /v:minimal *> "$work\build.log"
if ($LASTEXITCODE) { throw "Web Enter packaging failed. See $work\build.log" }
$site = Join-Path $work 'out\_PublishedWebsites\Epi.Web'

$packages = [xml](Get-Content -LiteralPath (Join-Path $website 'packages.config') -Raw)
foreach ($packageId in 'Microsoft.AspNet.Mvc', 'Microsoft.AspNet.Razor', 'Microsoft.AspNet.WebPages') {
    $package = $packages.SelectSingleNode("/packages/package[@id='$packageId']")
    if (!$package) { throw "Web Enter does not declare $packageId." }
    $restored = Join-Path $WebEnterDirectory "packages\$packageId.$($package.version)\lib\net45"
    $assemblies = @(Get-ChildItem -LiteralPath $restored -Filter '*.dll' -File)
    if (!$assemblies.Count) { throw "No restored assemblies found in $restored." }
    foreach ($dll in $assemblies) {
        $published = Join-Path $site "bin\$($dll.Name)"
        if ((Get-FileHash -LiteralPath $published).Hash -ne (Get-FileHash -LiteralPath $dll.FullName).Hash) {
            throw "$published differs from the restored $packageId assembly."
        }
    }
}
$entityFramework = $packages.SelectSingleNode("/packages/package[@id='EntityFramework']")
if (!$entityFramework) { throw 'Web Enter does not declare EntityFramework.' }
$efPackageDirectory = Join-Path $WebEnterDirectory "packages\EntityFramework.$($entityFramework.version)\lib\net45"
foreach ($dllName in 'EntityFramework.dll', 'EntityFramework.SqlServer.dll') {
    $restored = Join-Path $efPackageDirectory $dllName
    $published = Join-Path $site "bin\$dllName"
    if (!(Test-Path -LiteralPath $restored)) { throw "Required Entity Framework assembly not restored: $restored" }
    if (!(Test-Path -LiteralPath $published)) { throw "Required Entity Framework assembly missing from website package: $published" }
    if ((Get-FileHash -LiteralPath $published).Hash -ne (Get-FileHash -LiteralPath $restored).Hash) {
        throw "$published differs from the restored Entity Framework package."
    }
}
foreach ($obsolete in 'Microsoft.Web.Mvc.FixedDisplayModes.dll', 'jQuery.Mobile.MVC.dll') {
    if (Get-ChildItem -LiteralPath $site -Recurse -Filter $obsolete -File) { throw "Unexpected MVC 4 assembly in the package: $obsolete" }
}

$virtual = "/WebEnterRazor$id"
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\aspnet_compiler.exe" -nologo -v $virtual -p $site "$work\compiled" *> "$work\razor.log"
if ($LASTEXITCODE) { throw "Web Enter Razor compilation failed. See $work\razor.log" }
$expected = @(Get-ChildItem (Join-Path $website 'Views') -Recurse -Filter '*.cshtml' -File | ForEach-Object {
    $virtual + '/' + $_.FullName.Substring($website.Length + 1).Replace('\','/')
})
if (!$expected.Count) { throw "No Razor views found under $website\Views." }
$compiled = @(Get-ChildItem "$work\compiled\bin" -Filter '*.compiled' | ForEach-Object {
    ([xml](Get-Content -LiteralPath $_.FullName -Raw)).preserve.virtualPath
} | Where-Object { $_ -like '*.cshtml' })
$difference = Compare-Object $expected $compiled
if ($difference) { throw "Source and precompiled Razor views differ: $($difference.InputObject -join ', ')" }
Write-Host "PASS: verified restored view assemblies and $($compiled.Count) precompiled Web Enter views"
if ($IncludeWcf) {
    $hostProject = Join-Path $WebEnterDirectory 'Epi.Web.WCF.PublishServer\Epi.Web.WCF.SurveyHost.csproj'
    & $msbuild $hostProject /nologo /nr:false /m:2 /t:Rebuild `
        /p:Configuration=Release /p:Platform=AnyCPU "/p:OutDir=$work\out\" `
        /p:Disable_CopyWebApplication=false /p:RestorePackages=false `
        "/p:CustomAfterMicrosoftCommonTargets=$PSScriptRoot\LegacyFrameworkReferences.targets" `
        "/p:CustomBeforeMicrosoftCommonTargets=$PSScriptRoot\IsolatedIntermediates.targets" "/p:IsolatedIntermediateRoot=$work\wcf-obj" `
        /v:minimal *> "$work\wcf-build.log"
    if ($LASTEXITCODE) { throw "Web Enter WCF packaging failed. See $work\wcf-build.log" }
    $wcfBin = Join-Path $work 'out\_PublishedWebsites\Epi.Web.WCF.SurveyHost\bin'
    foreach ($dllName in 'EntityFramework.dll', 'EntityFramework.SqlServer.dll') {
        $published = Join-Path $wcfBin $dllName
        $restored = Join-Path $efPackageDirectory $dllName
        if (!(Test-Path -LiteralPath $published)) { throw "Required Entity Framework assembly missing from WCF package: $published" }
        if ((Get-FileHash -LiteralPath $published).Hash -ne (Get-FileHash -LiteralPath $restored).Hash) {
            throw "$published differs from the restored Entity Framework package."
        }
    }
    Write-Host 'PASS: verified published WCF Entity Framework provider'
}
return $site
