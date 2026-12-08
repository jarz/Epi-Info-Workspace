[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('WebSurvey', 'WebEnter')]
    [string]$Product,

    [ValidateRange(1024, 65535)]
    [int]$HttpsPort = 44300,

    [string]$BinaryDirectory,
    [string]$PublishedMvcDirectory,
    [string]$PublishedWcfDirectory
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Run this script with Windows PowerShell (powershell.exe), not PowerShell Core.'
}

$workspace = Split-Path $PSScriptRoot -Parent
$root = Split-Path $workspace -Parent
$isEnter = $Product -eq 'WebEnter'
$repository = if ($isEnter) { 'Epi-Info-Web-Enter' } else { 'Epi-Info-Web-Survey' }
$serviceFile = if ($isEnter) { 'EWEDataService.svc' } else { 'SurveyDataService.svc' }
$serviceContract = if ($isEnter) { 'IEWEDataService' } else { 'IDataService' }
$commonAssembly = if ($isEnter) { 'Epi.Web.Enter.Common.dll' } else { 'Epi.Web.Common.dll' }
$source = if ($PublishedWcfDirectory) { (Resolve-Path -LiteralPath $PublishedWcfDirectory).ProviderPath } else { Join-Path $root "$repository\Epi.Web.WCF.PublishServer" }
$bin = if ($BinaryDirectory) { (Resolve-Path -LiteralPath $BinaryDirectory).ProviderPath } else { Join-Path $workspace "artifacts\bin\$Product\Release" }
$serviceBin = if ($PublishedWcfDirectory) { Join-Path $source 'bin' } else { $bin }
$mvcSource = if ($PublishedMvcDirectory) { (Resolve-Path -LiteralPath $PublishedMvcDirectory).ProviderPath } else { Join-Path $root "$repository\Epi.Web" }
$mvcSourceBin = if ($PublishedMvcDirectory) { Join-Path $mvcSource 'bin' } else { $bin }
$databaseProbe = Join-Path $PSScriptRoot 'Invoke-SurveyApiDatabaseProbe.ps1'
$probeSource = Join-Path $PSScriptRoot 'probes\WebWcfClientProbe.cs'
$mvcProbeSource = Join-Path $PSScriptRoot 'probes\WebMvcWcfProbe.cs'
$browserProbe = Join-Path $workspace 'eng\browser-tests\web-survey-answer-entry.js'
$desktopBrowserProbe = Join-Path $workspace 'eng\browser-tests\web-survey-desktop-hosted.js'
$managerBrowserProbe = Join-Path $workspace 'eng\browser-tests\web-survey-manager-report-export.js'
$iis = 'C:\Program Files\IIS Express\iisexpress.exe'
$hostTemplate = 'C:\Program Files\IIS Express\config\templates\PersonalWebServer\applicationhost.config'
$localDb = Get-Command SqlLocalDB.exe -ErrorAction SilentlyContinue
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$windowsPowerShell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
foreach ($path in @(
    (Join-Path $source 'Global.asax'), (Join-Path $source $serviceFile),
    (Join-Path $source 'Web.config'), (Join-Path $bin 'Epi.Web.MVC.dll'),
    (Join-Path $bin $commonAssembly), (Join-Path $bin 'Epi.Web.WCF.SurveyHost.dll'),
    $probeSource, $mvcProbeSource, $databaseProbe, $iis, $hostTemplate, $vswhere, $windowsPowerShell
)) {
    if (-not (Test-Path -LiteralPath $path)) { throw "Required probe input not found: $path" }
}
if ($Product -eq 'WebSurvey') {
    if (-not (Test-Path -LiteralPath $browserProbe) -or
        -not (Test-Path -LiteralPath $desktopBrowserProbe) -or
        -not (Test-Path -LiteralPath $managerBrowserProbe) -or
        -not (Test-Path -LiteralPath (Join-Path $workspace 'eng\browser-tests\node_modules\playwright\package.json'))) {
        throw 'Install the locked browser-test dependencies from eng\browser-tests before running the Web Survey probe.'
    }
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $nodeCommand) { throw 'Node.js 20 or later is required for the Web Survey browser probes.' }
    $nodeVersion = & $nodeCommand.Source --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 20) {
        throw 'Node.js 20 or later is required for the Web Survey browser probes.'
    }
}
if (-not $localDb) { throw 'SQL Server LocalDB is required.' }
$vs = & $vswhere -latest -products '*' -property installationPath
if ($LASTEXITCODE -ne 0 -or -not $vs) { throw 'Visual Studio Build Tools were not found.' }
$compiler = Join-Path $vs 'MSBuild\Current\Bin\Roslyn\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw "C# compiler not found: $compiler" }
if (Get-NetTCPConnection -LocalPort $HttpsPort -State Listen -ErrorAction SilentlyContinue) {
    throw "HTTPS port $HttpsPort is already in use."
}
$binding = & netsh.exe http show sslcert "ipport=0.0.0.0:$HttpsPort" 2>&1
if ($LASTEXITCODE -ne 0) { throw "Could not read the HTTPS binding on port $HttpsPort." }
$match = [regex]::Match(($binding -join "`n"), 'Certificate Hash\s*:\s*([0-9a-fA-F]{40})')
if (-not $match.Success) { throw "No certificate is bound to HTTPS port $HttpsPort." }
$thumbprint = $match.Groups[1].Value.ToUpperInvariant()
# The X509Store API avoids depending on the Cert: drive, which is missing when launched through Volta.
$certificate = $null
foreach ($storeLocation in 'LocalMachine', 'CurrentUser') {
    $store = New-Object System.Security.Cryptography.X509Certificates.X509Store 'My', $storeLocation
    try {
        $store.Open('ReadOnly')
        $certificate = $store.Certificates | Where-Object Thumbprint -eq $thumbprint | Select-Object -First 1
    } finally { $store.Close() }
    if ($certificate) { break }
}
if (-not $certificate) { throw "The bound certificate is unavailable in the My store." }

$id = [guid]::NewGuid().ToString('N')
$work = Join-Path $workspace "artifacts\tests\${Product}Hosted\$id"
$site = Join-Path $work 'site'
$siteBin = Join-Path $site 'bin'
$mvcSite = Join-Path $work 'mvc'
$mvcBin = Join-Path $mvcSite 'bin'
$integratedSite = Join-Path $work 'integrated'
$process = $null
$instance = $null
$database = $null
$fixtureDirectory = $null
$previousCallback = [Net.ServicePointManager]::ServerCertificateValidationCallback
$oldKey = [Environment]::GetEnvironmentVariable('EPI_SYNTHETIC_WCF_KEY', 'Process')

try {
    $output = @(& $windowsPowerShell -NoLogo -NoProfile -ExecutionPolicy Bypass -File $databaseProbe -KeepDatabase 2>&1)
    if ($LASTEXITCODE -ne 0) {
        $output | ForEach-Object { Write-Output $_ }
        throw "Synthetic database probe failed ($LASTEXITCODE)."
    }
    $databaseMatch = [regex]::Match(($output -join "`n"),
        '(?m)^Synthetic database retained: (EpiSurveyApiSynthetic_([0-9a-fA-F]{12})) on \((localdb)\)\\(EpiSurveyApiTest_\2)\s*$')
    $pathMatch = [regex]::Match(($output -join "`n"),
        '(?m)^Synthetic probe configuration and deployment log: (.+?)\s*$')
    if (-not $databaseMatch.Success) { throw 'Database probe did not report the expected isolated database.' }
    $database = $databaseMatch.Groups[1].Value
    $instance = $databaseMatch.Groups[4].Value
    $server = "(localdb)\$instance"
    if (-not $pathMatch.Success) { throw 'Database probe did not report the expected fixture directory.' }
    $expectedDirectory = Join-Path $workspace "artifacts\tests\SurveyApiDatabase\$($databaseMatch.Groups[2].Value)"
    if (-not [string]::Equals([IO.Path]::GetFullPath($pathMatch.Groups[1].Value),
        [IO.Path]::GetFullPath($expectedDirectory), [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Database probe returned an unexpected fixture path.'
    }
    $fixtureDirectory = $expectedDirectory
    $ado = "Data Source=$server;Initial Catalog=$database;Integrated Security=True;Connect Timeout=10"
    $connection = New-Object System.Data.SqlClient.SqlConnection $ado
    try {
        $connection.Open()
        $command = $connection.CreateCommand()
        $command.CommandText = "SELECT TOP (1) r.SurveyId, r.ResponseId FROM dbo.SurveyResponse r INNER JOIN dbo.SurveyMetaData s ON s.SurveyId = r.SurveyId WHERE s.SurveyName = 'Synthetic survey'"
        $reader = $command.ExecuteReader()
        try {
            if (-not $reader.Read()) { throw 'The synthetic fixture has no response.' }
            $surveyId = $reader.GetGuid(0).ToString()
            $responseId = $reader.GetGuid(1).ToString()
        }
        finally { $reader.Dispose() }
        if (-not $isEnter) {
            $command = $connection.CreateCommand()
            $command.CommandText = 'SELECT CONVERT(nvarchar(max), TemplateXML) FROM dbo.SurveyMetaData WHERE SurveyId = @surveyId'
            [void]$command.Parameters.AddWithValue('@surveyId', [guid]$surveyId)
            $templateXml = [string]$command.ExecuteScalar()
            $template = New-Object System.Xml.XmlDocument
            $template.LoadXml($templateXml)
            $page = $template.SelectSingleNode('/Template/Project/View/Page')
            $dateField = $page.SelectSingleNode('Field[@Name="Question1"]').CloneNode($true)
            $dateField.SetAttribute('Name', 'DateQuestion')
            $dateField.SetAttribute('PromptText', 'Synthetic date question')
            $dateField.SetAttribute('Position', '0')
            $dateField.SetAttribute('TabIndex', '1')
            $dateField.SetAttribute('FieldTypeId', '7')
            $dateField.SetAttribute('UniqueId', [guid]::NewGuid().ToString())
            $dateField.SetAttribute('FieldId', '5')
            $dateField.SetAttribute('PromptLeftPositionPercentage', '0.4')
            $dateField.SetAttribute('PromptTopPositionPercentage', '0.2')
            $dateField.SetAttribute('ControlLeftPositionPercentage', '0.4')
            $dateField.SetAttribute('ControlTopPositionPercentage', '0.22')
            [void]$page.AppendChild($dateField)
            $command = $connection.CreateCommand()
            $command.CommandText = 'UPDATE dbo.SurveyMetaData SET TemplateXML = @template WHERE SurveyId = @surveyId'
            $templateParameter = $command.Parameters.Add('@template', [System.Data.SqlDbType]::Xml)
            $templateParameter.Value = $template.OuterXml
            [void]$command.Parameters.AddWithValue('@surveyId', [guid]$surveyId)
            [void]$command.ExecuteNonQuery()
            Write-Output 'PASS: seeded a synthetic mobile date question'

            $relatedRootId = [guid]::NewGuid()
            $relatedChildId = [guid]::NewGuid()
            $relatedTemplate = $template.Clone()
            $relatedPage = $relatedTemplate.SelectSingleNode('/Template/Project/View/Page')
            $relatedButton = $relatedPage.SelectSingleNode('Field[@Name="Question1"]').CloneNode($true)
            $relatedButton.SetAttribute('Name', 'ChildRecords')
            $relatedButton.SetAttribute('PromptText', 'Child records')
            $relatedButton.SetAttribute('FieldTypeId', '20')
            $relatedButton.SetAttribute('RelatedViewId', '2')
            $relatedButton.SetAttribute('FieldId', '6')
            $relatedButton.SetAttribute('TabIndex', '2')
            $relatedButton.SetAttribute('UniqueId', [guid]::NewGuid().ToString())
            [void]$relatedPage.AppendChild($relatedButton)
            $clickButton = $relatedButton.CloneNode($true)
            $clickButton.SetAttribute('Name', 'ChildRecordsWithClick')
            $clickButton.SetAttribute('PromptText', 'Child records with click code')
            $clickButton.SetAttribute('FieldId', '7')
            $clickButton.SetAttribute('TabIndex', '3')
            $clickButton.SetAttribute('UniqueId', [guid]::NewGuid().ToString())
            [void]$relatedPage.AppendChild($clickButton)
            $relatedTemplate.SelectSingleNode('/Template/Project/View').SetAttribute(
                'CheckCode', "Field ChildRecordsWithClick`n Click`n ASSIGN Question1 = `"Click check code ran`"`n End-Click`nEnd-Field")

            $childTemplate = $template.Clone()
            $childView = $childTemplate.SelectSingleNode('/Template/Project/View')
            $childView.SetAttribute('Name', 'SyntheticChild')
            $childView.SetAttribute('ViewId', '2')
            $childView.SetAttribute('IsRelatedView', 'True')
            $childPage = $childView.SelectSingleNode('Page')
            $childPage.SetAttribute('ViewId', '2')
            $childPage.SetAttribute('Name', 'Synthetic child page')
            $childDate = $childPage.SelectSingleNode('Field[@Name="DateQuestion"]')
            [void]$childPage.RemoveChild($childDate)
            $childQuestion = $childPage.SelectSingleNode('Field[@Name="Question1"]')
            $childQuestion.SetAttribute('Name', 'ChildQuestion')
            $childQuestion.SetAttribute('PromptText', 'Synthetic child question')
            $childQuestion.SetAttribute('PageName', 'Synthetic child page')
            $childQuestion.SetAttribute('UniqueId', [guid]::NewGuid().ToString())

            foreach ($relatedForm in @(
                @{ Id = $relatedRootId; Name = 'Synthetic related parent'; ViewId = 1; ParentId = [DBNull]::Value; Xml = $relatedTemplate.OuterXml },
                @{ Id = $relatedChildId; Name = 'Synthetic related child'; ViewId = 2; ParentId = $relatedRootId; Xml = $childTemplate.OuterXml }
            )) {
                $command = $connection.CreateCommand()
                $command.CommandText = @'
INSERT dbo.SurveyMetaData
    (SurveyId, SurveyTypeId, StartDate, ClosingDate, SurveyName, TemplateXML, UserPublishKey, TemplateXMLSize, OrganizationId, ParentId, ViewId)
SELECT @id, SurveyTypeId, StartDate, ClosingDate, @name, @template, UserPublishKey, DATALENGTH(@template), OrganizationId, @parentId, @viewId
FROM dbo.SurveyMetaData WHERE SurveyId = @sourceId;
'@
                [void]$command.Parameters.AddWithValue('@id', $relatedForm.Id)
                [void]$command.Parameters.AddWithValue('@name', $relatedForm.Name)
                $templateParameter = $command.Parameters.Add('@template', [System.Data.SqlDbType]::Xml)
                $templateParameter.Value = $relatedForm.Xml
                $parentParameter = $command.Parameters.Add('@parentId', [System.Data.SqlDbType]::UniqueIdentifier)
                $parentParameter.Value = $relatedForm.ParentId
                [void]$command.Parameters.AddWithValue('@viewId', $relatedForm.ViewId)
                [void]$command.Parameters.AddWithValue('@sourceId', [guid]$surveyId)
                if ($command.ExecuteNonQuery() -lt 1) { throw "Failed to seed $($relatedForm.Name)." }
            }
            Write-Output 'PASS: seeded synthetic related parent and child surveys'

            $command = $connection.CreateCommand()
            $command.CommandText = @'
INSERT dbo.SourceTables (SourceTableName, FormId, SourceTableXml)
VALUES (@name, @survey,
    '<SourceTable TableName="SyntheticAutocomplete"><Item SyntheticAutocomplete="one"/><Item SyntheticAutocomplete="o&amp;nly"/><Item SyntheticAutocomplete="other"/></SourceTable>');
'@
            [void]$command.Parameters.AddWithValue('@name', 'SyntheticAutocomplete')
            [void]$command.Parameters.AddWithValue('@survey', [guid]$surveyId)
            [void]$command.ExecuteNonQuery()

            $reportId = [guid]::NewGuid()
            $command = $connection.CreateCommand()
            $command.CommandText = @'
INSERT dbo.Admin (AdminId, AdminEmail, OrganizationId, IsActive, Notify)
SELECT NEWID(), 'synthetic-manager@example.test', OrganizationId, 1, 0
FROM dbo.SurveyMetaData WHERE SurveyId = @surveyId;
INSERT dbo.SurveyReportsInfo
    (ReportId, SurveyId, ReportVersion, DateCreated, DateEdited, DataSource, RecordCount, ReportName, ReportXml, ReportDataSize)
VALUES
    (@reportId, @surveyId, 1, SYSUTCDATETIME(), SYSUTCDATETIME(), 'Synthetic hosted source', 1, 'Synthetic hosted report', '<Report />', 0);
INSERT dbo.SurveyReports
    (ReportId, GadgetId, GadgetNumber, GadgetVersion, ReportHtml, DateCreated, DateEdited)
VALUES
    (@reportId, NEWID(), 0, 1, @gadgetHtml, SYSUTCDATETIME(), SYSUTCDATETIME());
'@
            [void]$command.Parameters.AddWithValue('@reportId', $reportId)
            [void]$command.Parameters.AddWithValue('@surveyId', [guid]$surveyId)
            [void]$command.Parameters.AddWithValue('@gadgetHtml', @'
<section id="synthetic-report-fixture">Synthetic hosted report fixture</section>
<div class="zoom border rounded bg-light text-dark GadgetDiv">
  <h2 class="gadgetHeading">Synthetic chart</h2>
  <div id="piechart0"></div>
  <script>
    var piechart0 = c3.generate({
      bindto: '#piechart0',
      data: { columns: [['Synthetic A', 2], ['Synthetic B', 3]], type: 'pie' },
      color: { pattern: ['#ff0000', '#0000ff'] },
      legend: { show: true, position: top },
      size: { width: 400, height: 300 },
      label: { format: function(value, ratio, id) { return d3.format('$')(value); } }
    });
  </script>
</div>
<div class="zoom border rounded bg-light text-dark GadgetDiv">
  <h2 class="gadgetHeading">Synthetic word cloud</h2>
  <canvas id="synthetic-wordcloud" width="400" height="200"></canvas>
  <script>
    var syntheticWordcloud = document.getElementById('synthetic-wordcloud');
    window.syntheticWordcloudDrawn = 0;
    window.syntheticWordcloudStopped = false;
    syntheticWordcloud.addEventListener('wordclouddrawn', function(event) {
      if (event.detail.drawn) window.syntheticWordcloudDrawn++;
    });
    syntheticWordcloud.addEventListener('wordcloudstop', function() {
      window.syntheticWordcloudStopped = true;
    });
    WordCloud(syntheticWordcloud, {
      list: [['Synthetic', 2], ['Report', 1]],
      color: '#123456',
      rotateRatio: 0,
      shuffle: false
    });
  </script>
</div>
'@)
            [void]$command.ExecuteNonQuery()
            Write-Output 'PASS: seeded synthetic report and gadget fixture'
        }
    }
    finally { $connection.Dispose() }

    [void][Reflection.Assembly]::LoadFrom((Join-Path $bin $commonAssembly))
    if ($isEnter) {
        $keys = [Epi.Web.Enter.Common.Security.KeyMaterial]::Generate()
        $crypto = [Epi.Web.Enter.Common.Security.Cryptography]
    } else {
        $probeConfigPath = Join-Path $fixtureDirectory 'SurveyApiDatabaseProbe.exe.config'
        if (-not (Test-Path -LiteralPath $probeConfigPath)) {
            throw "Synthetic database key configuration not found: $probeConfigPath"
        }
        $probeConfig = New-Object System.Xml.XmlDocument
        $probeConfig.Load($probeConfigPath)
        $keys = New-Object Epi.Web.Common.Security.KeyMaterial(
            $probeConfig.SelectSingleNode("/configuration/appSettings/add[@key='KeyForConnectionStringPassphrase']").GetAttribute('value'),
            $probeConfig.SelectSingleNode("/configuration/appSettings/add[@key='KeyForConnectionStringSalt']").GetAttribute('value'),
            $probeConfig.SelectSingleNode("/configuration/appSettings/add[@key='KeyForConnectionStringVector']").GetAttribute('value'))
        $tokenKeys = [Epi.Web.Common.Security.KeyMaterial]::Generate()
        $crypto = [Epi.Web.Common.Security.Cryptography]
    }
    $keyBytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($keyBytes)
        $sharedKey = [BitConverter]::ToString($keyBytes).Replace('-', '')
        if (-not $isEnter) {
            $rng.GetBytes($keyBytes)
            $managerKey = [Convert]::ToBase64String($keyBytes)
        }
    } finally { $rng.Dispose() }
    $entity = 'metadata=res://*/Epi.Web.Model.csdl|res://*/Epi.Web.Model.ssdl|res://*/Epi.Web.Model.msl;provider=System.Data.SqlClient;provider connection string="' + $ado + '"'

    New-Item -ItemType Directory -Path $siteBin -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $source 'Global.asax'), (Join-Path $source $serviceFile) -Destination $site
    Get-ChildItem -LiteralPath $serviceBin -Filter '*.dll' | Where-Object {
        $_.Name -notlike 'Microsoft.AI.*' -and
        $_.Name -notin @('Microsoft.ApplicationInsights.dll', 'Epi.Web.MVC.dll', 'Unity.Mvc3.dll', 'Microsoft.Web.Mvc.FixedDisplayModes.dll')
    } | Copy-Item -Destination $siteBin
    $config = New-Object System.Xml.XmlDocument
    $config.Load((Join-Path $source 'Web.config'))
    $entityName = if ($isEnter) { 'EWEEntities' } else { 'EIWSEntities' }
    $adoName = if ($isEnter) { 'EWEADO' } else { 'EIWSADO' }
    $entityNode = $config.SelectSingleNode("/configuration/connectionStrings/add[@name='$entityName']")
    $adoNode = $config.SelectSingleNode("/configuration/connectionStrings/add[@name='$adoName']")
    if (-not $entityNode -or -not $adoNode) {
        throw "The $Product WCF host template must declare $entityName and $adoName."
    }
    $entityNode.SetAttribute('connectionString', $crypto::Encrypt($entity, $keys))
    $adoNode.SetAttribute('connectionString', $crypto::Encrypt($ado, $keys))
    foreach ($pair in @(
        @('KeyForConnectionStringPassphrase', $keys.Passphrase),
        @('KeyForConnectionStringSalt', $keys.Salt),
        @('KeyForConnectionStringVector', $keys.Vector),
        @('DataServiceSharedKey', $sharedKey)
    )) {
        $config.SelectSingleNode("/configuration/appSettings/add[@key='$($pair[0])']").SetAttribute('value', $pair[1])
    }
    if ($isEnter) {
        $passwordSalt = [Epi.Web.Enter.Common.Security.PasswordSalt]::Generate()
        $config.SelectSingleNode("/configuration/appSettings/add[@key='KeyForUserPasswordSalt']").SetAttribute('value', $passwordSalt)
        $syntheticUser = 'login-probe@example.test'
        $syntheticPassword = [guid]::NewGuid().ToString('N')
        $hasher = New-Object Epi.Web.Enter.Common.Security.PasswordHasher $passwordSalt
        $passwordHash = $hasher.HashPassword($hasher.CreateSalt($syntheticUser), $syntheticPassword)
        $connection = New-Object System.Data.SqlClient.SqlConnection $ado
        try {
            $connection.Open()
            $command = $connection.CreateCommand()
            $command.CommandText = @'
INSERT dbo.Role (RoleValue, RoleDescription) VALUES (2, 'Synthetic login role');
DECLARE @role int = SCOPE_IDENTITY();
INSERT dbo.[User] (UserName, FirstName, LastName, PasswordHash, ResetPassword, EmailAddress, PhoneNumber, UGuid)
VALUES (@name, 'Synthetic', 'Login', @hash, 0, @name, '', NEWID());
DECLARE @user int = SCOPE_IDENTITY();
INSERT dbo.UserOrganization (UserID, OrganizationID, RoleId, Active)
SELECT @user, OrganizationId, @role, 1 FROM dbo.SurveyMetaData WHERE SurveyId = @survey;
'@
            [void]$command.Parameters.AddWithValue('@name', $syntheticUser)
            [void]$command.Parameters.AddWithValue('@hash', $passwordHash)
            [void]$command.Parameters.AddWithValue('@survey', [guid]$surveyId)
            [void]$command.ExecuteNonQuery()
        }
        finally { $connection.Dispose() }
    }
    $config.Save((Join-Path $site 'Web.config'))

    $client = Join-Path $work 'WebWcfClientProbe.exe'
    Copy-Item -Path (Join-Path $bin '*.dll') -Destination $work
    $compilerArguments = @('/nologo', '/target:exe', "/out:$client", '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.ServiceModel.dll', "/reference:$(Join-Path $work 'Epi.Web.MVC.dll')")
    if ($isEnter) { $compilerArguments += '/define:WEB_ENTER' }
    & $compiler @compilerArguments $probeSource
    if ($LASTEXITCODE -ne 0) { throw "Could not compile the $Product WCF client probe." }
    $clientConfig = @"
<?xml version="1.0" encoding="utf-8"?>
<configuration><system.serviceModel>
  <bindings><basicHttpBinding><binding name="secure"><security mode="Transport"/></binding></basicHttpBinding></bindings>
  <client><endpoint address="https://localhost:$HttpsPort/$serviceFile" binding="basicHttpBinding" bindingConfiguration="secure" contract="DataServiceClient.$serviceContract" name="SyntheticDataService"/></client>
</system.serviceModel></configuration>
"@
    [IO.File]::WriteAllText("$client.config", $clientConfig, [Text.UTF8Encoding]::new($false))

    New-Item -ItemType Directory -Path $mvcBin -Force | Out-Null
    foreach ($directory in @('Scripts', 'Content', 'Views')) {
        Copy-Item -LiteralPath (Join-Path $mvcSource $directory) -Destination $mvcSite -Recurse
    }
    Get-ChildItem -LiteralPath $mvcSourceBin -Filter '*.dll' | Where-Object {
        $_.Name -notlike 'Microsoft.AI.*' -and $_.Name -ne 'Microsoft.ApplicationInsights.dll'
    } | Copy-Item -Destination $mvcBin
    $mvcProbeAssembly = Join-Path $mvcBin 'SyntheticWebMvcWcfProbe.dll'
    $mvcCompilerArguments = @('/nologo', '/target:library', "/out:$mvcProbeAssembly",
        '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Configuration.dll',
        '/reference:System.Web.dll', '/reference:System.Web.Routing.dll', '/reference:System.ServiceModel.dll',
        "/reference:$(Join-Path $mvcBin 'Epi.Web.MVC.dll')", "/reference:$(Join-Path $mvcBin 'Epi.Web.WCF.SurveyService.dll')",
        "/reference:$(Join-Path $mvcBin 'System.Web.Mvc.dll')")
    if ($isEnter) { $mvcCompilerArguments += '/define:WEB_ENTER' }
    & $compiler @mvcCompilerArguments $mvcProbeSource
    if ($LASTEXITCODE -ne 0) { throw "Could not compile the $Product MVC probe." }
    [IO.File]::WriteAllText((Join-Path $mvcSite 'Global.asax'),
        '<%@ Application Inherits="SyntheticWebProbe.ProbeApplication" Language="C#" %>', [Text.UTF8Encoding]::new($false))
    $webApiVersion = [Reflection.AssemblyName]::GetAssemblyName((Join-Path $mvcBin 'System.Web.Http.dll')).Version.ToString()
    $webApiHostVersion = [Reflection.AssemblyName]::GetAssemblyName((Join-Path $mvcBin 'System.Web.Http.WebHost.dll')).Version.ToString()
    $httpFormattingVersion = [Reflection.AssemblyName]::GetAssemblyName((Join-Path $mvcBin 'System.Net.Http.Formatting.dll')).Version.ToString()
    $template = Join-Path $mvcSource 'Web.config'
    if (-not (Test-Path -LiteralPath $template)) { throw "$Product configuration template not found: $template" }
    if (-not $isEnter) {
        Copy-Item -LiteralPath (Join-Path $mvcSource $serviceFile) -Destination $mvcSite
    }
    $mvcDocument = New-Object System.Xml.XmlDocument
    $mvcDocument.Load($template)
    $appSettings = $mvcDocument.SelectSingleNode('/configuration/appSettings')
    $templateSettings = New-Object System.Collections.Specialized.NameValueCollection
    foreach ($setting in $appSettings.SelectNodes('add')) {
        $templateSettings.Add($setting.GetAttribute('key'), $setting.GetAttribute('value'))
    }
    try {
        $crypto::ValidateConfiguration($templateSettings)
        throw "The unconfigured $Product template accepted missing key material."
    }
    catch [System.Management.Automation.MethodInvocationException] {
        if ($_.Exception.InnerException -isnot [System.Configuration.ConfigurationErrorsException] -or
            $_.Exception.InnerException.Message -notmatch 'Missing required appSettings: KeyForConnectionStringPassphrase') {
            throw
        }
    }
    Write-Output "PASS: unconfigured $Product template rejects missing key material"
    $syntheticSettings = @(
        @('INTEGRATED_SERVICE_MODE', 'false'),
        @('ENDPOINT_USED', 'SyntheticDataService'),
        @('KeyForConnectionStringPassphrase', $keys.Passphrase),
        @('KeyForConnectionStringSalt', $keys.Salt),
        @('KeyForConnectionStringVector', $keys.Vector),
        @('DataServiceSharedKey', $sharedKey),
        @('SyntheticCertificateThumbprint', $thumbprint),
        @('SyntheticHttpsPort', $HttpsPort.ToString()),
        @('SyntheticWebApiVersion', $webApiVersion),
        @('SyntheticWebApiHostVersion', $webApiHostVersion),
        @('SyntheticHttpFormattingVersion', $httpFormattingVersion)
    )
    if ($isEnter) {
        $syntheticSettings += ,@('KeyForUserPasswordSalt', $passwordSalt)
    } else {
        $syntheticSettings += @(
            @('TokenPassPhrase', $tokenKeys.Passphrase),
            @('TokenSaltValue', $tokenKeys.Salt),
            @('TokenInitVector', $tokenKeys.Vector),
            @('SyntheticManagerKey', $managerKey),
            @('CUSTOM_THEME', 'CLASSIC'),
            @('SHOW_HOME_LOGO', 'true'),
            @('HOME_LOGO_PATH', 'https://synthetic.invalid/home-logo.png'),
            @('FOOTER_LOGO_PATH', 'https://synthetic.invalid/footer-logo.png'),
            @('OMNITURE_IS_ENABLED', 'true'),
            @('OMNITURE_TOPIC_LEVEL_JS', 'https://synthetic.invalid/metrics/topic.js'),
            @('OMNITURE_S_CODE_JS', 'https://synthetic.invalid/metrics/s_code.js'),
            @('OMNITURE_METRIC_URL', 'https://synthetic.invalid/metrics/pixel.gif'),
            @('OMNITURE_CHANNEL_NAME', 'SyntheticSurvey'),
            @('OMNITURE_LEVEL_1', 'SyntheticLevel1'),
            @('OMNITURE_LEVEL_2', 'SyntheticLevel2'),
            @('OMNITURE_LEVEL_3', 'SyntheticLevel3'),
            @('ResponseURL', 'https://synthetic.invalid/responses/'),
            @('ReportURL', '/mvc/Report/'),
            @('Report_API_URL', '')
        )
    }
    foreach ($pair in $syntheticSettings) {
        $setting = $appSettings.SelectSingleNode("add[@key='$($pair[0])']")
        if (-not $setting) {
            $setting = $mvcDocument.CreateElement('add')
            $setting.SetAttribute('key', $pair[0])
            [void]$appSettings.AppendChild($setting)
        }
        $setting.SetAttribute('value', $pair[1])
    }
    $entityName = if ($isEnter) { 'EWEEntities' } else { 'EIWSEntities' }
    $adoName = if ($isEnter) { 'EWEADO' } else { 'EIWSADO' }
    foreach ($pair in @(@($entityName, $entity), @($adoName, $ado))) {
        $connectionSetting = $mvcDocument.SelectSingleNode("/configuration/connectionStrings/add[@name='$($pair[0])']")
        if (-not $connectionSetting) { throw "$Product template lacks connection string $($pair[0])." }
        $connectionSetting.SetAttribute('connectionString', $crypto::Encrypt($pair[1], $keys))
    }
    $serviceModel = $mvcDocument.SelectSingleNode('/configuration/system.serviceModel')
    $clientElement = $serviceModel.SelectSingleNode('client')
    if (-not $clientElement) {
        $clientElement = $mvcDocument.CreateElement('client')
        [void]$serviceModel.AppendChild($clientElement)
    }
    $endpoint = $mvcDocument.CreateElement('endpoint')
    $endpoint.SetAttribute('address', "https://localhost:$HttpsPort/$serviceFile")
    $endpoint.SetAttribute('binding', 'basicHttpBinding')
    $endpoint.SetAttribute('bindingConfiguration', 'SecureDataService')
    $endpoint.SetAttribute('contract', "DataServiceClient.$serviceContract")
    $endpoint.SetAttribute('name', 'SyntheticDataService')
    [void]$clientElement.AppendChild($endpoint)
    $mvcDocument.Save((Join-Path $mvcSite 'Web.config'))
    Copy-Item -LiteralPath $mvcSite -Destination $integratedSite -Recurse
    $integratedConfig = New-Object System.Xml.XmlDocument
    $integratedConfig.Load((Join-Path $integratedSite 'Web.config'))
    $integratedConfig.SelectSingleNode("/configuration/appSettings/add[@key='INTEGRATED_SERVICE_MODE']").SetAttribute('value', 'true')
    if (-not $isEnter) {
        $integratedConfig.SelectSingleNode("/configuration/appSettings/add[@key='CUSTOM_THEME']").SetAttribute('value', 'BLUE')
        $integratedConfig.SelectSingleNode("/configuration/appSettings/add[@key='ReportURL']").SetAttribute('value', '/integrated/Report/')
    }
    $integratedConfig.Save((Join-Path $integratedSite 'Web.config'))

    $listener = New-Object System.Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), 0
    $listener.Start()
    $httpPort = $listener.LocalEndpoint.Port
    $listener.Stop()
    $apphost = New-Object System.Xml.XmlDocument
    $apphost.Load($hostTemplate)
    $siteNode = $apphost.SelectSingleNode('/configuration/system.applicationHost/sites/site')
    if (-not $siteNode) { throw 'IIS Express applicationHost template contains no site node.' }
    $siteNode.SetAttribute('name', 'SyntheticWebWcf')
    $siteNode.SelectSingleNode('application/virtualDirectory').SetAttribute('physicalPath', $site)
    foreach ($application in @(@('/mvc', $mvcSite), @('/integrated', $integratedSite))) {
        $mvcApplication = $apphost.CreateElement('application')
        $mvcApplication.SetAttribute('path', $application[0])
        $mvcDirectory = $apphost.CreateElement('virtualDirectory')
        $mvcDirectory.SetAttribute('path', '/')
        $mvcDirectory.SetAttribute('physicalPath', $application[1])
        [void]$mvcApplication.AppendChild($mvcDirectory)
        [void]$siteNode.AppendChild($mvcApplication)
    }
    $bindings = $siteNode.SelectSingleNode('bindings')
    $bindings.RemoveAll()
    foreach ($bindingEntry in @(@('http', $httpPort), @('https', $HttpsPort))) {
        $node = $apphost.CreateElement('binding')
        $node.SetAttribute('protocol', $bindingEntry[0])
        $node.SetAttribute('bindingInformation', ":$($bindingEntry[1]):localhost")
        [void]$bindings.AppendChild($node)
    }
    $hostPath = Join-Path $work 'applicationhost.config'
    $apphost.Save($hostPath)
    $stdout = Join-Path $work 'iis.stdout.log'
    $stderr = Join-Path $work 'iis.stderr.log'
    $process = Start-Process -FilePath $iis -ArgumentList @("`"/config:$hostPath`"", '/site:SyntheticWebWcf', '/systray:false', '/trace:error') -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr

    $pinName = 'WebCertificatePin' + $id
    $pinSource = @"
using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
public static class $pinName {
    public static RemoteCertificateValidationCallback Callback { get { return Validate; } }
    public static bool Validate(object sender, X509Certificate certificate, X509Chain chain, SslPolicyErrors errors) {
        var request = sender as HttpWebRequest;
        return request != null && request.RequestUri.Host == "localhost" && request.RequestUri.Port == $HttpsPort && certificate != null
            && String.Equals(certificate.GetCertHashString(), "$thumbprint", StringComparison.OrdinalIgnoreCase);
    }
}
"@
    $pinType = Add-Type -TypeDefinition $pinSource -PassThru
    [Net.ServicePointManager]::ServerCertificateValidationCallback = $pinType.GetProperty('Callback').GetValue($null, $null)
    $soap = "<s:Envelope xmlns:s=`"http://schemas.xmlsoap.org/soap/envelope/`"><s:Body><HasResponse xmlns=`"http://tempuri.org/`"><SurveyId>$surveyId</SurveyId><ResponseId>$responseId</ResponseId></HasResponse></s:Body></s:Envelope>"
    function Invoke-Soap([string]$url, [string]$body) {
        $request = [Net.HttpWebRequest]::Create($url)
        $request.Proxy = $null
        $request.Timeout = 5000
        $request.Method = 'POST'
        $request.ContentType = 'text/xml; charset=utf-8'
        $request.Headers.Add('SOAPAction', "`"http://tempuri.org/$serviceContract/HasResponse`"")
        $bytes = [Text.Encoding]::UTF8.GetBytes($body)
        $request.ContentLength = $bytes.Length
        $stream = $request.GetRequestStream()
        try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
        try { $response = $request.GetResponse() }
        catch [Net.WebException] {
            if (-not $_.Exception.Response) { throw }
            $response = $_.Exception.Response
        }
        try {
            $reader = New-Object IO.StreamReader $response.GetResponseStream()
            try { return [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $reader.ReadToEnd() } }
            finally { $reader.Dispose() }
        }
        finally { $response.Dispose() }
    }

    $deadline = [DateTime]::UtcNow.AddSeconds(35)
    $result = $null
    do {
        if ($process.HasExited) { throw "IIS Express exited; see $stdout and $stderr." }
        try { $result = Invoke-Soap "https://localhost:$HttpsPort/$serviceFile" $soap }
        catch [Net.WebException] { if ([DateTime]::UtcNow -ge $deadline) { throw } }
        if ($result -and $result.Status -eq 503 -and [DateTime]::UtcNow -lt $deadline) { $result = $null }
        if (-not $result) { Start-Sleep -Milliseconds 250 }
    } while (-not $result -and [DateTime]::UtcNow -lt $deadline)
    if (-not $result -or $result.Status -ne 500 -or $result.Body -notmatch 'Access denied') {
        $title = [regex]::Match($result.Body, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
        throw "Missing shared key did not produce the expected access-denied fault (status $($result.Status), page title: $title)."
    }
    Write-Output "PASS: hosted $Product WCF rejects a missing shared key"
    $httpSoap = $soap.Replace('<s:Body>', "<s:Header><DataServiceSharedKey xmlns=`"urn:epi-info:data-service-auth`">$sharedKey</DataServiceSharedKey></s:Header><s:Body>")
    $httpResult = Invoke-Soap "http://localhost:$httpPort/$serviceFile" $httpSoap
    if ($httpResult.Status -ne 404) { throw "Expected HTTP 404 from the HTTPS-only $Product WCF endpoint, got $($httpResult.Status)." }
    Write-Output "PASS: hosted $Product WCF rejects HTTP with a valid key (status $($httpResult.Status))"

    $env:EPI_SYNTHETIC_WCF_KEY = $sharedKey
    & $client $surveyId $responseId $thumbprint $HttpsPort.ToString()
    if ($LASTEXITCODE -ne 0) { throw "$Product WCF client probe failed ($LASTEXITCODE)." }

    foreach ($mode in @(@('mvc', 'external'), @('integrated', 'integrated'))) {
        $mvcRequest = [Net.HttpWebRequest]::Create("http://localhost:$httpPort/$($mode[0])/SyntheticWcfProbe/Check?surveyId=$surveyId&responseId=$responseId")
        $mvcRequest.Proxy = $null
        $mvcRequest.UserAgent = 'SyntheticIntegrationProbe'
        $mvcRequest.AllowAutoRedirect = $false
        $mvcRequest.Timeout = 30000
        try { $mvcResponse = $mvcRequest.GetResponse() }
        catch [Net.WebException] {
            if (-not $_.Exception.Response) { throw }
            $errorResponse = $_.Exception.Response
            try {
                $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                throw "$Product $($mode[1]) MVC probe returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
            }
            finally { $errorResponse.Dispose() }
        }
        try {
            $reader = New-Object IO.StreamReader $mvcResponse.GetResponseStream()
            try { $mvcBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
            if ([int]$mvcResponse.StatusCode -ne 200) {
                throw "$Product $($mode[1]) MVC probe returned HTTP $([int]$mvcResponse.StatusCode), location $($mvcResponse.Headers['Location'])."
            }
            $mvcResult = $mvcBody | ConvertFrom-Json
            if ($mvcResult.mode -ne $mode[1] -or -not $mvcResult.present -or $mvcResult.missing) {
                throw "$Product $($mode[1]) MVC probe returned an unexpected response."
            }
        }
        finally { $mvcResponse.Dispose() }
        Write-Output "PASS: hosted $Product MVC $($mode[1]) mode reads synthetic data"
    }
    $viewTargets = if ($isEnter) {
        # Alternate views at the same URL to catch view-location cache leakage between requests.
        foreach ($app in 'mvc', 'integrated') {
            $agents = if ($app -eq 'mvc') {
                'Desktop', 'Android', 'Desktop', 'iPad', 'Opera Mobi'
            } else {
                'iPad', 'Desktop', 'Opera Mobi', 'Desktop', 'Android'
            }
            foreach ($agent in $agents) {
                $marker = if ($agent -eq 'Desktop') { '<button type="submit" value="Log in"' }
                          else { '<button data-theme="submit2" type="submit" value="Log in"' }
                [pscustomobject]@{ Path = "/$app/Login/Index"; Agent = "SyntheticIntegrationProbe/$agent"; Marker = $marker }
            }
        }
    } else {
        [pscustomobject]@{ Path = '/integrated/SyntheticHome'; Agent = 'SyntheticIntegrationProbe'; Marker = 'Epi Info Web Survey' }
    }
    $viewName = if ($isEnter) { 'login' } else { 'home' }
    foreach ($viewTarget in $viewTargets) {
        $viewRequest = [Net.HttpWebRequest]::Create("http://localhost:$httpPort$($viewTarget.Path)")
        $viewRequest.Proxy = $null
        $viewRequest.UserAgent = $viewTarget.Agent
        $viewRequest.AllowAutoRedirect = $false
        $viewRequest.Timeout = 30000
        try { $viewResponse = $viewRequest.GetResponse() }
        catch [Net.WebException] {
            if (-not $_.Exception.Response) { throw }
            $errorResponse = $_.Exception.Response
            try {
                $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                throw "$Product $($viewTarget.Path) for $($viewTarget.Agent) returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
            }
            finally { $errorResponse.Dispose() }
        }
        try {
            $reader = New-Object IO.StreamReader $viewResponse.GetResponseStream()
            try { $viewBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
            if ([int]$viewResponse.StatusCode -ne 200 -or !$viewBody.Contains($viewTarget.Marker)) {
                throw "$Product $($viewTarget.Path) did not render the expected $viewName view for $($viewTarget.Agent)."
            }
        }
        finally { $viewResponse.Dispose() }
        Write-Output "PASS: $Product $($viewTarget.Path) renders the expected $viewName view for $($viewTarget.Agent)"
    }

    if (-not $isEnter) {
        $surveyInfoRequest = [Net.HttpWebRequest]::Create("http://localhost:$httpPort/integrated/SyntheticWcfProbe/SurveyInfo?surveyId=$surveyId")
        $surveyInfoRequest.Proxy = $null
        $surveyInfoRequest.Timeout = 30000
        try { $surveyInfoResponse = $surveyInfoRequest.GetResponse() }
        catch [Net.WebException] {
            if (-not $_.Exception.Response) { throw }
            $errorResponse = $_.Exception.Response
            try {
                $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                throw "Web Survey synthetic metadata probe returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
            }
            finally { $errorResponse.Dispose() }
        }
        try {
            $reader = New-Object IO.StreamReader $surveyInfoResponse.GetResponseStream()
            try { $surveyInfo = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
            if ([int]$surveyInfoResponse.StatusCode -ne 200 -or !$surveyInfo.active) {
                throw "Web Survey synthetic survey is not active (start $($surveyInfo.startDate), close $($surveyInfo.closingDate))."
            }
        }
        finally { $surveyInfoResponse.Dispose() }
        Write-Output 'PASS: integrated Web Survey facade reads an active synthetic survey'

        $surveyHomeCases = @(
            [pscustomobject]@{
                Application = 'mvc'
                UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
                Stylesheet = 'Content/css/epistyle.css'
            },
            [pscustomobject]@{
                Application = 'mvc'
                UserAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
                Stylesheet = 'Content/css/MobileEpiStyle.css'
            },
            [pscustomobject]@{
                Application = 'integrated'
                UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
                Stylesheet = 'Content/css/epistyle-blue.css'
            },
            [pscustomobject]@{
                Application = 'integrated'
                UserAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
                Stylesheet = 'Content/css/mobile-epistyle-blue.css'
            }
        )
        foreach ($homeCase in $surveyHomeCases) {
            $homeUrl = "http://localhost:$httpPort/$($homeCase.Application)/Home/$surveyId"
            $homeRequest = [Net.HttpWebRequest]::Create($homeUrl)
            $homeRequest.Proxy = $null
            $homeRequest.UserAgent = $homeCase.UserAgent
            $homeRequest.AllowAutoRedirect = $false
            $homeRequest.Timeout = 30000
            try { $homeResponse = $homeRequest.GetResponse() }
            catch [Net.WebException] {
                if (-not $_.Exception.Response) { throw }
                $errorResponse = $_.Exception.Response
                try {
                    $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                    try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                    $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $homeUrl for $($homeCase.UserAgent) returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
                }
                finally { $errorResponse.Dispose() }
            }
            try {
                $reader = New-Object IO.StreamReader $homeResponse.GetResponseStream()
                try { $homeBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
                $expectedMarkup = @(
                    $homeCase.Stylesheet,
                    'https://synthetic.invalid/home-logo.png',
                    'https://synthetic.invalid/footer-logo.png',
                    'https://synthetic.invalid/metrics/topic.js',
                    'https://synthetic.invalid/metrics/s_code.js',
                    'https://synthetic.invalid/metrics/pixel.gif'
                )
                $missingMarkup = @($expectedMarkup | Where-Object { !$homeBody.Contains($_) })
                if ([int]$homeResponse.StatusCode -ne 200 -or $missingMarkup.Count) {
                    $pageState = if ($homeBody.Contains('Begin Survey')) { 'active survey' }
                                 elseif ($homeBody.Contains('Survey has not yet started.')) { 'survey not started' }
                                 elseif ($homeBody.Contains('This survey is currently closed.')) { 'survey closed' }
                                 else { 'unknown survey state' }
                    $pageTitle = [regex]::Match($homeBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $homeUrl omitted expected configuration/view markup ($pageState, title: $pageTitle): $($missingMarkup -join ', ')."
                }
            }
            finally { $homeResponse.Dispose() }
            Write-Output "PASS: Web Survey $($homeCase.Application) Home/Index renders $($homeCase.Stylesheet) and configured logo URLs"
        }

        $surveyEntryCases = @(
            [pscustomobject]@{
                Application = 'mvc'
                UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
                Stylesheet = 'Content/css/epistyle.css'
            },
            [pscustomobject]@{
                Application = 'mvc'
                UserAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
                Stylesheet = 'Content/css/MobileEpiStyle.css'
            },
            [pscustomobject]@{
                Application = 'integrated'
                UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
                Stylesheet = 'Content/css/epistyle-blue.css'
            },
            [pscustomobject]@{
                Application = 'integrated'
                UserAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
                Stylesheet = 'Content/css/mobile-epistyle-blue.css'
            }
        )
        foreach ($entryCase in $surveyEntryCases) {
            $cookies = New-Object Net.CookieContainer
            $homeUrl = "http://localhost:$httpPort/$($entryCase.Application)/Home/$surveyId"
            $homeRequest = [Net.HttpWebRequest]::Create($homeUrl)
            $homeRequest.Proxy = $null
            $homeRequest.UserAgent = $entryCase.UserAgent
            $homeRequest.CookieContainer = $cookies
            $homeRequest.AllowAutoRedirect = $false
            $homeRequest.Timeout = 30000
            try { $homeResponse = $homeRequest.GetResponse() }
            catch [Net.WebException] {
                if (-not $_.Exception.Response) { throw }
                $errorResponse = $_.Exception.Response
                try {
                    $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                    try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                    $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $($entryCase.Application) survey-entry home returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
                }
                finally { $errorResponse.Dispose() }
            }
            try {
                $reader = New-Object IO.StreamReader $homeResponse.GetResponseStream()
                try { $homeBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
                $passCodeMatch = [regex]::Match($homeBody, '<input[^>]*id="PassCode"[^>]*value="([^"]*)"')
                $responseIdMatch = [regex]::Match($homeBody, '<input[^>]*id="ResponseId"[^>]*value="([^"]*)"')
                if ([int]$homeResponse.StatusCode -ne 200 -or !$passCodeMatch.Success -or !$responseIdMatch.Success) {
                    throw "Web Survey $($entryCase.Application) home omitted the synthetic entry credentials."
                }
                $responseId = $responseIdMatch.Groups[1].Value
                $passCode = $passCodeMatch.Groups[1].Value
            }
            finally { $homeResponse.Dispose() }

            $startRequest = [Net.HttpWebRequest]::Create($homeUrl)
            $startRequest.Proxy = $null
            $startRequest.UserAgent = $entryCase.UserAgent
            $startRequest.CookieContainer = $cookies
            $startRequest.AllowAutoRedirect = $false
            $startRequest.Timeout = 30000
            $startRequest.Method = 'POST'
            $startRequest.ContentType = 'application/x-www-form-urlencoded'
            $startBody = [Text.Encoding]::UTF8.GetBytes(
                "PassCode=$([uri]::EscapeDataString($passCode))&ResponseId=$([uri]::EscapeDataString($responseId))")
            $startRequest.ContentLength = $startBody.Length
            $stream = $startRequest.GetRequestStream()
            try { $stream.Write($startBody, 0, $startBody.Length) } finally { $stream.Dispose() }
            try { $startResponse = $startRequest.GetResponse() }
            catch [Net.WebException] {
                if (-not $_.Exception.Response) { throw }
                $errorResponse = $_.Exception.Response
                try {
                    $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                    try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                    $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $($entryCase.Application) survey start returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
                }
                finally { $errorResponse.Dispose() }
            }
            try {
                $location = $startResponse.Headers['Location']
                $reader = New-Object IO.StreamReader $startResponse.GetResponseStream()
                try { $startBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
                $title = [regex]::Match($startBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                if ([int]$startResponse.StatusCode -ne 302 -or !$location) {
                    throw "Web Survey $($entryCase.Application) survey start returned HTTP $([int]$startResponse.StatusCode) (page title: $title, location: $location)."
                }
                $surveyUri = New-Object Uri ([Uri]$homeUrl), $location
            }
            finally { $startResponse.Dispose() }

            $surveyRequest = [Net.HttpWebRequest]::Create($surveyUri)
            $surveyRequest.Proxy = $null
            $surveyRequest.UserAgent = $entryCase.UserAgent
            $surveyRequest.CookieContainer = $cookies
            $surveyRequest.AllowAutoRedirect = $false
            $surveyRequest.Timeout = 30000
            try { $surveyResponse = $surveyRequest.GetResponse() }
            catch [Net.WebException] {
                if (-not $_.Exception.Response) { throw }
                $errorResponse = $_.Exception.Response
                try {
                    $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                    try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                    $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $($entryCase.Application) first survey page returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
                }
                finally { $errorResponse.Dispose() }
            }
            try {
                $reader = New-Object IO.StreamReader $surveyResponse.GetResponseStream()
                try { $surveyBody = $reader.ReadToEnd() } finally { $reader.Dispose() }
                if ([int]$surveyResponse.StatusCode -ne 200 -or
                    !$surveyBody.Contains('Synthetic question') -or !$surveyBody.Contains($entryCase.Stylesheet)) {
                    throw "Web Survey $($entryCase.Application) first survey page omitted the synthetic question or expected stylesheet."
                }
            }
            finally { $surveyResponse.Dispose() }
            Write-Output "PASS: Web Survey $($entryCase.Application) Home-to-survey entry renders $($entryCase.Stylesheet)"

            $tokenInput = [regex]::Match($surveyBody, '(?is)<input\b[^>]*\bname="__RequestVerificationToken"[^>]*>')
            $tokenValue = [regex]::Match($tokenInput.Value, '(?i)\bvalue="([^"]*)"')
            $answerValue = 'Hosted synthetic answer'
            $postValues = New-Object 'System.Collections.Generic.List[string]'
            $hasToken = $false
            $hasAnswerField = $false
            foreach ($inputMatch in [regex]::Matches($surveyBody, '(?is)<input\b[^>]*>')) {
                $inputTag = $inputMatch.Value
                $nameMatch = [regex]::Match($inputTag, '(?i)\bname="([^"]*)"')
                if (-not $nameMatch.Success) { continue }
                $typeMatch = [regex]::Match($inputTag, '(?i)\btype="([^"]*)"')
                $inputType = if ($typeMatch.Success) { $typeMatch.Groups[1].Value } else { 'text' }
                if ($inputType -in @('button', 'submit', 'image', 'reset')) { continue }
                $valueMatch = [regex]::Match($inputTag, '(?i)\bvalue="([^"]*)"')
                $name = [Net.WebUtility]::HtmlDecode($nameMatch.Groups[1].Value)
                $value = if ($valueMatch.Success) { [Net.WebUtility]::HtmlDecode($valueMatch.Groups[1].Value) } else { '' }
                if ($name -eq '__RequestVerificationToken') { $hasToken = $true }
                if ($name -ieq 'mvcdynamicfield_Question1') {
                    $value = $answerValue
                    $hasAnswerField = $true
                }
                $postValues.Add("$([uri]::EscapeDataString($name))=$([uri]::EscapeDataString($value))")
            }
            if (-not $hasToken -or -not $tokenValue.Success -or -not $hasAnswerField) {
                throw "Web Survey $($entryCase.Application) first form omitted its antiforgery token or synthetic answer field."
            }
            $postValues.Add('Submitbutton=Submit')
            $postValues.Add('PageNumber=1')

            $entryResponseMatch = [regex]::Match($surveyUri.AbsoluteUri, '(?i)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')
            if (-not $entryResponseMatch.Success) {
                throw "Web Survey $($entryCase.Application) first-form URL omitted the synthetic response ID."
            }
            $entryResponseId = [guid]::Parse($entryResponseMatch.Groups[1].Value)
            $answerRequest = [Net.HttpWebRequest]::Create($surveyUri)
            $answerRequest.Proxy = $null
            $answerRequest.UserAgent = $entryCase.UserAgent
            $answerRequest.CookieContainer = $cookies
            $answerRequest.AllowAutoRedirect = $false
            $answerRequest.Timeout = 30000
            $answerRequest.Referer = $surveyUri.AbsoluteUri
            $answerRequest.Method = 'POST'
            $answerRequest.ContentType = 'application/x-www-form-urlencoded'
            $answerBody = [Text.Encoding]::UTF8.GetBytes([string]::Join('&', $postValues))
            $answerRequest.ContentLength = $answerBody.Length
            $stream = $answerRequest.GetRequestStream()
            try { $stream.Write($answerBody, 0, $answerBody.Length) } finally { $stream.Dispose() }
            try { $answerResponse = $answerRequest.GetResponse() }
            catch [Net.WebException] {
                if (-not $_.Exception.Response) { throw }
                $errorResponse = $_.Exception.Response
                try {
                    $errorReader = New-Object IO.StreamReader $errorResponse.GetResponseStream()
                    try { $errorBody = $errorReader.ReadToEnd() } finally { $errorReader.Dispose() }
                    $title = [regex]::Match($errorBody, '<title>(.*?)</title>', 'Singleline').Groups[1].Value.Trim()
                    throw "Web Survey $($entryCase.Application) answer submission returned HTTP $([int]$errorResponse.StatusCode) (page title: $title)."
                }
                finally { $errorResponse.Dispose() }
            }
            try {
                $location = $answerResponse.Headers['Location']
                if ([int]$answerResponse.StatusCode -ne 302 -or !$location -or $location -notmatch '/Final/') {
                    throw "Web Survey $($entryCase.Application) answer submission did not redirect to the completion page."
                }
            }
            finally { $answerResponse.Dispose() }

            $connection = New-Object System.Data.SqlClient.SqlConnection $ado
            try {
                $connection.Open()
                $command = $connection.CreateCommand()
                $command.CommandText = @'
SELECT StatusId, ResponseJsonSize, ResponseJson, CONVERT(nvarchar(max), ResponseXML) AS ResponseXml
FROM dbo.SurveyResponse
WHERE ResponseId = @responseId
'@
                [void]$command.Parameters.Add('@responseId', [System.Data.SqlDbType]::UniqueIdentifier)
                $command.Parameters['@responseId'].Value = $entryResponseId
                $reader = $command.ExecuteReader()
                try {
                    if (-not $reader.Read()) {
                        throw "Web Survey $($entryCase.Application) submitted response was not persisted."
                    }
                    $responseXml = [string]$reader['ResponseXml']
                    $responseJson = if ($reader.IsDBNull($reader.GetOrdinal('ResponseJson'))) { '' } else { [string]$reader['ResponseJson'] }
                    if ([int]$reader['StatusId'] -ne 3 -or
                        $reader.IsDBNull($reader.GetOrdinal('ResponseJsonSize')) -or
                        $responseXml -notlike "*$answerValue*" -or
                        $responseJson -notlike "*$answerValue*") {
                        throw "Web Survey $($entryCase.Application) submission did not persist the completed status, answer XML, and response JSON."
                    }
                }
                finally { $reader.Dispose() }
            }
            finally { $connection.Dispose() }
            Write-Output "PASS: Web Survey $($entryCase.Application) Home-to-survey entry persists a synthetic answer"
        }

        & $nodeCommand.Source $browserProbe "http://localhost:$httpPort" $surveyId $relatedRootId.ToString()
        $browserExitCode = $LASTEXITCODE
        if ($browserExitCode -ne 0) {
            throw "Web Survey Android mobile-browser probe failed ($browserExitCode)."
        }

        $desktopBrowserOutput = @(& $nodeCommand.Source $desktopBrowserProbe "http://localhost:$httpPort" $surveyId 2>&1)
        $desktopBrowserOutput | ForEach-Object { Write-Output $_ }
        $desktopBrowserExitCode = $LASTEXITCODE
        if ($desktopBrowserExitCode -ne 0) {
            throw "Web Survey desktop browser probe failed ($desktopBrowserExitCode)."
        }

        $connection = New-Object System.Data.SqlClient.SqlConnection $ado
        try {
            $connection.Open()
            $command = $connection.CreateCommand()
            $command.CommandText = @'
SELECT COUNT(*)
FROM dbo.SurveyResponse
WHERE SurveyId = @surveyId AND StatusId = 3
  AND CONVERT(nvarchar(max), ResponseXML) LIKE N'%Desktop browser synthetic answer%'
'@
            [void]$command.Parameters.AddWithValue('@surveyId', [guid]$surveyId)
            if ([int]$command.ExecuteScalar() -ne 2) {
                throw 'Desktop browser submissions were not persisted in both service modes.'
            }
            Write-Output 'PASS: Web Survey desktop browser submissions persist in both service modes'
        }
        finally { $connection.Dispose() }

        $connection = New-Object System.Data.SqlClient.SqlConnection $ado
        try {
            $connection.Open()
            foreach ($application in 'mvc', 'integrated') {
                $command = $connection.CreateCommand()
                $command.CommandText = @'
SELECT COUNT(*)
FROM dbo.SurveyResponse child
JOIN dbo.SurveyResponse parent ON child.RelateParentId = parent.ResponseId
WHERE child.SurveyId = @childId AND parent.SurveyId = @parentId
  AND CONVERT(nvarchar(max), child.ResponseXML) LIKE @childAnswer
  AND CONVERT(nvarchar(max), parent.ResponseXML) LIKE @parentAnswer
  AND EXISTS (
    SELECT 1 FROM dbo.SurveyResponse sibling
    WHERE sibling.SurveyId = @childId AND sibling.RelateParentId = parent.ResponseId
      AND sibling.ResponseId <> child.ResponseId
      AND CONVERT(nvarchar(max), sibling.ResponseXML) LIKE @secondChildAnswer
  )
'@
                [void]$command.Parameters.AddWithValue('@childId', $relatedChildId)
                [void]$command.Parameters.AddWithValue('@parentId', $relatedRootId)
                [void]$command.Parameters.AddWithValue('@childAnswer', "%Synthetic $application child answer%")
                [void]$command.Parameters.AddWithValue('@secondChildAnswer', "%Synthetic $application second child answer%")
                [void]$command.Parameters.AddWithValue('@parentAnswer', "%Synthetic $application parent answer%")
                if ([int]$command.ExecuteScalar() -ne 1) {
                    throw "Web Survey $application did not persist the expected linked parent and child answers."
                }
                Write-Output "PASS: Web Survey $application persists a parent and two linked child answers"
            }
        }
        finally { $connection.Dispose() }

        $managerBrowserOutput = @($managerKey | & $nodeCommand.Source $managerBrowserProbe "http://localhost:$httpPort" $surveyId $reportId 2>&1)
        $managerBrowserExitCode = $LASTEXITCODE
        $managerBrowserOutput | ForEach-Object { Write-Output $_ }
        if ($managerBrowserExitCode -ne 0) {
            throw "Web Survey hosted manager report/export probe failed ($managerBrowserExitCode)."
        }
    }

    if ($isEnter) {
        function Get-FormsProbeResponse([Net.HttpWebRequest]$request, [string]$step) {
            try { return $request.GetResponse() }
            catch [Net.WebException] {
                $response = $_.Exception.Response
                if (-not $response) { throw }
                try {
                    $reader = New-Object IO.StreamReader $response.GetResponseStream()
                    try { $html = $reader.ReadToEnd() } finally { $reader.Dispose() }
                    $title = [regex]::Match($html, '<title>(.*?)</title>', 'Singleline').Groups[1].Value
                    throw "$step returned HTTP $([int]$response.StatusCode) (page title: $([Net.WebUtility]::HtmlDecode($title)))."
                }
                finally { $response.Dispose() }
            }
        }

        foreach ($appPath in '/mvc', '/integrated') {
            foreach ($valid in $false, $true) {
                $cookies = New-Object Net.CookieContainer
                $login = [Net.HttpWebRequest]::Create("http://localhost:$httpPort$appPath/Login/Index")
                $login.Proxy = $null
                $login.UserAgent = 'SyntheticIntegrationProbe'
                $login.AllowAutoRedirect = $false
                $login.Timeout = 30000
                $login.Method = 'POST'
                $login.CookieContainer = $cookies
                $login.ContentType = 'application/x-www-form-urlencoded'
                $submittedPassword = if ($valid) { $syntheticPassword } else { 'not-the-synthetic-password' }
                $name = [uri]::EscapeDataString($syntheticUser)
                $body = [Text.Encoding]::UTF8.GetBytes("UserName=$name&Password=$submittedPassword")
                $login.ContentLength = $body.Length
                $stream = $login.GetRequestStream()
                try { $stream.Write($body, 0, $body.Length) } finally { $stream.Dispose() }
                $response = Get-FormsProbeResponse $login "$appPath Forms POST (valid=$valid)"
                try {
                    $ticket = $response.Cookies['.ASPXAUTH']
                    if ($valid) {
                        if ([int]$response.StatusCode -ne 302 -or -not $response.Headers['Location'] -or
                            -not $ticket -or $ticket.Expires -ne [DateTime]::MinValue) {
                            throw "$appPath accepted no nonpersistent forms ticket for the synthetic user."
                        }
                    }
                    else {
                        $reader = New-Object IO.StreamReader $response.GetResponseStream()
                        try { $html = $reader.ReadToEnd() } finally { $reader.Dispose() }
                        if ([int]$response.StatusCode -ne 200 -or $ticket -or
                            $html -notmatch 'The email or password you entered is incorrect') {
                            throw "$appPath did not reject the invalid synthetic password as expected."
                        }
                    }
                }
                finally { $response.Dispose() }

                $check = [Net.HttpWebRequest]::Create("http://localhost:$httpPort$appPath/SyntheticWcfProbe/SignInSession")
                $check.Proxy = $null
                $check.UserAgent = 'SyntheticIntegrationProbe'
                $check.AllowAutoRedirect = $false
                $check.Timeout = 30000
                $check.CookieContainer = $cookies
                $response = Get-FormsProbeResponse $check "$appPath Forms session check (valid=$valid)"
                try {
                    if ($valid) {
                        $reader = New-Object IO.StreamReader $response.GetResponseStream()
                        try { $identity = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
                        if ([int]$response.StatusCode -ne 200 -or $identity.name -cne $syntheticUser -or
                            $identity.email -cne $syntheticUser -or -not $identity.hasUserId) {
                            throw "$appPath did not retain the synthetic identity and session."
                        }
                    }
                    elseif ([int]$response.StatusCode -ne 302) {
                        throw "$appPath allowed an anonymous request after the rejected password."
                    }
                }
                finally { $response.Dispose() }
            }
            Write-Output "PASS: Web Enter $appPath accepts the synthetic password, rejects the wrong password, and retains the signed-in session"
        }
    }

    if (-not $isEnter) {
        $rootService = "https://localhost:$HttpsPort/integrated/$serviceFile"
        $rootUnauthorized = Invoke-Soap $rootService $soap
        if ($rootUnauthorized.Status -ne 500 -or $rootUnauthorized.Body -notmatch 'Access denied') {
            throw 'The Web Survey configuration did not reject an unauthenticated service request.'
        }
        $rootAuthorized = Invoke-Soap $rootService $httpSoap
        if ($rootAuthorized.Status -ne 200 -or $rootAuthorized.Body -notmatch '<HasResponseResult>true</HasResponseResult>') {
            throw "The Web Survey configuration did not authorize the synthetic service request (status $($rootAuthorized.Status))."
        }
        $rootHttp = Invoke-Soap "http://localhost:$httpPort/integrated/$serviceFile" $httpSoap
        if ($rootHttp.Status -ne 404) {
            throw "The Web Survey configuration did not reject HTTP service transport (status $($rootHttp.Status))."
        }
        Write-Output 'PASS: Web Survey configuration enforces HTTPS and shared-key authorization'
    }
}
finally {
    [Environment]::SetEnvironmentVariable('EPI_SYNTHETIC_WCF_KEY', $oldKey, 'Process')
    [Net.ServicePointManager]::ServerCertificateValidationCallback = $previousCallback
    try {
        if ($process -and -not $process.HasExited) {
            Stop-Process -Id $process.Id
            $process.WaitForExit()
        }
    }
    finally {
        [System.Data.SqlClient.SqlConnection]::ClearAllPools()
        try {
            if ($instance) {
                try {
                    $master = New-Object System.Data.SqlClient.SqlConnection "Data Source=$server;Initial Catalog=master;Integrated Security=True;Connect Timeout=10"
                    try {
                        $master.Open()
                        $command = $master.CreateCommand()
                        $command.CommandText = "IF DB_ID(@name) IS NOT NULL BEGIN ALTER DATABASE [$database] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$database]; END"
                        [void]$command.Parameters.AddWithValue('@name', $database)
                        [void]$command.ExecuteNonQuery()
                    }
                    finally { $master.Dispose() }
                }
                finally {
                    try {
                        & $localDb.Source stop $instance
                        if ($LASTEXITCODE -ne 0) { throw "Could not stop the isolated LocalDB instance $instance." }
                    }
                    finally {
                        & $localDb.Source delete $instance
                        if ($LASTEXITCODE -ne 0) { throw "Could not delete the isolated LocalDB instance $instance." }
                    }
                }
            }
        }
        finally {
            if ($fixtureDirectory -and (Test-Path -LiteralPath $fixtureDirectory)) {
                Remove-Item -LiteralPath $fixtureDirectory -Recurse -Force
            }
            if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
        }
    }
}
