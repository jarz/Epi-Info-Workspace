[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$runner = Join-Path (Split-Path $PSScriptRoot -Parent) 'Invoke-DisposableMongoRoundTrip.ps1'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('EpiInfo-MongoCleanup-' + [guid]::NewGuid().ToString('N'))
$ownedId = 'a' * 64
$state = @{ Scenario = ''; Calls = [System.Collections.Generic.List[object]]::new() }
$oldUsername = [Environment]::GetEnvironmentVariable('MONGO_INITDB_ROOT_USERNAME', 'Process')
$oldPassword = [Environment]::GetEnvironmentVariable('MONGO_INITDB_ROOT_PASSWORD', 'Process')
$createdTestRoot = $false

function docker {
    $state.Calls.Add([pscustomobject]@{ Arguments = @($args) })
    $global:LASTEXITCODE = 0
    switch ($args[0]) {
        'version' { 'test-server' }
        'create' {
            if ($state.Scenario -eq 'create-conflict') {
                $global:LASTEXITCODE = 1
                'synthetic name conflict'
            } elseif ($state.Scenario -eq 'invalid-id') {
                'synthetic invalid ID'
            } else {
                $ownedId
            }
        }
        'start' {
            $global:LASTEXITCODE = 1
            'synthetic start failure'
        }
        'rm' {
            if ($state.Scenario -eq 'remove-failure') {
                $global:LASTEXITCODE = 1
                'synthetic removal failure'
            } else {
                $ownedId
            }
        }
        'ps' {
            if ($state.Scenario -eq 'verify-failure') { $global:LASTEXITCODE = 1 }
        }
        default { throw "Unexpected Docker command: $($args[0])" }
    }
}

try {
    $env:MONGO_INITDB_ROOT_USERNAME = 'original-user'
    $env:MONGO_INITDB_ROOT_PASSWORD = 'original-password'
    New-Item -ItemType Directory -Path $testRoot | Out-Null
    $createdTestRoot = $true
    foreach ($scenario in @('create-conflict', 'invalid-id', 'start-failure', 'remove-failure', 'verify-failure')) {
        $state.Scenario = $scenario
        $state.Calls.Clear()
        $failure = $null
        $output = [System.Collections.Generic.List[object]]::new()
        try {
            & $runner -Image 'synthetic-image' -OutputDirectory (Join-Path $testRoot $scenario) 2>&1 |
                ForEach-Object { $output.Add($_) }
        } catch {
            $failure = $_
        }
        $expected = switch ($scenario) {
            'create-conflict' { 'docker create failed' }
            'invalid-id' { 'docker create did not return a unique container ID' }
            default { 'docker start failed' }
        }
        if (-not $failure -or $failure.Exception.Message -notlike "*$expected*") {
            throw "$scenario did not report the expected failure: $failure"
        }
        if ($env:MONGO_INITDB_ROOT_USERNAME -ne 'original-user' -or $env:MONGO_INITDB_ROOT_PASSWORD -ne 'original-password') {
            throw "$scenario did not restore the caller's environment."
        }

        $removals = @($state.Calls | Where-Object { $_.Arguments[0] -eq 'rm' })
        if ($scenario -in @('create-conflict', 'invalid-id')) {
            if ($removals.Count -ne 0) { throw "$scenario removed a container without a confirmed ID." }
        } else {
            if ($removals.Count -ne 1 -or $removals[0].Arguments[-1] -ne $ownedId) {
                throw "$scenario did not remove the created container by ID."
            }
            $summary = Get-Content -LiteralPath (Join-Path $testRoot "$scenario\container-summary.json") -Raw | ConvertFrom-Json
            if ($summary.containerRemoved -ne ($scenario -eq 'start-failure')) {
                throw "$scenario reported an incorrect cleanup result."
            }
            if ($scenario -in @('remove-failure', 'verify-failure') -and ($output -join "`n") -notmatch 'Could not verify removal') {
                throw "$scenario was not surfaced."
            }
        }
        Write-Output "PASS: $scenario"
    }
}
finally {
    [Environment]::SetEnvironmentVariable('MONGO_INITDB_ROOT_USERNAME', $oldUsername, 'Process')
    [Environment]::SetEnvironmentVariable('MONGO_INITDB_ROOT_PASSWORD', $oldPassword, 'Process')
    if ($createdTestRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
