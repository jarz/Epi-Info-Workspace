[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$eng = Split-Path $PSScriptRoot -Parent
$workspace = Split-Path $eng -Parent
$root = Join-Path $workspace ("artifacts\tests\Inventory_" + [guid]::NewGuid().ToString('N'))
$priorPath = $env:PATH
$created = $false
try {
    New-Item -ItemType Directory -Path $root | Out-Null
    $created = $true
    $tools = Join-Path $root 'tools'
    $repositories = Join-Path $root 'repositories'
    $repository = Join-Path $repositories 'synthetic'
    $output = Join-Path $root 'output'
    New-Item -ItemType Directory -Path $tools, (Join-Path $repository '.git') -Force | Out-Null
    Add-Type -OutputAssembly (Join-Path $tools 'git.exe') -OutputType ConsoleApplication -TypeDefinition @'
using System;
class Program
{
    static int Main(string[] args)
    {
        if (args.Length < 3) return 1;
        switch (args[2])
        {
            case "ls-files":
                Console.WriteLine("tracked.dll");
                if (Array.IndexOf(args, "--others") >= 0) Console.WriteLine("untracked.exe");
                return 0;
            case "log":
                Console.WriteLine("abc123|2026-01-01");
                return 0;
            case "status":
                Console.WriteLine("?? untracked.exe");
                return 0;
            default:
                Console.Error.WriteLine("Unexpected git invocation");
                return 1;
        }
    }
}
'@
    $env:PATH = "$tools$([IO.Path]::PathSeparator)$priorPath"
    & (Join-Path $eng 'Get-Inventory.ps1') -Root $repositories -OutputDirectory $output | Out-Null
    $rows = @(Import-Csv -LiteralPath (Join-Path $output 'repositories.csv'))
    if ($rows.Count -ne 1 -or $rows[0].Repository -ne 'synthetic' -or
        $rows[0].InventoryFiles -ne '2' -or $rows[0].TrackedBinaries -ne '1') {
        throw "Inventory did not distinguish tracked binaries from untracked files: $($rows | ConvertTo-Json -Compress)"
    }
    Write-Output 'PASS: untracked binaries remain inventory files but do not count as tracked binaries'
}
finally {
    $env:PATH = $priorPath
    if ($created -and (Test-Path -LiteralPath $root)) { Remove-Item -LiteralPath $root -Recurse -Force }
}
