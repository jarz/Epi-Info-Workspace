# Building the Epi Info workspace

## Scope

These are **compilation/restore baselines**, not certified deployment packages or passing end-to-end tests. Existing checked-in vendor/application binaries still participate in some legacy references. A fully source-only, clean-agent build remains a modernization milestone.

The workspace repository is checked out next to the six independent product repositories and tracks only shared tooling and documentation. Its scripts find the products in the workspace's parent directory (override with `-Root`). Build scripts do not commit changes, install SQL Server, run database scripts or publish anything. The separately invoked Survey API database probe publishes a DACPAC only to its own newly created LocalDB instance.

Cloud Contact Tracing is retired and its fork is archived. Cloud build and test commands below are retained as historical reference, not as an active release gate; they do not establish whether an existing deployment is in use.

## Prerequisites

Use Windows and PowerShell. Modern `dotnet build` alone is insufficient for the legacy ASP.NET/SSDT projects.

With explicit approval, Visual Studio Build Tools **2022 17.14.45** was installed on this machine with:

- `Microsoft.VisualStudio.Workload.ManagedDesktopBuildTools`
- `Microsoft.VisualStudio.Workload.WebBuildTools`
- `Microsoft.Net.Component.4.8.TargetingPack`
- `Microsoft.VisualStudio.Wcf.BuildTools.ComponentGroup`
- `Microsoft.VisualStudio.Component.TestTools.BuildTools`
- `Microsoft.VisualStudio.Component.SQL.SSDTBuildSku`
- `Microsoft.VisualStudio.Component.Azure.Waverton.BuildTools`

The installation completed without a requested reboot. Use the [Microsoft component reference](https://learn.microsoft.com/en-us/visualstudio/install/workload-component-id-vs-build-tools?view=vs-2022) to reproduce the workload selection. Installation is machine-wide and should be approved on shared hosts. The web test baselines discover an installation containing both MSBuild and VSTest, rather than requiring the Build Tools-specific test component ID; this also allows full Visual Studio installations with those tools.
Run `.\eng\tests\Test-WebTestPlatformDiscovery.ps1` to exercise discovery against isolated simulated installations; this does not verify a hosted runner.

Visual Studio 2026 Insiders is also installed locally. Its MSBuild successfully
built a classic net48 consumer referencing an SDK-style net48 library and
compiled the existing Web Enter solution. Default workspace discovery omits
`vswhere -prerelease`, so it continues to select the stable 2022 Build Tools.
An explicit Insiders selection built and tested Survey API and ran the Web
Survey and Web Enter test baselines locally. This does not validate every legacy
workload or the pinned hosted CI lanes.

The .NET 10 SDK is installed separately for this user at
`C:\Users\tim\.dotnet-sdk-10\dotnet.exe` (10.0.404). The installer did not
change the system or user PATH. To select it for an individual PowerShell
process, set `DOTNET_ROOT` to that directory and prepend it to `PATH`; use a
project-scoped `global.json` to select the SDK version. A .NET 10 console app
ran, an ASP.NET Core app built, and Visual Studio 2026 Insiders MSBuild built
the SDK-style net48 probe using that SDK. The first SDK invocation created an
ASP.NET Core development certificate; it was not trusted by these checks.
The Survey API portable authentication tests select this SDK through their own
`portable\global.json`; see the Survey API README for restore and test commands.
The legacy API continues to compile the shared authentication source into its
existing assembly, so its build does not depend on the .NET 10 SDK.
An isolated candidate using a portable project reference and type forwarding
passed local mixed-solution restore/build, 15 tests, package/Razor checks, a
precompiled-consumer check and hosted checks with candidate published binaries.
It is not applied; hosted toolchain and CI compatibility remain unverified.
The experimental Survey API modern host uses its own `modern\global.json`.

Bootstrap workspace-local tools:

```powershell
Set-Location C:\ei\Epi-Info-Workspace
.\eng\Initialize-Build.ps1
```

Web Survey additionally requires its pinned Node 22.23.5/npm 10.9.9 frontend
restore before building or publishing. From its repository root, run
`npm ci --ignore-scripts`, `npm run assets:restore`, and `npm run assets:test`.
This recreates the Bootstrap 4.6.2 and C3 0.7.15 CSS and JavaScript, D3 5.8.2
JavaScript, report jQuery 3.8.0, Migrate 3.6.0 and jQuery UI 1.13.3, the
report WordCloud script from `wordcloud` 1.1.1, SheetJS 0.20.3 and their
licenses at the site paths. WordCloud restoration retains seven site-specific
defaults and the web build checks its
generated script hash. The report route replaced vulnerable jQuery 1.12.4
with jQuery 3.8.0 and Migrate 3.6.0. The report's hosted synthetic chart,
WordCloud, dialog and Bootstrap tooltip checks pass in both service modes with
zero Migrate warnings. jQuery 3.8.0 is used because the current UI distribution
requires a version below 4.0.0. Bootstrap 4.6.2 is unsupported; report gadgets
and production deployments need further validation. npm reports a high ReDoS
advisory in the transitive `d3-color` package; asset restoration
applies that advisory's upstream parser fix to the served D3 bundle and fails
if the expected source patterns change; the web build checks the Bootstrap
CSS and JavaScript and patched D3 bundle SHA-256 hashes. npm audit still reports the vulnerable
package in `node_modules`, which is not published. Asset ownership migration
does not upgrade C3 or D3.

This downloads NuGet CLI **6.14.0** if missing, checks its Microsoft Authenticode signature/version, and restores the locked PackageReference bootstrap project for Microsoft's framework-reference packages **1.0.3** for 4.0, 4.5, 4.5.1, 4.5.2, 4.6 and 4.6.1 into the private global-packages layout beneath `scratch\framework-packages`. CI restores in locked mode. The script restores the caller's `NUGET_PACKAGES` value afterward, and leaves older local package copies untouched. The import hook uses only the official package targets, without importing bootstrap restore metadata into consumer projects or installing old runtimes or modifying machine reference directories. An installed 4.8 targeting pack covers the main desktop/survey projects.

## Commands

Build the five application/database solutions without Cloud:

```powershell
.\eng\Invoke-Build.ps1 -Repository Desktop,WebSurvey,WebEnter,SurveyApi,Database
```

Build all six primary solutions, including the retired Cloud project, for historical investigation:

```powershell
.\eng\Invoke-Build.ps1
```

Targeted validation:

```powershell
.\eng\Invoke-Build.ps1 -Repository WebSurvey,WebEnter -Rebuild
.\eng\Invoke-Build.ps1 -Repository WebSurvey -Configuration Debug
.\eng\Invoke-SurveyApiTestBaseline.ps1
```

To opt into a specific Visual Studio installation without changing default
discovery, pass its MSBuild executable to the build runner and its installation
directory to a web test runner. For example:

```powershell
$vs = 'C:\Program Files\Microsoft Visual Studio\18\Insiders'
.\eng\Invoke-Build.ps1 -Repository SurveyApi -MSBuild (Join-Path $vs 'MSBuild\Current\Bin\MSBuild.exe')
.\eng\Invoke-SurveyApiTestBaseline.ps1 -VisualStudioInstallation $vs
```

`Invoke-WebSurveyTestBaseline.ps1` and `Invoke-WebEnterTestBaseline.ps1` also
accept `-VisualStudioInstallation`. The explicit installation must contain both
MSBuild and VSTest. Set `DOTNET_ROOT`, `PATH` and a project-scoped `global.json`
separately when an SDK-style graph requires a particular .NET SDK.

The runner finds full-framework MSBuild through vswhere, restores exact existing application package declarations using NuGet v3, disables the obsolete in-build restore, and uses bounded MSBuild parallelism. It records both restore and compile exit codes, continues to inspect other solutions after a failure, and throws if any requested solution fails.

The build, inventory, Web Survey asset inventory and Web Enter view-package scripts also support Windows PowerShell 5.1 `-File` with their default paths. Run `.\eng\tests\Test-ScriptFileModeDefaults.ps1` to exercise file-mode defaults and explicit overrides using synthetic directories; it requires Visual Studio MSBuild discovery and Git.

### Package storage during modernization

Restored `packages` directories are build inputs obtained from NuGet, not source
artifacts. Web Survey and Survey API no longer track their old package payloads;
Web Enter, Web Survey and Survey API no longer depend on checked-in
`.nuget\NuGet.exe` or `.nuget\NuGet.targets`. Their repository-level `NuGet.Config`
files declare the public feed. Run the explicit restore/build commands above
before compiling. Existing local package folders are not deleted by this cleanup.
Product CI rejects newly committed package caches and obsolete restore binaries.
It also rejects tracked `bin` and `obj` files in the three web/API repositories.
The Survey API host restores EPPlus 4.0.5
from its declared package instead of a `bin` reference; its restored DLL matches
the previously tracked copy. A clean snapshot without Survey API `bin` or
`obj` inputs passed 15 tests, Debug and Release publish, a synthetic database
probe and hosted OAuth checks. Its Release website had the same file set and
bytes as the prior candidate apart from the rebuilt API DLL and PDB. These are
local checks, not hosted CI or production validation.
Web Survey's MVC host restores Unity 2.1.505.0 and Unity.Mvc3 1.1, matching its
previous published DLLs, and references the existing plugin/parser binaries in
`Epi.Web.CheckCodeEngine` rather than website `bin` copies. A fresh no-bin/obj
snapshot with a private PackageReference cache passed Debug and Release publish,
160 tests, Razor compilation, and synthetic WCF, mobile, manager and report
checks in both service modes. The published file set gained Antlr3.Runtime.dll;
other non-project binaries matched the previous published site. The plugin and
parser binaries remain tracked dependencies, and production and hosted CI
remain unverified. Incomplete old local package folders may be treated as
restored by NuGet; verify required files or use an isolated clean checkout
instead of deleting shared folders.
Web Enter also references existing plugin/parser binaries outside `bin` and
restores the previously published Unity 2.1.505.0 and Unity.Mvc3 1.1 DLLs.
Its WCF host uses a locked EF 6.5.2 PackageReference: before this change the
independently published WCF site omitted the configured SQL Server provider and
failed the synthetic database call. A fresh no-bin/obj candidate and the
applied product passed 168 tests and published MVC/WCF hosted checks. The
candidate also passed Debug and Release publish and all 42 Razor views. The
WCF package gained the provider and transitive Unity dependencies; MVC
non-project binaries matched the previous published baseline. Hosted CI and
production remain unverified.
For Desktop and the three web/API products, `repositoryPath=packages` places
legacy `packages.config` restores in the ignored repository-local folder.
PackageReference instead uses NuGet's global cache or `NUGET_PACKAGES`. Do not
pass `-PackagesDirectory` to mixed solution restores: it redirects both kinds
of restore and overrides the intended PackageReference cache.

Package-folder cleanup is separate from target-framework migration. The
maintained product repositories now have no tracked `packages.config` manifests
or committed NuGet `packages/` payloads. The archived Cloud Contact Tracing
fork retains 38 manifests and remains out of scope. This package migration does
not mean the classic applications run on modern .NET.

#### Classic web-host PackageReference migrations

| Project | Converted dependency set | Verification |
|---|---|---|
| Web Enter `Epi.Web` | The 32-entry manifest became 31 PackageReferences; the unused `NuGet.Core` entry was omitted. The host retains its older Unity 2.1.505.0 and CommonServiceLocator 1.0.0 assets through target-specific version overrides. | Release build, 168 tests, 42 compiled Razor views, and hosted WCF/MVC checks passed in [run 47905590197](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/47905590197). |
| Survey API `Epi.Web.SurveyAPI` | All 48 manifest entries became centrally versioned PackageReferences with a lock file. CodeDom 4.1.0 is restored as a package, so its targets no longer depend on a checked-in package-folder import. The portable graph retains Application Insights 2.23.0 while the classic host overrides to 1.2.3. | Release build, 15 tests, synthetic database, HTTPS submission, OAuth, browser and modern-proxy probes passed locally. The complete hosted workflow passed on [follow-up commit `5f23103`](https://github.com/jarz/Epi-Info-Survey-API/commit/5f23103091246bf30a3188d0857c069f6c4b01ac) ([run 47911827087](https://github.com/jarz/Epi-Info-Survey-API/actions/runs/47911827087)). |

From the Workspace checkout, restore and build a host with
`.\eng\Invoke-Build.ps1 -Repository WebEnter`, `-Repository WebSurvey`, or
`-Repository SurveyApi`. The corresponding test baseline scripts rebuild and
exercise the locked-PackageReference test projects. None of these builds
commits restore directories.

PackageReference conversions include Desktop's `Epi.Core.Interpreter`, Web
Enter's and Web Survey's `Epi.Web.Common`, DynamicForms, EF and business-logic
libraries, all three web/API test projects, Web Survey's MVC and WCF hosts,
Web Enter's MVC host, Survey API's Web API host, and Survey API's
`ConsoleApplication1`. They retain net48 and Newtonsoft.Json 13.0.4; Web Survey
Common also retains EPPlus 4.0.5. They use per-repository central versions and
track `packages.lock.json`. Their restores run in locked mode when `CI=true`.
Web Survey's initial MVC migration preserved its existing package versions and
tracked content files. Follow-up browser modernization removed unused Bootstrap
3, jQuery, jQuery UI, jQuery Validation and Unobtrusive package references,
their obsolete bundles and 55 retired browser/support files. The regenerated
locks contain none of those packages; the Release rebuild, 163 tests and
synthetic hosted WCF/MVC/browser probes pass. NuGet still reports the OData
version conflicts (`Microsoft.Data.OData` 5.8.4 against
`Microsoft.Data.Edm`/`System.Spatial` 5.6.2); these compatibility warnings
remain visible and are not suppressed.
Web Survey's clean restore, publish and Razor compilation passed, and its
published EPPlus binary matched the previous package asset. Web Enter's clean
restore, publish and Razor compilation passed after the DynamicForms conversion;
the Enterprise Library, MVC, WebPages and Newtonsoft.Json binaries in the
shared build output matched the previous baseline. The Enterprise Library DLLs
were not present in the published MVC site's bin directory before or after.
The EF conversion retained Entity Framework 6.5.2: provider binaries and
embedded EDMX metadata matched the earlier baseline, and local synthetic WCF,
MVC login and database checks passed after conversion.
The business-logic conversion retains Unity 4.0.1 and CommonServiceLocator 1.3;
the MVC site's Unity assets matched the previous baseline, and an isolated
candidate passed the same hosted checks. The converted MVC host preserves its
older Unity and CommonServiceLocator assets with target-specific version
overrides.
Web Survey business logic retains Unity 2.1.505.0 and CommonServiceLocator 1.0.
Its published MVC Unity and EPPlus binaries matched the prior baseline, and 160
tests and hosted checks passed. The MVC host now explicitly references the EF
SQL Server provider loaded by configuration: an earlier published MVC output
omitted it and failed the integrated database probe. The WCF host now references
EF 6.5.2 through a locked PackageReference; a published-site WCF probe that
failed before the change passed against both the isolated candidate and the
product publish. A VS 2022 locked restore and publish also passed locally.
Web Survey DynamicForms now declares its unchanged MVC 5.3.0 and WebPages 3.3.0
dependencies through PackageReference. Its isolated candidate passed published
MVC/WCF, database and browser checks, Razor compilation and 160 tests; the
applied project's lock matches the candidate, and its product publish and 160
tests passed, as did the product's hosted published-site checks.
Web Survey EF retains version 6.5.2; the isolated candidate's published
provider DLLs and three embedded EDMX resources matched the prior build, and its
published-site hosted checks passed. The product and dependent lock files match
the candidate, and product locked restore, publish, Razor and 160 tests passed.
The product's published MVC and WCF sites also passed the hosted checks.
This does not establish production
deployment compatibility or resolve older dependency risk.
For an intentional dependency update, restore locally without locked mode,
review the central version and lock-file changes together, then verify with
`MSBuild.exe <project.csproj> /t:Restore /p:RestoreLockedMode=true`.
PackageReference migration is complete for the maintained product repositories;
runtime, deployment and the other modernization gates remain outstanding.

It explicitly sets the standard `Disable_CopyWebApplication=true` property: redirecting OutDir would otherwise also attempt legacy website-content packaging. Separate Release packaging rebuilds with `Disable_CopyWebApplication=false` now succeed for both web products. Web Survey's rebuild required adding its secret-free root configuration template and correcting a stale `PublishReportResponse3.datasource` item to the existing `PublishReportResponse.datasource` file. Web Enter's rebuild succeeded after adding its secret-free root configuration template. The [Web Survey packaging log](artifacts/build/WebSurvey-packaging-review.log), [Web Survey published website](artifacts/bin/WebSurvey/Release/_PublishedWebsites/Epi.Web/), [Web Enter packaging log](artifacts/build/WebEnter-packaging-review.log), and [Web Enter published website](artifacts/bin/WebEnter/Release/_PublishedWebsites/Epi.Web/) are retained for inspection. The Web Enter packaging build completed with zero errors and 310 compiler/MSBuild warning entries. Both templates leave deployment keys and connection strings blank; successful packaging is not deployment validation. Each standard build result records `RestoreAndCompilationOnly`.

Web Enter now uses Newtonsoft.Json 13.0.4 from NuGet in the MVC app, common library, DynamicForms.Core, and test project. The checked-in `bin` copy was removed, and the web configuration redirects Newtonsoft.Json references to assembly version 13.0.0.0. Its Web API and CORS packages are aligned on 5.2.9, with application references sourced from NuGet rather than stale checked-in binaries. The EDMX project now uses Entity Framework 6.5.2, with EF6 namespaces in its generated context and T4 template; both the MVC app and WCF host register the SQL Server provider. The web app directly references the EF6 provider assemblies so the published package includes them.

### Web Enter Razor compilation gate

The normal solution build does not compile Razor (`MvcBuildViews` defaults to `false`). From Workspace, run the following in Windows PowerShell with the local hosted-probe prerequisites:

```powershell
.\eng\Invoke-WebEnterTestBaseline.ps1 -IncludeSolutionBuild
$site = .\eng\Test-WebEnterViewPackage.ps1 -IncludeWcf
$wcf = Join-Path (Split-Path $site -Parent) 'Epi.Web.WCF.SurveyHost'
.\eng\Invoke-WebHostedWcfProbe.ps1 -Product WebEnter -PublishedMvcDirectory $site -PublishedWcfDirectory $wcf
```

The [package check](eng/Test-WebEnterViewPackage.ps1) creates a fresh Release website under `artifacts\validation`, compares its MVC/Razor/WebPages and EF6 provider binaries with the restored NuGet assemblies, rejects the obsolete MVC 4 helpers, and checks that every source view has a compiled Razor marker. It resolves assemblies from either `packages.config` restores or the `project.assets.json` generated by locked PackageReference restore. With `-IncludeWcf`, it also packages the WCF host and checks its EF assemblies. It returns the published MVC site path. Pass only fresh, **unconfigured** packages to the hosted probe; it uses their binaries, views and root templates plus synthetic settings, not deployment credentials.

On the MVC 4 baseline `efc9ab7`, all 42 views compiled, with CS1702 warnings about MVC 4.0.0.0 versus 4.0.0.1. At `62d6f62`, a clean source export using MVC 5.3.0 and Razor/WebPages 3.3.0 built in Release, passed all 167 tests and precompiled all 42 views. The MVC version warnings no longer appeared. The MVC 4 package with its shim and the MVC 5 package without it selected the same desktop/mobile login views under alternating user agents in both service modes. This tests server-rendered HTML, not JavaScript or device UX.

`-SkipRestore` is only for a previously restored workspace; result JSON explicitly records it. `-OutputDirectory` changes the **log/result** directory, not the binary directory.

Default outputs:

- Logs and per-repository JSON: [artifacts/build](artifacts/build/).
- Isolated compiled outputs: [artifacts/bin](artifacts/bin/), under repository/configuration subdirectories.
- Initial baseline and recovery logs are retained separately from [final Release verification logs](artifacts/build/final/) and [Debug verification logs](artifacts/build/verified-debug/).

SSDT also has its own project output conventions; the database DACPAC can be found beneath the database project's `bin\Release` directory. Building a DACPAC never invokes Publish here.

## Verified matrix

| Primary solution | Release restore / compilation | Qualification |
| --- | --- | --- |
| Desktop | Passed | Installer not selected by normal Release configuration; the isolated `Tests` project builds on .NET Framework 4.8, but its legacy map smoke test is ignored because a failed map load opens a modal dialog and the test has no success assertion; both orphaned WPF projects now build directly on .NET Framework 4.8 but remain out of solution |
| Web Survey | Passed with MVC 5.3.0 / Razor-Web Pages 3.3.0 / EF 6.5.2 | Release rebuild and Razor view compilation pass; **162/162 tests** and synthetic hosted WCF/MVC, survey-entry and manager CSV-export probes pass with EF 6. Production database compatibility and deployment remain unvalidated. |
| Web Enter | Passed with MVC 5.3.0 / Razor-Web Pages 3.3.0 / EF 6.5.2 | Release rebuild, **168/168 tests**, 42 packaged Razor views and synthetic hosted WCF/MVC probes pass in both data-service modes. Production database compatibility, live identity providers and deployment remain unvalidated. |
| Survey API | Passed with MVC 5.3.0 / Razor-Web Pages 3.3.0 / Web API 5.3.0 / EF 6.5.2 | API and console client target .NET Framework 4.8; EPPlus 4.0.5 is restored from NuGet. Isolated IIS Express tests exercised Razor and an HTTPS response submission backed by LocalDB. Production hosting, production database compatibility and other response workflows remain unvalidated |
| Database | Passed; DACPAC produced | Schema provider is SQL Server 2012; deployment/data migration not validated |
| Cloud Contact Tracing | Passed | Release compilation succeeds with Azure Cloud Services 2.9 build tools installed; no Azure deployment was attempted |

All six Release solutions were rerun together; see the [final verification logs](artifacts/build/final/). The changed Web Survey and Web Enter graphs also passed **Debug Rebuild** with restore, using [Debug verification logs](artifacts/build/verified-debug/). The five application entrypoint assemblies and database DACPAC were checked for existence and nonzero length in their isolated output directories.

Cloud compilation blockers found during recovery are resolved:

- Azure Cloud Services 2.9 targets are now provided by the installed Waverton build-tools component.
- Stale bin-folder references were replaced with source project references, and the MVC 4 / Newtonsoft references now point to declared NuGet packages.
- The packaged `Unity.Mvc3` 1.2 binary expects Unity 2.x and does not provide the `RegisterControllers` extension used by the app. The bootstrapper now registers controllers using the existing Unity 4 convention API and the matching MVC integration package.

No fake Azure targets, missing-service stubs, or success-shaped skips were added. A successful build validates compilation, not a deployable Azure Cloud Services package, hosted service configuration, credentials, or runtime connectivity.

## Tests and operational validation

The focused Desktop numerical baseline restores the Desktop solution and test packages, builds `Epi.UnitTests` against the current source projects, and runs the 5,000-row binomial fixture, 100 2x2 reference tables, 100 linear-regression cases, and 100 logistic-regression cases under MSTest:

```powershell
.\eng\Invoke-DesktopNumericalBaseline.ps1
```

Run `eng\Initialize-Build.ps1` first if the workspace toolchain or private legacy targeting assemblies are not ready. The runner writes timestamped restore/build/VSTest logs, a TRX file, and a JSON summary under `artifacts\tests\Desktop\`. The numerical tests read fixtures directly and do not require the dashboard loader, Jet, or legacy configuration. Existing numeric tolerances are preserved, including the binomial upper-confidence-limit tolerance of one.

Independently verify all six binomial probability columns and both confidence-limit columns with Python 3.8 or later's standard library:

```powershell
python .\eng\tests\Verify-DesktopBinomialFixture.py
```

This calculates binomial masses and inclusive/exclusive tails with exact integer arithmetic, and checks the fixture's doubled-smaller-inclusive-tail convention within 0.000000000051. It also checks the Clopper-Pearson 95% limits, scaled by the number of trials and rounded to the nearest integer (ties to even), using exact binomial-tail inequalities at the rounding boundaries. It does not verify the other numerical fixtures.

Independently check the linear-regression fixtures with Python 3.8 or later:

```powershell
python .\eng\tests\Verify-DesktopLinearFixture.py
```

For each of 100 input datasets, this solves the ordinary least-squares normal equations with exact rational arithmetic and checks coefficients, standard errors, variable F statistics and core ANOVA statistics within half the last printed decimal unit. Squared standard errors are checked without approximating square roots. It also checks p-values and t confidence limits using the [NIST F-distribution relationship](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3665.htm) and [DLMF incomplete-beta expansion](https://dlmf.nist.gov/8.17.E8) in floating point, allowing 0.51 of the last printed decimal unit for numerical error.

Independently check the 2x2 fixture with Python 3.8 or later:

```powershell
python .\eng\tests\Verify-DesktopTwoByTwoFixture.py
```

This reconstructs 100 tables and checks all 16 statistics per table. Pearson, Mantel and Yates statistics, odds/risk ratios, and Fisher probabilities use exact integer or rational arithmetic; chi-square p-values and Wald limits use standard-library floating point. The one-sided Fisher value is the smaller inclusive tail, and the two-sided value sums tables whose probability is no greater than the observed table's. Conditional Fisher odds-ratio confidence limits are checked with exact noncentral-hypergeometric tail inequalities within 0.000000001. Other values are checked within 0.000000000051, except Fisher probabilities within 0.0000000005.

Independently check the logistic-regression fixtures with `python .\eng\tests\Verify-DesktopLogisticFixture.py`. It fits 100 datasets using Newton's method in floating point and checks 1,800 coefficient, Wald-statistic, p-value, odds-ratio and 95% confidence-limit values within 0.002 absolute error. The observed maximum difference is approximately 0.001743; the historical reference values are not all rounded to the converged estimates. The Desktop logistic baseline also checks all 300 fixture Wald statistics against the square of the product's Z scores.

Run focused verifier regressions with `python .\eng\tests\Test-DesktopFixtureVerifiers.py`.

The broader Desktop unit baseline runs those four numerical methods plus six synthetic optimizer/logistic/Cox tests, a Cox no-graph regression test, three statistics boundary/date tests, 23 check-code/form-metadata tests, 16 in-memory form-template reader cases, eight chart-renderer option-adapter tests and three MongoDB date tests: **64 tests total**. It requires a Desktop revision containing the optimizer and Cox graph-state regression tests, such as [fork `master` at `ce410f53`](https://github.com/jarz/Epi-Info-Community-Edition/commit/ce410f5377edd919e8052830f80a017308c41bf1).

```powershell
.\eng\Invoke-DesktopUnitBaseline.ps1
```

Add `-IncludeRowFilterTests` to require both legacy row-filter constructor tests, for **66 tests total**. They exercise typed parameter construction, SQL preservation and null rejection. The switch remains opt-in for older revisions that lack the row-filter tests.

The synthetic numerical tests check ordinary logistic regression, matched strata with one case and one or two controls, and a Cox model against independently derived likelihoods. They also check that the optimizer retains consistent results for a small non-improving step and rejects a near-singular final information matrix. A separate Cox regression checks that null, empty and whitespace graph lists clear previous plot state in both input paths, that nonempty lists are retained, and that no-graph execution produces results. It checks state before execution so a regression cannot open the legacy plot dialog; graph rendering itself is not tested. The historical matched-logistic fixture test remains skipped because its expected-result CSVs are missing; these synthetic examples do not establish fixture provenance or validate every matched or survival model.

The check-code tests parse documented Epi Info 7 User Guide (chapter 13) examples and every check-code block in the checked-in templates with the compiled Enter grammar, assert grammar-grounded rejections, and run documented examples (arithmetic precedence, BMI, concatenation, IF/ELSE with HIDE/UNHIDE, CLEAR/GOTO, DEFINE) through the real Enter interpreter with a recording host. Local Desktop revision `fc699be3` also tests date literals and date-field comparisons under fixed en-US and en-GB cultures. It verifies the current culture-dependent interpretation, not a culture-independent date format or all locales. Local revision `91212c3e` checks a GLOBAL variable shared and updated across synthetic parent/child interpreter scopes; it does not exercise related-form UI. The form-metadata tests compare a new project document with the checked-in XML `.prj` samples and check that the checked-in templates satisfy the MakeView template loader. The form-template reader tests use an in-memory workbook; the chart-adapter tests round-trip supported renderer settings and reject invalid enum values without creating UI controls. The MongoDB date tests read in-memory BSON documents through the `Epi.Data.MongoDB` wrapper in fixed time zones, so they need no server and still detect the date shift on a UTC machine. They also pin the cross-zone behavior: a US Eastern midnight read in US Pacific is 21:00 the previous day. These tests need no Jet/ACE, UI, MongoDB server or machine configuration. The runner fails on zero discovery, any failure, a missing required test or class, unexpected selected-test totals, or a chart/reader/selected row-filter class count change. PERMANENT storage and full `.prj` loads are not part of this unit baseline.

After building the Desktop test assembly, run the separate PERMANENT-variable probe:

```powershell
.\eng\Invoke-DesktopPermanentVariableProbe.ps1
```

It compiles an x86 process with the Desktop test output and recording host, creates an empty synthetic configuration in a fresh temporary directory, and checks definition, persistence, interpreter reload, read, update and `UNDEFINE`. It also verifies that a failed persisted deletion reports an error without removing the in-memory variable. The [Epi Info 7 User Guide](https://stacks.cdc.gov/view/cdc/40256) describes PERMANENT values as retained until reassigned or undefined. At local Desktop revision `4992dc7a`, `UNDEFINE` removes the saved PERMANENT variable before removing it from scope; before that fix it reappeared after reload. The probe verifies the active configuration path before and after the operations and removes the staged files on success or failure. It does not use or change an existing application configuration. This is not an interactive UI or production-data test.

These are focused tests, not certification of the entire legacy test project. Other tests still depend on dashboard/data-loading behavior, Jet and legacy configuration paths. Before shipping, isolate and repair those tests, add synthetic-data integration coverage, and run the complete supported suite. See [the modernization plan](MODERNIZATION.md).

The Cloud metadata test project also has a focused, reproducible subset:

```powershell
.\eng\Invoke-CloudMetadataBaseline.ps1
```

It builds the test project with web packaging disabled and runs 17 metadata/model/controller tests that use local objects and fakes. It explicitly excludes tests requiring absent `C:\junk` JSON fixtures or a live metadata service, four property-count tests whose pinned counts disagree with the current API types, and a DAO test with no active assertions. These exclusions are recorded in the JSON result; the subset is not a claim that the full Cloud test project passes.

The Cloud resource tests run independently:

```powershell
.\eng\Invoke-CloudResourceBaseline.ps1
```

This verifies both the direct resource-manager lookup and the product resource-provider lookup.
`ResourceTests` is the first packages.config-to-PackageReference migration and keeps its two MSTest versions unchanged in `Cloud Enter\Directory.Packages.props`. In Community Edition, the existing `Epi.Data.EpiWeb` Newtonsoft.Json PackageReference is also centrally versioned in the repository-level `Directory.Packages.props`. Both projects restored and built; the Desktop numerical baseline passed 4/4 after its centralization.

Desktop's standalone `Epi.UnitTests` and `Tests` projects now use locked
PackageReference and copy their MSTest adapters to their output directories.
`Epi.UnitTests` retains MSTest 2.2.10; a local CI-style invocation discovered
70 tests (67 passed, three skipped). The separate `Tests` project retains
MSTest 1.1.18 via version overrides; its single map test is discovered but
remains ignored. Both projects passed locked restore and fresh-output builds;
hosted CI has not yet verified the workflow changes.

The Cloud Cosmos project has a local wildcard-comparison test that can be run without a Cosmos account:

```powershell
.\eng\Invoke-CloudCosmosBaseline.ps1
```

It intentionally runs only the one test compiled into that project. The separate Cloud WebJob tests call Service Bus and SQL, and the publish/republish test controls a remote WebJob; those integration tests were not run.

Before retirement, the Cloud fork's [`local-validation.yml`](https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/.github/workflows/local-validation.yml) ran these same three focused baselines on `windows-2022` for pushes to `master`, pull requests and manual dispatch. It checked out the product revision under test and pinned the Workspace test harness, used read-only repository permissions, and uploaded only the test TRX/JSON summaries. It restored Cloud solution packages and built the three test projects; it was **not** a full Cloud solution or deployment validation and did not contact Service Bus, Cosmos DB, SQL or production services. The metadata exclusions above remain excluded.

The Web Survey MVC unit tests now run on .NET Framework 4.8:

```powershell
.\eng\Invoke-WebSurveyTestBaseline.ps1
```

`Epi.Web.Test` uses NuGet NUnit 5.0.0 and NUnit3TestAdapter 6.3.1, with hand-written fakes for `ISurveyFacade` and HTTP context. The runner requires exactly **160** discovered, executed and passing tests. They cover controller behavior, form rendering and response JSON, source-table mapping, display modes, view assets and mounted-application URL generation, plus 49 tests for key material, the admin key, key rotation and WCF service authentication (see [Web key material](#web-key-material)). Database and hosted service paths, email, the built-in mobile mode with a browser override, and hosted Razor/browser behavior remain outside this unit suite. `Epi.Web.Test` is not part of the solution, so the solution build does not compile it.

The Web Survey, Web Enter and Survey API baseline runners accept either
`packages.config` or locked PackageReference test projects. The latter restore
to the normal global package cache and use the adapter copied into the test
output. The local product test projects now use PackageReference; their
locked-mode baselines pass 160, 168 and 15 tests respectively under both VS
2022 Build Tools and VS 2026 Insiders. Their local workflows pin the published
compatible test baseline at Workspace revision `30e76a5`. Survey API and Web
Survey hosted workflows also pin that revision; Web Enter's current workflow
pins `b494298`, which adds PackageReference-aware MVC package checking. The host
migrations and hosted results are recorded above and in
[MODERNIZATION.md](MODERNIZATION.md).

The [Web Survey browser inventory](WEB-SURVEY-BROWSER-ASSETS.md#current-verification) includes a separate offline Edge check and a report of non-JS/CSS content (including fonts and templates). With Edge, Node 20+ and the locked dependencies in `eng\browser-tests` installed, run `node .\eng\browser-tests\web-survey-manager-smoke.js`. The check exercises the manager's local layout scripts and report-warning dismissal, not a hosted report/export flow.

The Web Enter MVC unit tests also run on .NET Framework 4.8:

```powershell
.\eng\Invoke-WebEnterTestBaseline.ps1 -IncludeSolutionBuild
```

`-IncludeSolutionBuild` first rebuilds `Epi Info Web Enter.sln` in Release as a build baseline; omit it to build only the test project and its project references. `-WebEnterDirectory` selects a checkout other than the sibling `Epi-Info-Web-Enter`, and `-ArtifactsDirectory` (default `artifacts`) relocates all output. `packages.config` dependencies restore from nuget.org into the checkout's ignored `packages` folder; PackageReference uses the global NuGet cache or `NUGET_PACKAGES` when set. Binaries go to `artifacts\bin\WebEnter\` and `artifacts\bin\WebEnterTests\`; [IsolatedIntermediates.targets](eng/IsolatedIntermediates.targets) redirects build intermediates to `artifacts\obj\`. Logs, the TRX and a JSON result (including the exclusion list) go to `artifacts\tests\WebEnter\`.

Like Web Survey, `Epi.Web.Test` uses NuGet NUnit 5.0.0 and NUnit3TestAdapter 6.3.1 with hand-written fakes for `ISurveyFacade` and the HTTP context, uses synthetic data only, and is not part of the solution. Its 168 tests include 81 controller/helper/form cases, including MVC binding of posted text and numeric fields on existing desktop and mobile survey forms; 62 cover key material, admin keys, password salts, key rotation and data-service authentication (see [Web key material](#web-key-material)); 24 exercise Forms and Windows login and the SAMS callback using synthetic identity, HTTP responses and signing keys; and one uses an injected organization DAO fake to verify Publisher rejects a non-member without persistence. The runner fails on zero discovery, a change from 168 tests, or any failure, and lists each failed test with its message. Excluded and recorded:

- `Epi.Web.SurveyManager.Test` (legacy persistence tests use SQL; separate stale project outside the solution).
- Survey-service (WCF) and check-code paths: Home POST `Index`/`Edit` and `GetSettings`/`SaveSettings`, `SurveyController`, `FormResponseController`, Final POST and `EIWSTController`.
- `AdminOrganizationController`, `AdminUserController`, live Active Directory/SAMS and password reset email.
- SMTP: the Home, EIWST and Post `Notify` actions.
- `FormsAuthentication` paths that need an IIS-hosted request: all LogOut/SignOut actions and the invalid-user-id branch of `SurveyHelper.GetDecryptUserId`.
- `Epi.Web.SurveyManager.Client` (interactive WCF client) and `Global.asax` Unity/WCF startup.

The suite records current behavior, including the `Erorr` token returned by a failed response unlock. Known product issues not covered: `PostController.UnescapeCodes` passes a position where `Substring` expects a length, corrupting input with two or more escapes; the solution's Newtonsoft.Json 6.0.6 reports advisory NU1903.

Survey API now has a focused NUnit baseline:

```powershell
.\eng\Invoke-SurveyApiTestBaseline.ps1
```

The 15 tests cover API-key format and matching, HTTPS enforcement, missing/malformed credentials, and the authenticated `SurveyId` requirement. They use only synthetic keys and local `HttpMessageHandler` requests. MVC 5.3.0, Razor/Web Pages 3.3.0 and Web API 5.3.0 (with Web API Client 6.0.0) resolve consistently from the declared NuGet packages. Survey API and its console client use Newtonsoft.Json 13.0.4; the API uses Microsoft.Owin 4.2.3, ASP.NET Identity 2.2.4, Bootstrap 3.4.1, jQuery 3.7.1, and jQuery Validation 1.21.0 to replace versions flagged by NuGet advisories. The latest restore reports no NU190x advisories for this solution. The API and console client target .NET Framework 4.8; the API uses CodeDom 4.1.0. The optional browser smoke described below replaces the earlier one-off UI check. Application Insights telemetry configuration is not covered.

The database probe requires Windows PowerShell, SQL Server LocalDB, Visual Studio's SqlPackage, and Release builds of SurveyApi and Database:

```powershell
.\eng\Invoke-Build.ps1 -Repository @('SurveyApi','Database') -Configuration Release -SkipRestore -Rebuild
.\eng\Invoke-SurveyApiDatabaseProbe.ps1
# To retain a new, isolated synthetic database for inspection:
.\eng\Invoke-SurveyApiDatabaseProbe.ps1 -KeepDatabase
```

Each run creates a uniquely named LocalDB instance and deploys the complete Database project's DACPAC, with generated synthetic keys and rows. It tests repository lookup and organization-key decryption, authenticated handler lookup and rejection, missing surveys, surfaced data and database connection errors, Entity Framework response insert/read/update, and a synthetic answer sent through the real in-process Web API routing/controller/DAO pipeline. It also checks DELETE authentication, invalid and missing IDs, the failure when status zero is absent, and the successful status-zero mutation and response message. It does not host IIS or exercise OAuth. By default the probe drops only its own database and removes its own instance; `-KeepDatabase` retains both after success and prints their names and the synthetic configuration location. On failure it also removes the generated fixture directory and attempts to remove its instance even if database cleanup fails. Connect using Windows authentication and the printed `(localdb)\...` server and database names. No existing instance or database is reused. Successful-run logs and synthetic configuration are under `artifacts\tests\SurveyApiDatabase`; never use these generated keys in production.

After building Survey API and Database, `.\eng\tests\Test-SurveyApiDatabaseCleanup.ps1` separately verifies cleanup after intentionally failed compilation and deployment, using a temporary copy and an invalid synthetic DACPAC.

The experimental .NET 10 Survey API host can be tested separately. First build
the legacy SurveyApi and Database projects in Release and build the modern
host in Release using its pinned SDK. Then, from PowerShell 7.4 or later:

```powershell
.\eng\Invoke-SurveyApiModernProbe.ps1 -DotNet 'C:\path\to\dotnet.exe'
```

The probe also requires Windows PowerShell, LocalDB and SqlPackage. It starts
the actual modern host over loopback HTTPS with a temporary self-signed
certificate, bypassed only by its test client. It compares selected POST error
responses, successful response shape and database mutations against legacy
Web API using disposable synthetic data, including Unicode, escaped controls,
and numeric answers. It compares UTF-8 and Unicode BOMs with and without an
explicit UTF-8 charset. An unavailable database also
produces HTTP 500 rather than a successful response. It attempts
to remove its unique database, LocalDB instance and fixture, including when
database cleanup fails.
Pass `-HostDll` with the absolute path to the published host DLL to exercise
publish output instead of the default Release build output.
The modern test project also forwards enabled- and disabled-pilot requests over
loopback HTTPS to a synthetic backend, pinning its temporary certificate only in
the test client. It checks request path, query, host, headers and body as well as
the response, including authenticated JSON null, quoted-charset, and malformed
byte fallback. The real-IIS probe compares malformed and mislabeled requests
against the legacy API and verifies their database effects.
The product's README documents the opt-in dispatch, HTTPS requirement,
configuration and rollback. This local probe and the product's new modern
test step do not establish full parity, production readiness, or hosted CI
success; the local product workflow pins a Workspace revision with this probe,
but does not run it in CI.

For the complete repeatable Survey API validation in one command, run:

```powershell
.\eng\Invoke-SurveyApiValidation.ps1
```

It builds the API and database projects, runs the 15-test unit baseline, provisions a synthetic LocalDB for the database probe, discovers the existing HTTP.sys certificate on HTTPS port 44300, and runs the hosted HTTPS/OAuth probe. It removes the temporary Identity database, synthetic API database and LocalDB instance, generated fixture files, and temporary IIS site. Use `-SkipBuild` only when the Release API and DACPAC outputs are already current; unit tests still run. The browser smoke is optional; Application Insights telemetry is not tested.

To also test fallback to the real synthetic IIS Express API, build the modern
test project in Release with its pinned SDK, then run from the workspace in
Windows PowerShell:

```powershell
Push-Location ..\Epi-Info-Survey-API\modern
dotnet test .\Epi.Web.SurveyAPI.Modern.Tests\Epi.Web.SurveyAPI.Modern.Tests.csproj --configuration Release
Pop-Location
.\eng\Invoke-SurveyApiValidation.ps1 -SkipBuild -IncludeModernProxySmoke
```

The explicit test runs the modern application on loopback Kestrel and forwards
to IIS over HTTPS with test-only certificate pins and hostname checks. It
compares enabled and disabled `/Token` responses, checks authenticated JSON
`null` fallback, rejects an incorrect backend pin and hostname, and verifies a
forwarded `text/plain` submission in the synthetic database. It also checks
untrusted HTTPS and spoofed-forwarder HTTP ingress. The null request returns
the legacy HTTP 500. The test does not change certificate stores, validate
production trust, or prove full contract parity. `-SkipBuild` requires current legacy Release
outputs; omit it if the API and database have not been built.

To include the browser smoke, install Node.js 20 or later and Microsoft Edge, then install the locked browser-test dependencies and run the same validation with the extra switch:

```powershell
Push-Location .\eng\browser-tests
npm ci --ignore-scripts
Pop-Location
.\eng\Invoke-SurveyApiValidation.ps1 -IncludeBrowserSmoke
```

The test visits the synthetic site's local HTTP home page, checks that jQuery and Bootstrap load and execute, and explicitly loads jQuery Validation to verify its required rule rejects an empty value and accepts a value. The page itself does not load that validation script. External browser requests and WebSockets are blocked; telemetry behavior and production hosting are not tested. Browser checks use the same temporary site and cleanup as the hosted probe; the hosted API and OAuth checks still use HTTPS.

To repeat the hosted check, first retain a synthetic database with `Invoke-SurveyApiDatabaseProbe.ps1 -KeepDatabase`, then pass the 12-character suffix printed in its LocalDB names and configuration directory, plus the thumbprint of the localhost certificate already bound to the HTTPS port:

```powershell
$testId = '<12-character ID printed by the database probe>'
.\eng\Invoke-SurveyApiHostedOAuthProbe.ps1 `
    -Server "(localdb)\EpiSurveyApiTest_$testId" `
    -Database "EpiSurveyApiSynthetic_$testId" `
    -ProbeConfigPath ".\artifacts\tests\SurveyApiDatabase\$testId\SurveyApiDatabaseProbe.exe.config" `
    -CertificateThumbprint '<40-character certificate thumbprint>'
```

The hosted runner requires Windows PowerShell, IIS Express, Visual Studio's C# compiler, a Release Survey API build, and the existing localhost HTTPS certificate binding (port 44300 by default); it does not change machine-level HTTPS bindings. It accepted a synthetic HTTPS response with HTTP 201 and persisted the answer, and rejected HTTP API requests, an incorrect API key, and an unknown survey. The OAuth token endpoint rejected HTTP and an unauthorized client; with an explicitly configured, isolated `DefaultConnection` and a synthetic Identity user, its password grant issued a bearer token over HTTPS and rejected an incorrect password with `invalid_grant`. A temporary protected Web API probe confirmed that the issued token authenticates through the host's bearer middleware. The runner removes its temporary Identity database and hosted site, but leaves the retained synthetic API database for inspection. The checked-in host configuration does not define `DefaultConnection`, although `ApplicationDbContext` uses that name, so production Identity database configuration remains unverified. Account-management actions in `AccountController` are commented out; the synthetic user was seeded directly, and no production account endpoint was exercised. Telemetry assemblies were excluded from the temporary site. No production IIS configuration or external services were exercised.

With the same prerequisites, `.\eng\tests\Test-SurveyApiHostedPath.ps1` verifies the hosted probe from an isolated path containing spaces and cleans up its synthetic database and files.

Web Survey and Web Enter also have a synthetic hosted WCF data-service probe:

```powershell
.\eng\Invoke-Build.ps1 -Repository @('SurveyApi','Database','WebSurvey','WebEnter') -Configuration Release -Rebuild
.\eng\Invoke-WebHostedWcfProbe.ps1 -Product WebSurvey
.\eng\Invoke-WebHostedWcfProbe.ps1 -Product WebEnter
```

To test published sites rather than the default source sites with shared build
output, pass `-BinaryDirectory <build-output>`, `-PublishedMvcDirectory
<published-mvc-site>`, and `-PublishedWcfDirectory <published-wcf-site>`.
The shared output still supplies the test client; each published site's own
`bin` supplies its hosted application.

In addition to the build prerequisites, these commands need Windows PowerShell, IIS Express, LocalDB, SqlPackage and an existing localhost certificate bound to HTTPS port 44300. The probe does not alter the binding. It reuses the Survey API database fixture, generates deployment keys and configuration, and hosts the real WCF data service in a temporary IIS Express site. Each product's real authenticated client reads a seeded response and rejects an unknown response; missing or incorrect SOAP keys are rejected, and an HTTP request with the correct key receives 404. A temporary MVC test application invokes the product's actual startup and uses a synthetic controller to resolve the real service through its dependency container. Both external WCF and integrated in-process modes read the same seeded and missing responses; integrated mode does not exercise SOAP authentication. The test application uses a localhost-and-port-scoped certificate pin in its own application domain, not machine-wide certificate trust. The synthetic database, instance and sites are removed. Web Survey's project references now prevent an old checked-in data assembly from overwriting the fresh build; both products' `HasResponse` queries now construct their GUID before the Entity Framework query. The publish-host templates declare the connection-string names needed by the respective data-access code.

For Web Survey, the probe submits the synthetic `Home/{surveyid}` form, follows the start redirect, and verifies the first survey form for desktop and Android user agents in both service modes. It then posts a synthetic answer and checks the completion redirect, completed status, and persisted answer in both response XML and JSON. Synthetic settings select classic and blue themes, configured home/footer logo URLs, and metrics script/pixel URLs. Headless Edge uses Android user-agent, viewport and touch emulation to verify those settings and submit the survey in both service modes; test-only analytics stubs are fulfilled locally and other non-local browser requests are blocked. This is not a physical-device or production-analytics test. The synthetic Database-Web schema includes the nullable `ResponseJsonSize` and `ResponseJson` columns expected by the Web Survey response model.

In both modes, the Web Survey probe also seeds a manager and a report with synthetic chart and WordCloud gadgets in the isolated database. Its [manager browser check](eng/browser-tests/web-survey-manager-report-export.js) verifies the local SheetJS script and a generated XLSX template, opens the report, verifies the gadgets render, and verifies the downloaded CSV filename, metadata header and persisted synthetic answer. Only the temporary MVC test host provides fixture sign-in; it requires a loopback request and a per-run credential. This does not test all stored gadgets, a production identity provider or the bulk-email workbook.

The Web Survey browser checks require Node.js 20+, Microsoft Edge, and the locked dependencies in `eng\browser-tests` (`npm ci --ignore-scripts`). `Invoke-WebCiValidation.ps1 -Product WebSurvey` checks the browser prerequisites and installs those dependencies.

For dependency removal checks, point the probe's `-BinaryDirectory` at the full solution's fresh Release output. Reusing an output directory can pick up DLLs left by earlier builds even when their references have been removed.

The Web Survey project restores MVC 5.3.0, Razor/Web Pages 3.3.0, Entity Framework 6.5.2, and all four Microsoft.AspNet.WebApi packages at 5.2.9 from NuGet. Its MVC, Razor, Web Pages and helper references use package assemblies rather than the old checked-in MVC 4 binaries; `Microsoft.Web.Mvc.FixedDisplayModes` is no longer used. The EDMX context and T4 template use EF6 namespaces, and the application and WCF host configs register the EF6 SQL Server provider. The application views compile in the Release build. The **160/160** unit baseline and synthetic hosted probe passed with EF6, including response read/write and manager report/export operations in external WCF and integrated modes; production database compatibility, schema migration and deployment remain unvalidated. The app, Common and test projects pin Newtonsoft.Json 13.0.4. The root `Epi.Web\Web.config` is a secret-free template: its blank keys and encrypted connection strings must be configured for a deployment. It defaults to integrated mode; external mode requires an HTTPS client endpoint and shared key. See the [product configuration guide](https://github.com/jarz/Epi-Info-Web-Survey#configuring-web-survey) and [key rotation guide](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web.KeyRotation/README.md). Never replace keys in an existing deployment without coordinating re-encryption.

The template contains these redirects under `runtime/assemblyBinding` (namespace `urn:schemas-microsoft-com:asm.v1`). For an existing deployment, merge them into its configuration while preserving other settings:

| Assembly | Public key token | `oldVersion` | `newVersion` |
| --- | --- | --- | --- |
| `System.Web.Http`, `System.Web.Http.WebHost`, `System.Net.Http.Formatting` | `31bf3856ad364e35` | `0.0.0.0-5.2.9.0` | `5.2.9.0` |
| `Newtonsoft.Json` | `30ad4fe6b2a6aeed` | `0.0.0.0-13.0.0.0` | `13.0.0.0` |

Each assembly needs its own `dependentAssembly` entry with neutral culture. Web API 5.2.9 requests Newtonsoft.Json assembly 6.0.0.0; use the redirect to bind those requests to the deployed 13.0.4 package (assembly version 13.0.0.0). Verify that the deployment supports .NET Framework 4.8 and review its ASP.NET compilation target separately. Validate the resulting configuration in the intended environment; the synthetic probe does not establish what is deployed.

For Web Survey, the MVC check uses the template with synthetic settings, invokes a real home action through a test-only route, and checks its rendered view plus the template's data-service HTTPS and shared-key behavior. Its other MVC integration checks use a synthetic controller. Web Enter's probe populates the actual root template with synthetic settings, renders the real login view, and submits valid and invalid Forms passwords in external and integrated data-service modes. A test-only authorized action confirms the real auth cookie and user session survive a second request after successful sign-in. The probe also exercises the facade's mode-specific dependencies and report proxy contracts. Browser behavior, real identity providers (Active Directory and SAMS), SMTP, production certificates and deployments are outside the probe.

On 2026-11-30, these build and validation commands passed from fresh local checkouts with the then-current uncommitted changes applied: all four Release builds, the 15/151/141 test baselines, the Survey API browser/OAuth probe, both hosted web probes, and the database cleanup and test-platform discovery regressions. This used the existing local HTTPS binding; it is not a GitHub-hosted runner or production deployment validation.

After aligning Web Survey's Web API and JSON references, its Release solution rebuild, **151/151 unit tests**, and synthetic external/integrated WCF/MVC probes also passed locally on 2026-11-30. The probe confirmed Web API 5.2.9 and Newtonsoft.Json assembly 13.0.0.0 were present and resolved; production deployment configuration remains outside this validation.

The Desktop MongoDB round-trip is opt-in and requires an **authorized, disposable** server:

```powershell
.\eng\Invoke-DesktopMongoRoundTrip.ps1 -BuildOnly
.\eng\Invoke-DesktopMongoRoundTrip.ps1 -ConnectionString '<uri>' -ConfirmDisposableServer
# Or start a throwaway local container, run the probe and remove the container:
.\eng\Invoke-DisposableMongoRoundTrip.ps1 -Image mongo:8.0 [-DesktopBinDirectory <app folder>]
# Optionally exercise the legacy Dashboard ExportControl against that container:
.\eng\Invoke-DisposableMongoRoundTrip.ps1 -Image mongo:8.0 -VerifyLegacyExportControl
```

The probe runs as x86 under the `EpiInfo.exe.config` binding redirects and checks the MongoDB.Driver/Bson 3.14.1, Snappier 1.3.1, SharpCompress 0.48.1 and ZstdSharp 0.7.3 runtime versions. It has no default server, passes the URI via a process-only environment variable, redacts credentials, creates only an `epiinfo_roundtrip_<guid>` database, refuses an existing name and drops only that database. It round-trips synthetic documents with no compression, snappy, zlib and zstd, treats compression as proven only when the server's compression counters increase, and exercises the `Epi.Data.MongoDB` adapter. Results go to `artifacts\tests\DesktopMongo\`.

`Invoke-DisposableMongoRoundTrip.ps1` requires a running Docker engine. It starts the image with authentication and all three network compressors enabled, tmpfs data directories, a loopback-only port and a generated password passed only through the process environment. It fails unless an unauthenticated command is rejected. Cleanup removes only the container ID returned by successful creation and reports an error if removal cannot be verified; if creation does not return a usable ID, inspect the named container manually. Failure-path coverage is in `eng\tests\Test-DisposableMongoCleanup.ps1`. For Community Edition `5c159148`, the extracted MSI layout passed every check except the then-known date shift against MongoDB 4.4.30, 7.0.48, 8.0.38, 8.2.12 and 9.0.8; an earlier non-MSI run passed against 6.0.28. After the date fix in `673af43f`, the rebuilt Release application folder passed every check, including `adapter.dateTimeRoundTrip`, against 4.4.30, 6.0.28, 7.0.48, 8.0.38, 8.2.12 and 9.0.8. For `bddc9f4f`, the rebuilt Release folder passed every check against 4.4.30, 7.0.48, 8.0.38 and 9.0.8, and the administratively extracted, rebuilt MSI passed against 4.4.30, 8.0.38 and 9.0.8. MongoDB 4.4 is the supported minimum, which is driver 3.14.1's minimum; see [PRIORITIES.md](PRIORITIES.md) for the server policy. Cross-version testing confirmed that legacy subtype-3 and standard subtype-4 GUID data remain readable across driver 2.19 and 3.14.1. An application folder with an adapter that predates the fix still fails `adapter.dateTimeRoundTrip`, and the probe exits non-zero.

The adapter probe checks that all bulk writes are visible when the method returns, cancellation reports no success, duplicate-key failures propagate, and unacknowledged writes are rejected. It also checks collection deletion, synchronous creation and replacement using Desktop's SQL-shaped selector, without affecting an unrelated collection. Before the fixes, a run returned success with only three of five documents present; deletion reported success without removing its target, and replacement wrote to the wrong collection. The updated Release build passed these checks on disposable MongoDB 4.4.30, 8.0.38 and 9.0.8. Deletion now really drops the named collection, and replacement is not atomic: cancellation or failure can leave partial data. This does not validate production deployment or UI export workflows.

The MongoDB factory now preserves the connection string supplied by its builder, and the property-based builder escapes reserved characters in credentials. The probe verifies both a complete URI and property-built settings without manually repairing the returned driver's connection string. The disposable runner generates a password containing reserved characters and verifies authentication using property-built settings; synthetic reserved-character usernames are checked by URI parsing.

The same probe invokes the Dashboard MongoDB export operation to verify that Append retains existing documents and Replace removes them, including a collection whose name itself resembles a SQL selector. An export already cancelled before it starts preserves the destination, and unacknowledged deletion is rejected. Collection-listing failures now propagate rather than becoming null-reference errors. The window resets its mode on each export and asks for confirmation before every MongoDB Replace, even for a new collection. These checks cover the operation, not the interactive radio buttons or confirmation dialog.

The optional `-VerifyLegacyExportControl` switch also constructs the legacy WPF control and invokes its worker with synthetic data. It requires `Configuration\EpiInfo.Config.xml` in the selected Desktop application folder and loads that configuration; use a synthetic build configuration, not a production one. It verifies source and field-preparation errors, cancellation, wide-table collisions, normal and empty replacements, and wide exports on disposable MongoDB 4.4.30, 8.0.38 and 9.0.8. The original control deleted the destination on source failure and pre-cancellation. The Dashboard menu no longer instantiates this control, and the probe does not exercise interactive UI. MongoDB replacement remains non-atomic after deletion.

The normal Desktop Release build does not produce an MSI. Packaging requires a full Visual Studio IDE with [Microsoft Visual Studio Installer Projects](https://marketplace.visualstudio.com/items?itemName=VisualStudioClient.MicrosoftVisualStudio2022InstallerProjects); standalone MSBuild/Build Tools can compile the application but not the `.vdproj`. The extension supports Visual Studio 2022 and 2026. Check existing IDEs (including Insiders) before installing anything.

Build the application payload with the Workspace runner, which writes to a separate output directory. A full-IDE solution rebuild in the shared in-tree output failed during this validation with missing and locked output files; the Workspace rebuild passed and produced the matching ClickOnce artifacts. Use the full IDE to build only the installer project.

1. From the Workspace root, rebuild the Desktop Release solution and stage its output in a fresh `Epi-Info-Community-Edition\build\Epi Info 7` directory. Do not retain stale files such as `MongoDB.Driver.Core.dll`. Verify the staged `Enter.exe` matches the Workspace Release output and that `Enter.exe.manifest` and `Enter.application` are present.
2. Locate a full IDE with Installer Projects, then rebuild only Setup:

   ```powershell
   .\eng\Invoke-Build.ps1 -Repository Desktop -Rebuild
   $desktop = (Resolve-Path '..\Epi-Info-Community-Edition').ProviderPath
   $release = (Resolve-Path '.\artifacts\bin\Desktop\Release').ProviderPath
   $stage = Join-Path $desktop 'build\Epi Info 7'
   if (Test-Path -LiteralPath $stage) {
       throw "Inspect and preserve or clear the existing staging directory before rebuilding: $stage"
   }
   New-Item -ItemType Directory -Force -Path $stage | Out-Null
   Copy-Item (Join-Path $release '*') $stage -Recurse -Force
   if ((Get-FileHash (Join-Path $release 'Enter.exe')).Hash -ne (Get-FileHash (Join-Path $stage 'Enter.exe')).Hash) {
       throw 'Staged Enter.exe does not match the Workspace Release output.'
   }
   foreach ($file in 'Enter.exe.manifest', 'Enter.application') {
       if (-not (Test-Path -LiteralPath (Join-Path $stage $file))) {
           throw "Missing staged ClickOnce file: $file"
       }
   }
   $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
   $devenv = & $vswhere -prerelease -products '*' -find 'Common7\IDE\devenv.com' |
       Where-Object { Test-Path -LiteralPath (Join-Path (Split-Path $_) 'CommonExtensions\Microsoft\VSI\extension.vsixmanifest') } |
       Select-Object -First 1
   if (-not $devenv) { throw 'Install Microsoft Visual Studio Installer Projects in a full Visual Studio IDE.' }
   & $devenv (Join-Path $desktop 'Epi Info 7.sln') /Rebuild Release /Project Setup /ProjectConfig Release
   if ($LASTEXITCODE -ne 0) { throw "Setup build failed: $LASTEXITCODE" }
   ```

   Select Setup explicitly from the solution; invoking `Setup.vdproj` directly can open the parent solution and skip Setup. Preserve any earlier MSI you intend to compare before rebuilding. The output is `Setup\Release\Setup\EI7_Setup.msi`.

3. Inspect the payload without installing: `msiexec /a <msi> /qn TARGETDIR=<scratch folder>`. For the installer lifecycle result and its limits, see [punchlist item 6](PUNCHLIST.md).

Community Edition `bddc9f4f` builds this way without scratch-generated files. It excludes the Windows `PortableDeviceApi.dll` and `PortableDeviceTypes.dll` system files that `5c159148` still packaged. Setup reports 65 unique pre-existing warnings, including unresolved EPPlus and System.Net.Http 4.2.0.0 dependencies; the only change from `5c159148`'s 67 is the removal of the two system-file warnings. The extracted payload omits both system files and the stale `MongoDB.Driver.Core.dll`, includes `PortableDevices.dll` and both interop assemblies, and has an empty SelfReg table. Under 32-bit PowerShell, the extracted `PortableDevices.dll` loads, resolves both interop assemblies and reaches the application's "no devices" path through the Windows COM components.

A launch smoke test of that pre-fix MSI started EpiInfo, MakeView, Enter, Analysis, AnalysisDashboard, StatCalc and Mapping one at a time. Each displayed its main window and kept responding until stopped, with no Application Error (1000) or .NET Runtime (1026) events. The EpiInfo launcher's host window has no title, so title-based window detection waits for its timeout even though the tile menu renders. Mapping starts, but its OpenStreetMap base map shows only "Access blocked" tiles; see [PRIORITIES.md](PRIORITIES.md#desktop-runtime-findings). No form, data-entry, analysis or real-device workflow was exercised, and the MSI was not installed or upgraded.

The subsequent OpenStreetMap fix was built and run from the isolated Desktop Release output. Mapping rendered real tiles from the standard HTTPS tile endpoint with the app-identifying User-Agent and visible linked attribution. It cached 48 viewport tiles; a repeat launch used the cache, and forcing one cached tile stale caused an `If-None-Match` request and an HTTP 304 response. This verifies tile loading and cache revalidation, not zone buffering, Dashboard maps, offline use, or a full user workflow. The cache is per-user under `%LOCALAPPDATA%\EpiInfo\OpenStreetMapTiles\v1`; offline prefetch is not supported.

### Remaining test-project triage

| Repository / project | Current classification |
| --- | --- |
| Community Edition `Epi.UnitTests` | Four focused numerical methods, 23 check-code/form-metadata tests and three MongoDB date tests pass. The two means tests have expected-result CSVs but lack `MeansTestData.csv`; matched-logistic input data exists, but its four expected-result CSVs are absent. The missing fixtures were not found in any local ref, reflog or unreachable object, upstream branch/tag/release, the 12 public forks, GitHub code search, other Epi-Info repositories or CDC documentation; see [means evidence issue #1](https://github.com/jarz/Epi-Info-Community-Edition/issues/1) and [matched-logistic evidence issue #2](https://github.com/jarz/Epi-Info-Community-Edition/issues/2). |
| Community Edition `Tests` | `CreateMapImage` now locates a checked-in sample, but opening it can display a modal error and the test has no success assertion; it is ignored pending a non-interactive map test. |
| Cloud `MetadataTests` | Seventeen local tests pass, including a Service Bus controller test using an injected local fake. Missing-file, live-service, four stale property-count tests, and a DAO test without assertions remain excluded and recorded. |
| Cloud `ResourceTests` | Two local tests pass; initial centrally managed PackageReference pilot. |
| Cloud `CosmosDBTests` | One wildcard-comparison test passes. The separate tree-construction source is not compiled into this project and has no assertions. |
| Cloud `Epi.Cloud.MetadataUnitTests` | Placeholder project; no active assertions to baseline. |
| Cloud `WebJobTest` | Both tests interact with Service Bus and SQL; integration environment/mocks required. |
| Cloud `PublishAndRepublishTest` | One test is empty; the other controls a remote WebJob. Do not run locally. |
| Cloud nested `Epi.Web.UnitTests\Epi.Web.Test` | Copied legacy NUnit MVC tests with stale test doubles and the obsolete `SurveyController.Notify` call; not yet a baseline. |
| Cloud nested `Epi.Web.UnitTests\Epi.Web.SurveyManager.Test` | Publisher/DAO-oriented tests; require a local database-backed contract fixture before execution. |
| Web Survey `Epi.Web.Test` | 162 tests pass on net48 with NuGet NUnit 5; the unit baseline excludes hosted WCF and database paths, which have a separate synthetic probe. That probe also renders one home view through a test-only route; other hosted MVC rendering and SMTP remain excluded. |
| Web Survey `Epi.Web.SurveyManager.Test` | Publisher tests use `EntitySurveyInfoDao`; isolate a local persistence contract before execution. |
| Web Enter `Epi.Web.Test` | 168 net48 NUnit cases, including synthetic sign-in, dynamic-form model binding and an isolated Publisher authorization rejection; see the separate hosted probe for real Forms cookies, WCF and LocalDB integration. Live Active Directory, SAMS and SMTP are excluded. |
| Web Enter `Epi.Web.SurveyManager.Test` | Legacy publisher persistence tests use `EntitySurveyInfoDao`; a direct `dotnet msbuild` attempt stops with MSB3644 because the .NET 4.5.1 reference assemblies are unavailable to that build. |
| Survey API `Epi.Web.SurveyAPI.Tests` | 15 tests pass on net48 with NuGet NUnit 5; the separate LocalDB probe covers database lookup and response DAO writes. The hosted runner also verifies synthetic HTTPS submission, OAuth password-grant issuance, wrong-password rejection, and bearer authentication. Production Identity configuration and account endpoints remain unverified. |

No separate test project was found in the Database repository. External-service and other database tests stay gated until they can run against synthetic data in an authorized environment.

### Cloud property-count drift

Four excluded tests compare only `GetProperties().Count()`, not property names, types, or serialized payloads:

| Tested type | Expected / current properties | Observed role |
| --- | ---: | --- |
| [OrganizationDTO](<https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/Cloud Enter/Epi.Cloud.Common/DTO/OrganizationDTO.cs>) | 4 / 5 | Organization data is carried in [OrganizationResponse](<https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/Cloud Enter/Epi.Cloud.Common/Message.WebEnter/OrganizationResponse.cs>). |
| [OrgAdminInfoModel](<https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/Cloud Enter/Epi.Cloud.MVC.Common/Models/OrgAdminInfoModel.cs>) | 8 / 9 | MVC organization form model, used for view rendering and POST binding; not established as a public JSON contract. |
| [SurveyAnswerDTO](<https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/Cloud Enter/Epi.Common.Core/DTO/SurveyAnswerDTO.cs>) | 35 / 51 | A request/response data object that wraps `ResponseDetail` and exposes aliases such as `SurveyId`/`FormId`. |
| [SurveyResponseBO](<https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/blob/master/Cloud Enter/Epi.DataPersistence/Epi.DataPersistence.Common/BusinessObjects/SurveyResponseBO.cs>) | 29 / 43 | Business object used in the data-entry/persistence path and mapped to/from `SurveyAnswerDTO`; direct external serialization is not established. |

A same-count rename would pass these tests, while a harmless extra internal property could fail them. A serializer may also include fields or apply settings and attributes that reflection counts do not represent. Some production model files changed after the old tests, suggesting staleness but not proving the intended compatibility contract.

Before changing the expectations or model members, identify actual consumers and serializers, obtain approved historical or synthetic/redacted payloads, and define the required names, types, nesting, defaults, and compatibility policy. Add serialization, form-binding, and mapping tests at the boundaries actually used. Do not copy real survey data into tests or assume every one of these models crosses a network boundary.

The build runner redirects final assembly output away from application bin folders. Some legacy targets still write intermediates inside their project directories, and other repositories may still track generated files. Inspect Git status after building; do not commit generated DLL/PDB/cache diffs as source changes.

### Web key material

Web Survey, Survey API and Web Enter previously shipped one shared set of key material: the connection-string encryption keys, the admin key and Web Enter's password salt. Those values are public in the repositories' history, and Web Enter's admin check accepted any key. The forks now require each deployment to supply its own values in `appSettings`. Each web application and WCF host calls `Cryptography.ValidateConfiguration()` first in `Application_Start` and refuses to start when a value is missing, malformed or publicly known. Web Enter's `Utility.ValidateAdmin` compares the caller's key with the configured `AdminKey` again. The encryption algorithm is unchanged, so data that a deployment encrypted with its own keys still decrypts.

`Epi.Web.KeyRotation` in Web Survey and Web Enter generates a key file. It then rotates each configuration file and the encrypted `dbo.Organization.OrganizationKey` column: it re-encrypts, verifies and keeps a backup. It is a dry run unless `--apply` is given and never prints secret values. It refuses an encrypted connection string or row that neither key set decrypts. When a configuration already holds the new keys, `--database` checks that every row uses them and asks for the previous keys if any does not. Follow [the Web Survey guide](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web.KeyRotation/README.md), which also covers Survey API configuration files, or [the Web Enter guide](https://github.com/jarz/Epi-Info-Web-Enter/blob/master/Epi.Web.KeyRotation/README.md). For Web Enter, the tool moves a publicly known password salt to `LegacyKeyForUserPasswordSalt`; each user is re-hashed with the new salt at their next sign-in. Remove the legacy setting once users have signed in; anyone who has not signed in by then must use "Forgot password".

Web Survey's DataService and ManagerService WCF versions now require a 64-character hexadecimal `DataServiceSharedKey` on every SOAP request and HTTPS transport. Configure the same deployment-specific value in the WCF host, the external-mode web caller and the Survey Manager desktop client's protected configuration; do not commit it. All endpoint URLs must use HTTPS and trusted certificates. The publish-host template leaves the key empty, which denies requests until configured. Web Survey's in-process integrated mode does not use this SOAP credential.

The Web Enter `EWEDataService` WCF endpoint also requires a 64-character hexadecimal `DataServiceSharedKey` on every SOAP request and HTTPS transport. Configure the same deployment-specific value in the `Epi.Web` caller and WCF host's protected configuration; do not commit it. The external-mode `ENDPOINT_USED` URL must use HTTPS. The publish-host template leaves the key empty, which denies requests until configured. The in-process integrated mode does not use this SOAP credential.

Survey API response endpoints now require a separate deployment-specific 64-character hexadecimal `SurveyApiSharedKey` in the `X-Epi-Info-API-Key` header, in addition to the `SurveyId` header, and reject HTTP requests. Its OAuth token endpoint also rejects insecure HTTP. Set the same secret in the API host and every client; the checked-in host and console-client templates leave it blank and therefore reject requests. The only caller found in the repository is the console test client; update any external clients before deployment. The shared API key is an application-level gate, not individual-user authentication, and must not be embedded in distributable clients. The former hardcoded source value is considered compromised and must not be reused.

Generate a key with a cryptographic random-number generator and keep it out of source control:

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 32
$rng.GetBytes($bytes)
$surveyApiSharedKey = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$rng.Dispose()
```

Configure it in the API host's protected `Web.config` and the console client's protected `App.config`. Production IIS/API validation remains outstanding.

Validation: 49 Web Survey and 62 Web Enter unit tests, plus LocalDB end-to-end runs of both tools with synthetic keys and rows. Each run covered dry run, apply, row verification, a no-op second run, recovery from a restored backup, catching up a row left under the old keys after a configuration-only rotation, and a scan of the tool output for secrets. Separate synthetic IIS Express/WCF probes exercise the real clients, data services and LocalDB; production hosting still requires deployment validation. Survey API's 15 focused tests, LocalDB lookup/response DAO probe, and reusable hosted submission/OAuth password-grant/bearer probe pass with synthetic fixtures; production Identity configuration and account endpoints remain unverified. Clients that send the admin key must use the deployment's new `AdminKey` GUID.

Not addressed: tracked configuration files in all three repositories still contain plaintext connection strings with credentials for the original operator's database servers. Only that operator can revoke them; Git history was not rewritten.

### Fork CI

Independent workflows in the user's Desktop, Survey API, Web Survey, Web Enter and Database-Web forks run on pushes, pull requests and/or manual dispatch using GitHub-hosted Windows runners. The workflows use read-only permissions and do not deploy or use production credentials. The retired Cloud fork's historical focused workflow checked out the product revision, pinned the Workspace test harness, and uploaded local test summaries; it was not a full solution or service integration gate. Database-Web's workflow uses the shared build harness to compile the SQL Server 2012 schema model and verify its DACPAC output. It uploads build logs/results only; it neither publishes the DACPAC nor deploys a database.

| Fork | Verified product revision | Hosted result |
| --- | --- | --- |
| Community Edition | `cca3b0ed416d924cfc84cb6dcf3b49200b3eaec6` | [Build and test passed](https://github.com/jarz/Epi-Info-Community-Edition/actions/runs/47887107930) |
| Survey API | `77ac8d02683b5776f8c931fd1c20a7d6db08cd56` | [15/15 legacy tests, portable tests, modern pilot and hosted/browser checks passed](https://github.com/jarz/Epi-Info-Survey-API/actions/runs/47895585947) |
| Web Survey | `44b7ec777435d6b1137aa8993f1428ca1ae33cd9` | [160/160 tests and hosted WCF/MVC/browser checks passed](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/47897747364) |
| Web Enter | `775eec456736cc77e432dc3dfb9237b1e01ba695` | [168/168 tests and hosted WCF/MVC checks passed](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/47895585899) |
| Cloud Contact Tracing (retired) | `708ab9392ae03161e2d3ec9db35888decec77a3d` | [17 metadata, 2 resource and 1 local Cosmos test passed](https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing/actions/runs/47423511855); results uploaded. The full Cloud solution and service integrations were not covered. |
| Database-Web | `abb63be59b570730101576ab1b28493c0ffbaec3` | [SQL schema rebuilt and DACPAC output verified](https://github.com/jarz/Epi-Info-Database-Web/actions/runs/47425495277); build logs/results uploaded. No database deployment. |

The [manually dispatched Web Survey repeat](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/46482664432) also passed at the same revision. Survey API, Web Survey and Web Enter validation runs uploaded no artifacts; Desktop uploads test results, the historical Cloud run uploaded local test summaries, and Database-Web uploads build logs and its result JSON.

Survey API and Web Survey pin Workspace tooling to `30e76a5f8b42e9fff60e140e0989387575d1424a`; Web Enter pins `2e73086ed83c52a8eab55a1634da854106e30e40` for PackageReference-aware MVC package checking and the published Report, desktop, and mobile browser smokes. Survey API and Web Enter pin Database to `bdfe8ae2556ca03d07d896254aaf97410ddebf19`; Web Survey pins `4426e53db35961ac79fdae23b7c94a44ea043951`. Cloud and Database-Web pin the Workspace harness to `7e5b444a764f13f00bcb978cf14cdeb76e675dd9` and `c2fc01921a98c4516ccdd791e00726afd7b2a9eb`, respectively. Web Survey and Web Enter also pin their Survey API fixture dependency to `b1466aa4d4c4c4cb0b8316860091e80ddbc86073`; that fixture restored and rebuilt locally with VS 2022 and the current Workspace reference targets. The workflows pin `actions/checkout` to `3d3c42e5aac5ba805825da76410c181273ba90b1`; Survey API and Web Enter pin `actions/setup-node` to `949feb2413d6458794dcd2491c4babbbce0c15c1` and Node to `22.23.5`.

The [punchlist](PUNCHLIST.md) records later fork runs and distinguishes them from local migration results. The CI-only `eng\Invoke-WebCiValidation.ps1` checks prerequisites, builds Survey API and Database plus the selected web product, and runs its unit and synthetic hosted probes. The Web Enter lane precompiles the published views, runs offline Edge smokes against the published Report, primary desktop, and mobile assets, and passes the package to the hosted probe. Web Survey runs offline mobile and C3 chart smokes with the updated local workflow pin. Survey API also runs the locked Edge browser smoke and a hosted-path-with-spaces regression. Each product verifies that a deliberate database-cleanup error still removes its test instance and fixture. On each real runner, a deliberate failure verifies removal of the temporary HTTPS binding and certificate; the successful validation path removes them too.

`eng\Invoke-GitHubHostedWebValidation.ps1` wraps hosted validation in a temporary localhost HTTPS binding and certificate. As an accidental-use guard it requires GitHub Actions' hosted Windows runner environment variables; do not override them on shared machines. Its default port is 44500, outside IIS Express's preconfigured 44300–44399 development bindings; a conflict fails rather than replacing an existing binding. It deletes only its own binding and removes its synthetic certificate and private key without changing trust stores. `.\eng\tests\Test-GitHubHostedWebValidation.ps1` simulates lifecycle and conflict paths without modifying machine HTTPS configuration.

On a disposable hosted runner with sibling checkouts, run `.\eng\Invoke-WebCiValidation.ps1 -Product SurveyApi`, `-Product WebSurvey`, or `-Product WebEnter`. For a tooling update, test and publish the Workspace commit first, replace its full SHA in each workflow, then verify all affected fork runs. A documentation-only Workspace update does not require a pin change. Update Database, Survey API fixture and action pins deliberately in the same way; do not upload generated configuration, keys, databases, hosted sites or unsanitized logs. The Database-Web workflow compiles its SQL project only; Desktop's broader tests, Cloud's full solution, real external services, deployment and MongoDB remain outside the focused gates described here.
