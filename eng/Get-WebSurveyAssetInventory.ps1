[CmdletBinding()]
param(
    [string]$Repository
)

$ErrorActionPreference = 'Stop'
if (-not $PSBoundParameters.ContainsKey('Repository')) {
    $Repository = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'Epi-Info-Web\WebSurvey'
}
$Repository = (Resolve-Path -LiteralPath $Repository).ProviderPath
$files = @(git -C $Repository ls-files)
if ($LASTEXITCODE -ne 0) { throw "Cannot enumerate tracked files in $Repository." }
$assets = @($files | Where-Object { $_ -match '^Epi\.Web/(Content|Scripts|fonts)/' -and $_ -notmatch '\.(css|js)$' })
if (!$assets.Count) { throw 'No tracked Web Survey assets found.' }
$project = [xml]::new()
$project.Load((Join-Path $Repository 'Epi.Web\Epi.Web.csproj'))
$content = @{}
foreach ($node in $project.SelectNodes("//*[local-name()='Content'][@Include]")) {
    $content[$node.GetAttribute('Include').Replace('\','/')] = $true
}

# Filename evidence is deliberately conservative: duplicates, comments and dynamic paths preclude a deletion verdict.
$hits = @{}
$names = @($assets | ForEach-Object { [IO.Path]::GetFileName($_) } | Sort-Object -Unique)
$alternatives = ($names | ForEach-Object { [regex]::Escape($_) }) -join '|'
$pattern = [regex]::new("(?<![\w.-])(?:$alternatives)(?![\w.-])", [Text.RegularExpressions.RegexOptions]::IgnoreCase)
foreach ($file in $files) {
    if ($file -notmatch '\.(cshtml|cs|js|css|config|xml)$' -or
        $file -match '(^|/)(bin|obj|packages|Epi\.Web\.Test|Epi\.Web\.SurveyManager\.Test)/') { continue }
    $text = [IO.File]::ReadAllText((Join-Path $Repository $file))
    foreach ($match in $pattern.Matches($text)) {
        $name = $match.Value
        if ([IO.Path]::GetFileName($file) -ieq $name) { continue }
        if (!$hits.ContainsKey($name)) { $hits[$name] = $file }
    }
}

foreach ($file in $assets) {
    $name = [IO.Path]::GetFileName($file)
    $relative = $file.Substring('Epi.Web/'.Length)
    [pscustomobject]@{
        Asset = $relative
        OnDisk = [IO.File]::Exists((Join-Path $Repository $file))
        ProjectContent = $content.ContainsKey($relative)
        Evidence = if ($hits.ContainsKey($name)) { 'Filename mentioned' } else { 'No literal filename found' }
        FirstSource = $hits[$name]
    }
}
