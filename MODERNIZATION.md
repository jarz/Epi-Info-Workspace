# Epi Info dependency and repository modernization plan

As of 2026-12-01. Based on the refreshed [local inventory](INVENTORY.md), actual build attempts and Microsoft/NuGet metadata.

## Recommendation

**Retain independent product boundaries while consolidating the agreed web family.** The workspace-level inventory/build/test scripts provide a shared engineering layer; central package management remains scoped to eligible PackageReference projects, and shared code should be published as independently versioned packages only after compatibility is proven.

The user retired the Cloud Contact Tracing fork and archived it on 2026-12-04. It remains available as historical reference, outside active modernization and release gates. This disposition does not establish that no deployments exist, shut down services, or revoke credentials; deployment owners remain responsible for their systems and exposed credentials.

Do not force all 134 projects into one build graph or deployment. Keep product solutions and release/version policies independent, and avoid consolidating same-named assemblies while cloned implementations coexist. Use reusable workflows only when their hosting and permissions are explicit; otherwise keep repository-specific workflows calling the same validated build/test conventions.

A narrow web-family monorepo now contains Web Enter, Web Survey, Survey API,
and the shared SQL project in `jarz/Epi-Info-Web`, with preserved histories
under `WebEnter/`, `WebSurvey/`, `SurveyAPI/`, and `Database/`. Their solutions,
dependency versions, CI lanes, output artifacts, and release boundaries remain
separate; other products keep independent repositories. The original product
and database forks remain available until CI and deployment consumers move and
rollback no longer depends on their URLs.
Package-version unification and shared BLL extraction remain separate,
deferred work; neither is required for this consolidation.

**CI scope:** Desktop retains its product-specific workflow. Epi-Info-Web has separate Windows workflows for Web Survey, Web Enter, Survey API, and the imported Database project, each with read-only permissions and product-specific validation. The archived Cloud fork's historical workflow covered only existing local metadata, resource and Cosmos test subsets; it was not a full solution or service integration build and is no longer an active gate. The Database workflow compiles the SQL Server 2012 (`Sql110`) schema project and verifies DACPAC output without publishing or deploying it. Product workflows use mapped schema revisions; Survey API and Web Survey share the same revision. Treat all runs as build/test evidence, not deployment approval; do not expand workflow scope or permissions without explicit direction.

## Proposed next dependency and framework work

The initial package-cleanup increment removes tracked restore payloads and
obsolete in-build NuGet restore from the three web/API repositories. Desktop's
analysis interpreter, the Common, DynamicForms, EF and business-logic libraries
in Web Enter and Web Survey, Web Survey's WCF host, and
Survey API's console client are the first additional centrally versioned
PackageReference/lock-file conversions, retaining net48 and Newtonsoft.Json
13.0.4. Web Survey Common retains EPPlus 4.0.5; Web Enter DynamicForms retains
its existing Enterprise Library and MVC package versions. Clean restore,
publishing, Razor compilation and existing unit baselines passed for both web
products after their conversions. Web Enter's EF library retains EF 6.5.2,
with matching metadata and provider binaries and successful local synthetic
WCF/MVC database checks. Other eligible projects
still need conversion; this is not completion of Phase 2. Desktop's REDCap
adapter now also uses locked PackageReference at its existing referenced
dependency versions. Its former RedcapAPI 1.1.0 package supplied only an
unreferenced netstandard2.1 library and is omitted; the adapter continues to
compile its own REDCap source. Local locked restore, Release build and 64
Desktop tests passed, and a synthetic x86 loopback request exercised record and
metadata loading. A real REDCap server and hosted CI remain unverified.
Desktop's Office adapter likewise uses locked PackageReference at its existing
dependency versions. Local Desktop Release build and 64 tests passed; a fresh
private-cache build and synthetic x86 JSON and Jet CSV reads passed, with its
ten dependency DLL hashes matching the prior Desktop output. Other Office
providers and hosted CI remain unverified.
Desktop's SQLite adapter now uses locked PackageReference at its existing
versions, including the native interop package's build targets. Fresh x86
output retained both native architectures, and the managed providers, EF
assemblies and both native DLLs matched prior output hashes. Synthetic x86
adapter and x86/x64 provider queries, a fresh-cache build, Desktop Release
rebuild and 64 tests passed locally. Installer upgrades and hosted CI remain
unverified.
Desktop's MongoDB adapter also uses locked PackageReference without changing
its driver or compression versions. Local Release and 64-test baselines,
fresh-cache locked restore and dependency hash comparisons passed. A synthetic
authenticated MongoDB 8.0.38 round-trip using the freshly built adapter and
Desktop host dependencies passed CRUD, compression negotiation and dashboard
checks; the disposable database and container were removed. Hosted CI and
production servers remain unverified.
Desktop's two standalone test projects now use locked PackageReference.
`Epi.UnitTests` retains MSTest 2.2.10 and copies its adapter to the test output;
the local CI-style invocation discovered 70 tests, with 67 passing and three
skipped. The separate `Tests` project retains MSTest 1.1.18 through explicit
version overrides; its one map smoke test remains ignored. Fresh-cache locked
restore, build and test discovery passed. Hosted CI remains unverified.
NuGet solution restores no longer pass `-PackagesDirectory` for the maintained
products: that option also redirects PackageReference graphs. Their root
NuGet configurations instead set `repositoryPath=packages` for legacy
`packages.config` projects, while PackageReference honors the global cache or
`NUGET_PACKAGES`. Four-product test baselines and Release rebuilds passed with
fresh private PackageReference caches; the generated restore metadata was
checked for the intended cache. Earlier runs combining `-PackagesDirectory`
with `NUGET_PACKAGES` did not prove that separation.
Survey API, Web Survey and Web Enter no longer track `bin` or `obj` files:
251 outputs were
removed from the indexes while local copies were retained. Survey API restores
its existing EPPlus 4.0.5 from NuGet, with a byte-identical DLL to the former
`bin` copy. A snapshot without Survey API `bin` or `obj` inputs passed 15 tests,
Debug and Release publish, and synthetic database and hosted OAuth checks.
The three web/API hygiene checks reject tracked `bin` and `obj`. Web Survey references existing plugin/parser DLLs
outside `bin` and restores the Unity 2.1.505.0 and Unity.Mvc3 1.1 assemblies
used by its previous published site. A fresh private-cache no-bin/obj candidate
passed Debug/Release publish, 160 tests, Razor compilation and synthetic WCF,
mobile, manager and report checks in both service modes. Its published site
adds Antlr3.Runtime.dll; the other non-project binary hashes match the prior
site. The applied product passed 160 tests and Release publish. Its parser
binary provenance, hosted CI and production remain unverified. Web Enter also
uses existing plugin/parser binaries outside `bin` and restores the Unity
2.1.505.0 and Unity.Mvc3 1.1 assemblies used by its previous site. Its
independently published WCF host previously omitted the EF SQL Server
provider; it now has a locked EF 6.5.2 PackageReference. A clean candidate
passed 168 tests, Debug/Release publish, 42 Razor views and synthetic hosted
MVC/WCF checks in both service modes. The applied product passed 168 tests,
package comparisons and hosted checks; hosted CI and production remain
unverified.

The three plugin/parser DLLs in each web repository are byte-identical across
Web Enter and Web Survey: `EpiInfo.Plugin` 7.1.1.5, `CalithaLib` and
`GoldParserEngine` 1.13.2403.14266. NuGet's exact-ID endpoints return 404 for
these assembly names. A public [Calitha C# GOLD Parser source repository](https://github.com/robertvanloenhout/gold-parser-engine)
declares an MIT license, but equivalence to the checked-in parser binaries has
not been established. The Desktop checkout contains an `EpiInfo.Plugin` source
project, but it has not been verified as the exact source for the web binary
and is not a shared package. Keep the DLLs as a documented legacy artifact
exception; do not replace them with a cross-repository project reference or
unverified source. Exit this exception only after recording verified
provenance and license terms, providing a versioned restorable artifact, and
passing the existing publish and hosted checks for both products.

The three web/API test runners now support both the existing `packages.config`
layout and locked PackageReference with the adapter in the test output.
Isolated converted candidates passed 168 Web Enter, 160 Web Survey and 15
Survey API tests with fresh private caches and CI locked mode. The local
product test projects now use locked PackageReference and pass those same
counts under both VS 2022 Build Tools and VS 2026 Insiders. API test
Newtonsoft.Json is explicitly retained at 13.0.4; web test ValueTuple runtime
asset selection changes under PackageReference on net48. The test-project
migration workflows passed on Workspace revision `30e76a5`:
[Survey API](https://github.com/jarz/Epi-Info-Survey-API/actions/runs/47895585947),
[Web Enter](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/47895585899)
and
[Web Survey](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/47897747364).
The later Web Enter host migration passed on
[run 47905590197](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/47905590197)
using Workspace `b494298`; Survey API's host-migration run later passed on
[run 47911827087](https://github.com/jarz/Epi-Info-Survey-API/actions/runs/47911827087).
No tracked `packages.config` manifests or committed NuGet `packages/` payloads
remain in the maintained product repositories. The archived Cloud Contact
Tracing fork retains 38 manifests and remains out of scope. The final two
maintained classic hosts now use locked PackageReference: Web Enter's 32-entry
MVC manifest became 31 references (the unused `NuGet.Core` entry was omitted),
and Survey API's 48-entry host manifest became 48 references. Both preserve
their prior package versions; during the separate-repository migration Web
Enter preserved its older MVC Unity assets through target-specific version
overrides. Those overrides were later removed after consolidation made its
unused business-logic references removable. Survey API's CodeDom targets now
come from the restored package rather than a checked-in package-folder import.
Survey API centrally pins Application Insights 2.23.0 for the portable graph
and overrides the classic host to its existing 1.2.3 version.
Web Enter passed its Release build, 168 tests, 42 compiled views and hosted
WCF/MVC checks in [run 47905590197](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/47905590197).
Survey API passed its Release build, 15 tests, synthetic database and hosted
HTTPS/OAuth/browser and modern-proxy checks locally; the corrected complete
hosted workflow passed on
[follow-up commit `5f23103`](https://github.com/jarz/Epi-Info-Survey-API/actions/runs/47911827087).
The pre-consolidation Web Enter restore reported legacy jQuery advisories and
Unity/CommonServiceLocator downgrade warnings; the latter were removed from
the combined graphs as described below. Survey API's test graph reports NU1608
for legacy Application Insights collector packages alongside
Microsoft.ApplicationInsights 2.23.0. Web Survey MVC continues to report its
existing OData dependency-version mismatches and moderate jQuery UI advisories.
The host migration evidence is recorded in
[the build guide](BUILDING.md#classic-web-host-packagereference-migrations);
production deployment remains unverified. All web/API test projects and
eligible libraries also use locked PackageReference.

### Dependency advisory triage (2026-12-08)

The NuGet vulnerability audit used `api.nuget.org` and the restored host graphs.
Survey API host and test projects report no vulnerable packages. Its NU1608
warnings are compatibility conflicts, not advisories: the test-platform
telemetry graph requests Application Insights 2.23.0 while the classic host's
1.2.3 collectors require exactly 1.2.3. Keep the explicit host override and
leave this warning visible; telemetry behavior is not covered by the synthetic
tests. Web Enter reports five moderate advisories for jQuery 1.6.4, seven
moderate advisories for jQuery UI 1.8.11, and a high advisory for jQuery
Validation 1.8.1. Its rendered MVC layouts actually load tracked jQuery 1.7.1
and jQuery UI 1.8.16, so changing only the centrally managed package versions
would not update the served code. The jqueryval bundle is registered but no
Razor view renders it; the survey pages use the separate ValidationEngine
plugin. The version disparity and unused bundle need to be accounted for in a
runtime asset inventory, not treated as proof that the active form paths use
the NuGet validation script.

Web Survey's NuGet audit reports seven moderate advisories for the declared
jQuery.UI.Combined 1.8.12 package. Its survey layouts serve tracked jQuery
1.7.1 and jQuery UI 1.8.16. At audit time, the report layout served jQuery
1.12.4 and jQuery UI 1.13.3; its isolated report route now uses locked jQuery
3.8.0 and Migrate 3.6.0 with the same UI version. Thus the package audit
neither identifies every old served asset nor proves that the advisory-flagged
package file is the one loaded in a given route. The declared
jQuery.Validation 1.19.4 also merits source-level review: upstream
[GHSA-rrj2-ph5q-jxw2](https://github.com/advisories/GHSA-rrj2-ph5q-jxw2)
marks jquery-validation versions before 1.20.0 affected, but the NuGet audit
did not report it and the checked-in site uses a separate validation plugin.
Web Survey's OData and jQuery Unobtrusive Ajax NU1608/NU1605 warnings likewise
describe incompatible declared package ranges; do not resolve them by
downgrading jQuery or aligning OData assemblies without exercising the legacy
survey, WCF, and report flows. The Web Enter Unity and CommonServiceLocator
NU1605 warnings recorded here came from unused business-logic references that
conflicted with the published MVC versions. After consolidation, both
business-logic projects no longer declare those packages; central versions
match the MVC hosts and the Unity downgrade warnings are gone from the active
combined graphs.

After this audit, Web Survey removed its unused Bootstrap 3, jQuery, jQuery UI,
jQuery Validation and jQuery Unobtrusive PackageReferences, jQuery-specific
bundle registrations, and 55 retired JavaScript/CSS/support files. The active
routes retain their locked npm assets; the regenerated NuGet locks no longer
include those packages. A Release rebuild, 163 tests, offline mobile smoke and
hosted external/integrated WCF/MVC/browser probe passed. Web Enter's Report and
primary desktop layouts now use the same locked local jQuery 3.8.0, Migrate 3.6.0
and jQuery UI 1.13.3 assets; its alternate admin/mobile layouts remain on their
legacy stacks.

The next dependency change should therefore refresh and verify the actual
browser assets route by route, not merely suppress NuGet warnings or bump
central versions. Retain the existing synthetic browser gates for desktop and
mobile survey forms with native controls, autocomplete, dialogs, validation, report
gadgets, and both WCF modes; production deployment remains a separate gate.

The separate Web Enter business-logic conversion originally retained Unity
4.0.1 and CommonServiceLocator 1.3 while the MVC host used target-specific
overrides for its published Unity 2.1.505.0 and CommonServiceLocator 1.0.0
assets. In the combined repository, source review found neither package used
by either business-logic project. Both sets of unused PackageReferences were
removed, Web Enter's central versions now match Web Survey, and the MVC
overrides are gone. The MVC applications still directly resolve Unity
2.1.505.0 and CommonServiceLocator 1.0.0; the WCF lock graphs no longer gain
them through business logic.
Web Survey's published MVC Unity assets matched the previous baseline and its
hosted checks passed. Its classic MVC host explicitly references the configured
EF SQL Server provider so it is included in published output. The WCF host uses
a locked EF 6.5.2 PackageReference, which includes the provider. CI-mode NuGet
restores, Release builds, and current unit baselines pass locally (173 Web
Enter tests and 195 Web Survey tests). Production deployment remains
unverified.
Web Survey DynamicForms now declares its existing MVC 5.3.0 and WebPages 3.3.0
packages directly, instead of relying on the MVC host's restored package folder.
Its isolated candidate passed 160 tests, publish/Razor and hosted published-site
checks; published MVC dependencies matched the prior baseline. The applied
product publish passed the same hosted checks and 160 tests.
Web Survey's EF library retains EF 6.5.2; its candidate's three embedded EDMX
resources and both published provider assemblies match the prior build. Candidate
published-site checks and product locked restore, publish, Razor and 160 tests
passed, as did the product's hosted published-site checks.
Web Survey's served Bootstrap 4.6.2 and C3 0.7.15 CSS and JavaScript, and
D3 5.8.2 and WordCloud 1.1.1 JavaScript, now come from locked npm packages at their existing paths
with licenses. Survey Manager also restores SheetJS 0.20.3 locally from the
locked upstream package with its Apache-2.0 license, retaining the former CDN
script's integrity hash; candidate hosted XLSX-template checks passed in both
service modes. This is not a SheetJS upgrade or comprehensive spreadsheet
validation. Its report layout now uses locked local jQuery 3.8.0, Migrate 3.6.0
and jQuery UI 1.13.3 instead of the vulnerable jQuery 1.12.4. The UI upgrade
includes security fixes but changes some datepicker and position input
handling; stored report gadgets are not comprehensively tested. UI 1.14 removes
IE support and defaults legacy widget compatibility off, so it remains deferred.
The isolated report route passed the Release build, 160-test baseline and
hosted MVC/integrated report checks, including a synthetic chart, WordCloud,
legacy dialog and zero Migrate warnings. The Web Survey desktop and mobile survey layouts
now use the same pinned jQuery 3.8.0/Migrate 3.6.0/UI 1.13.3 stack; remaining
asset compatibility work includes Web Enter's alternate admin/mobile layouts
and broader plugin/field-renderer coverage; Web Survey's unused legacy package
and jQuery-bundle declarations have been removed.
WordCloud restoration retains seven
site-specific defaults and rejects unexpected source layouts; the web build
checks its generated hash.
The isolated candidate's syntax tree matched the previously tracked script,
and its rendered pixels matched in Edge. Package/Razor, 160 tests, and hosted
synthetic WordCloud checks in both service modes passed. This is asset ownership,
not a WordCloud upgrade or comprehensive gadget validation. Bootstrap 4.6.2 remains unsupported; the upgrade removes npm's
previous Bootstrap 4.2.1 advisory but production and comprehensive report
gadget compatibility remain unverified. The web build checks Bootstrap CSS
and JavaScript hashes to reject stale files. npm also reports a high ReDoS
advisory in `d3-color` 1.4.1. Asset
restore applies the upstream color-parser fix from
[d3-color PR 100](https://github.com/d3/d3-color/pull/100) to the two affected
expressions in the served D3 bundle, and validates before writing any assets.
The web build checks the patched bundle's SHA-256, rejecting stale or modified
assets. npm audit still flags its transitive package in `node_modules`, which
is not published; the resulting browser bundle is patched. The D3 version
remains 5.8.2 and application behavior has only been checked with an offline
chart and ordinary percentage color parsing. NuGet restore reports moderate
advisories for legacy jQuery UI 1.8.12. A clean product source snapshot passed
`npm ci`, asset restore, asset tests and website packaging with the D3
script and license included. Other browser assets have not been migrated.

Keep project-format, package-version and runtime changes independently
verifiable. The installed Visual Studio 2022 Build Tools instance cannot resolve
Microsoft.NET.Sdk (MSB4236); it lacks the .NET SDK resolver. Visual Studio 2026
Insiders is also installed: its MSBuild restored and built an SDK-style net48
library and a classic net48 executable referencing it, and the executable ran
successfully. It also compiled the existing Web Enter solution. These probes
do not establish that all legacy workloads or CI runners support mixed graphs.
The workspace scripts discover non-prerelease Visual Studio instances by default,
but the build and web test runners now support explicit selection. Survey API
and Web Survey's former workflows used Workspace revision `30e76a5`; Web Enter's
former host-migration workflow used `b494298` for PackageReference-aware
view-package checking. Survey API, Web Survey, and Web Enter now own their CI
harnesses and no longer pin Workspace. The test-project and host runs passed on
Windows 2022, as did the
corrected Survey API host run. This does not yet validate an SDK-style
production project on the hosted toolchain; do not replace project references
with copied binaries to bypass this issue.
An isolated source export with Web Enter Common converted to SDK-style net48
also passed a locked mixed-graph restore, solution publish, Razor compilation and
168 tests using Insiders and the .NET 10 SDK. This experiment is not yet a
production conversion or proof that the pinned hosted workflow can build it.
Survey API's existing API-key validation source is now shared by the legacy
host and a separate netstandard2.0 security library; the old host compiles that
source into its existing assembly to preserve the stable legacy build. Tests
pass on net48 and .NET 10. Legacy-to-portable assembly integration remains
outstanding in the product. An isolated Survey API candidate replaces the
linked source with a project reference and forwards the old public type to
the portable assembly. It passed a fresh locked mixed-solution restore,
Release build, 15 legacy tests, website packaging and Razor compilation.
A previously compiled consumer resolved the forwarded type and passed its
authentication checks; a synthetic IIS/LocalDB run passed using the
candidate's published binaries with the source site. The candidate is not
applied: supported hosted-toolchain and CI validation remain outstanding.
The synthetic database probe also found that the legacy Survey API DELETE
accepts any existing `SurveyId` with the shared API key and updates a response
by its ID without checking that the response belongs to that survey. This
cross-survey behavior remains in the legacy host; do not reproduce it in a
modern route or claim strict parity without an explicit compatibility and
authorization decision. The probe uses disposable synthetic data and does not
establish whether any production deployment is exposed or affected.
An opt-in .NET 10 ASP.NET Core pilot now handles a narrowly selected JSON POST
to SurveyResponse and forwards other requests to the legacy host. Unrelated
spreadsheet-upload members were separated into partial source files without
changing their legacy signatures, allowing the pilot to reuse the existing
business/data sources without EPPlus or System.Web adapters. Local HTTPS and
disposable LocalDB tests compare selected legacy/modern error contracts and a
successful response and mutation; proxy tests exercise rollback and fallback.
Fallback tests also send enabled- and disabled-pilot requests over real
loopback HTTPS to a synthetic backend, checking path, query, host, headers,
body and response, including the authenticated JSON null fallback. Their
temporary certificate is pinned only in the test client, which still checks
the name; the default forwarder rejects the untrusted certificate. Fallback
preserves the incoming Host, so the trusted legacy certificate must match that
host; ingress must restrict accepted hosts. An explicit integration test now
uses the real IIS Express legacy API over HTTPS and a disposable LocalDB. It
compares `/Token` fallback responses with the pilot enabled and disabled, checks
the legacy HTTP 500 for authenticated JSON null, and verifies a forwarded
text/plain POST in the database. The modern application now runs on loopback
Kestrel for this check, with test-only pins for ingress and the IIS backend.
It rejects incorrect backend pins and hostnames, an untrusted ingress
certificate, and HTTP ingress even with a spoofed forwarded-proto header.
The test does not change production trust.
The host and tests also passed a locked restore into an empty private package
cache, and the published host passed the same synthetic POST probe. NuGet
reported no vulnerable packages in the modern host graph at the local check.
This is not full contract parity or production deployment validation. All
inbound pilot connections require HTTPS, including fallback; upstream TLS
termination without HTTPS to the pilot is unsupported. The pilot and its CI
step remain unverified on hosted runners. Configuration, scope, rollback and
limitations are described in the Survey API README and [BUILDING.md](BUILDING.md).
The user-local .NET 10.0.404 SDK and Visual Studio 2026 Insiders were also
verified together with a pinned SDK-style net48 probe; see
[BUILDING.md](BUILDING.md#prerequisites) for selection details.

This is a plan, not an instruction to upgrade packages or deploy. Confirm the product owner and active deployments before each product-specific migration.

1. **Establish evidence and owners.** Preserve the 407 selected tests (64 Desktop, 160 Web Survey, 168 Web Enter, 15 Survey API) and their explicit exclusions. Desktop revisions containing the optimizer, Cox graph-state and row-filter tests can run 66 with the optional gate in [Desktop validation](https://github.com/jarz/Epi-Info-Community-Edition/blob/master/docs/Validation.md#unit-baseline). Recover the means input and independent matched-logistic reference results through [fork issue #1](https://github.com/jarz/Epi-Info-Community-Edition/issues/1) and [fork issue #2](https://github.com/jarz/Epi-Info-Community-Edition/issues/2). Assign an owner to each blocked contract or fixture.
2. **Retire Cloud Contact Tracing.** The user-owned fork is archived and its 20 selected local tests are historical evidence, not a modernization gate. Its retired Service Bus and DocumentDB clients remain unchanged. Archiving does not verify deployment status or revoke exposed credentials; see [deployment evidence and limits](PRIORITIES.md#deployment-evidence-and-limits).
3. **Remediate the Desktop MongoDB dependency cohort.** Epi.Data.MongoDB originally declared MongoDB driver/Bson/Core 2.19.0 with vulnerable compression dependencies. The fork now uses MongoDB.Driver/Bson 3.14.1, Snappier 1.3.1, SharpCompress 0.48.1 and ZstdSharp 0.7.3. The Desktop Release build and 30 tests pass, and a clean Setup build produces an MSI. Its extracted application folder passes x86 synthetic CRUD and actual compression negotiation against disposable MongoDB 4.4.30, 7.0.48, 8.0.38, 8.2.12 and 9.0.8; earlier runs also passed against 6.0.28. A cross-version GUID check found legacy subtype-3 and standard subtype-4 values interoperable. MongoDB 4.4, driver 3.14.1's minimum, is the supported server minimum; there is no deployment owner to confirm installed versions. Servers before 4.4 are end of life and have no vendor fix for CVE-2025-14847, so they are not a reason to keep driver 2.x. Recommend a supported, patched 7.0, 8.x or 9.0 server. The adapter's local-time date shift is fixed on read, with no data migration ([fork issue #4](https://github.com/jarz/Epi-Info-Community-Edition/issues/4)). The MSI rebuilt from `bddc9f4f` excludes Windows system files, passes the same checks against 4.4.30, 8.0.38 and 9.0.8 after administrative extraction, and launches its seven desktop applications. It has not been installed or tested as an upgrade ([fork issue #5](https://github.com/jarz/Epi-Info-Community-Edition/issues/5)). See [PRIORITIES.md](PRIORITIES.md). Package presence alone does not establish application exploitability.
4. **Keep the web test harness as a compatibility gate.** The legacy MVC test projects and Survey API authentication test project target `net48` and use NuGet NUnit 5.0.0 and NUnit3TestAdapter 6.3.1 rather than machine-installed NUnit 2. Web Survey has 162 selected tests, Web Enter 168, and Survey API 15; each runner requires nonzero discovery and records exclusions. See [the punchlist](PUNCHLIST.md) for the revisions verified by hosted WCF/MVC probes; production deployments and excluded legacy suites remain unverified.
5. **Continue JSON alignment product by product.** Desktop, Survey API, Web Survey and Web Enter now use stable Newtonsoft.Json 13.0.4 in their declared package surfaces; Desktop's existing `PackageReference` is centrally versioned and its four `packages.config` consumers were updated together. Web Enter also aligns Web API and CORS on 5.2.9. The retired Cloud fork retains independent 6.0.8/8.0.3/9.0.1 packages. Validate persisted shapes and binding redirects for each product before changing its versions.
6. **Move hosts and other families in stages.** For new modern services and isolated portable libraries, target a patched .NET 10 LTS; retain `net48` where the existing Windows desktop or ASP.NET Framework code still requires it. Extract or multi-target a small, well-tested leaf library first; `Epi.Statistics` itself depends on `Epi.Core` and R/native binaries and is not yet a safe drop-in first project. Migrate ASP.NET MVC routes to ASP.NET Core incrementally with explicit authentication, session, form and WCF compatibility. Handle EF, MVC/Razor/WebPages, Azure SDKs, browser assets and vendor controls as separate compatibility families rather than a single upgrade. The existing Visual Studio 2022 toolchain does not officially target `net10.0` in the IDE; plan a supported Visual Studio 18+ or suitable standalone .NET 10 toolchain without replacing the legacy build tools prematurely.

For every candidate: capture before/after dependency graphs, check license and advisory status, run relevant regression/contract tests and builds, document untested integrations, and maintain a rollback. When a contract, fixture, service environment, or owner is missing, record the blocker instead of inventing compatibility.

## Phase 0: Finish build recovery and establish trustworthy baselines

**Priority: immediate.** Owner: build/release maintainer with desktop and web representatives.

1. Keep the five in-scope primary Release builds green using [the build runner](eng/Invoke-Build.ps1). Record tool versions, restore logs and artifact hashes on a fresh Windows agent.
2. Cloud's application and full solution previously compiled after build fixes. The retired fork is excluded from further clean-agent build and migration work.
3. Retain the Cloud Services packaging only as historical reference; repository archival does not change any deployment.
4. Obtain lawful provenance and required licenses for parser/chart/map/interop binaries. Do not manufacture license resources or fetch arbitrary replacement DLLs. Classify each as restorable package, owned source, licensed artifact, or replacement work.
5. Move generated artifacts out of source control only after verifying builds without them. Retain genuine vendor inputs in a documented artifact feed or narrowly scoped vendor directory.
6. Repair test runners before making behavior-changing upgrades. The Desktop binomial, 2x2, linear-regression and logistic-regression fixtures now run through a focused x86 MSTest runner, checking all 5,000 binomial rows, 100 2x2 tables and 100 datasets for each regression. The retired Cloud fork's 20 focused tests remain historical evidence. The means input CSV and matched-logistic expected-result CSVs are absent from local history, upstream refs and releases, all public forks and CDC documentation; restore canonical fixtures before adding those baselines. Continue with matched logistic, survival and complex-sample fixtures, preserving published numerical tolerances and detecting dropped tests. Twenty-three check-code grammar/interpreter and form-metadata tests grounded in the User Guide and checked-in samples now run in the Desktop unit baseline. Local Desktop tests also exercise culture-dependent date literals and field comparisons in en-US and en-GB and a GLOBAL variable across in-memory related scopes. A separate process tests PERMANENT-variable persistence with a disposable configuration; Jet-backed metadata remains untested.
7. Supply non-secret configuration templates, recover missing datasource/content metadata, and create synthetic development data. Isolated website-content packaging currently fails on omitted root Web.config files and a missing Survey datasource file. Never use production public-health records for CI; do not enable deployment scripts during baseline validation.

**Exit gate:** all maintained application build lanes restore/compile on a clean agent; each excluded installer/cloud/Silverlight component has an explicit owner/disposition; selected existing regression tests run with nonzero discovered test counts; no hidden reliance on developers' GACs, checkout paths or stale application DLLs.

Current status: all six primary Release solutions compiled locally before Cloud's retirement; the changed web solutions also passed Debug Rebuild. The selected in-scope test counts and exclusions are summarized above. Web Survey, Survey API and Web Enter require deployment-specific key material; the Web Survey and Web Enter key-rotation tools also cover Survey API configuration. Survey API gates response requests with an HTTPS-only application key, while Web Survey and Web Enter require deployment-specific WCF service keys. See [Web key material](BUILDING.md#web-key-material). An opt-in MongoDB round-trip ran against a disposable local container. The retired Cloud `ResourceTests` project was the first packages.config-to-PackageReference pilot; Central Package Management also governs the existing `Epi.Data.EpiWeb` Newtonsoft.Json reference at 13.0.4. A local fake exercised the Cloud Service Bus API controller without contacting Service Bus, and Cloud's 20-test hosted baseline is historical evidence. Epi-Info-Web's Database workflow provides a compile-only lane that verifies DACPAC creation; the historical Database-Web hosted run is retained as source-repository evidence. Clean-agent reproducibility for in-scope full builds, remaining legacy tests and deployed/runtime validation remain outstanding. This phase is not complete.

## Phase 1: Reduce dependency risk without changing architecture

Owner: component maintainers. Work in small dependency-family changes, each reversible.

### Candidate upgrades

Versions below were checked against public NuGet metadata on 2026-11-21. They are **candidates, not validated upgrades**. Recheck advisories, framework compatibility and package/license terms when implementing.

| Family | Short-term approach | Validation required |
| --- | --- | --- |
| Newtonsoft.Json | Web Survey and Web Enter are aligned on 13.0.4 in their web/Common/test projects; handle remaining projects independently | Survey/check-code JSON round trips, null/date/enum behavior, polymorphism settings, assembly redirects |
| EF 5 / EF 6 | Move EF 5 to EF 6 deliberately; consider 6.5.2 for the EF6 stabilization lane | EDMX/generated code, provider config, query results, transactions and schema-diff review; no automatic production migrations |
| MVC/Web API/Razor/WebPages | Web Enter now uses MVC 5.3.0 and Razor/WebPages 3.3.0. Web Survey's view stack remains independent; Web API/CORS 5.2.9 is unchanged in both | Routing, model binding, authentication/authorization, packaged Razor compilation, WCF integration and redirects |
| Desktop MongoDB / compression | Remediate reported Snappier/SharpCompress advisories through a compatible driver/dependency set | Database operations, compression interoperability, native dependency packaging; don't independently force transitive versions |
| Bootstrap/jQuery/UI/validation | Inventory actually served files and bundles first; NuGet versions do not prove which browser assets are loaded. The report route now uses jQuery 3.8.0/Migrate 3.6.0; legacy layouts remain separate | Browser publishing/entry flows, mobile forms, validation, accessibility; Bootstrap 3 -> 5 is a markup/plugin migration |
| jQuery Mobile / obsolete plugins | Web Survey's mobile survey route uses responsive styling, native date/time controls and jQuery UI dialogs; the package and 23 legacy assets were removed. The remaining JQM calls are dormant mobile branches in `CheckCodeEngine.js`, loaded only by Manager/Report layouts without an `IsMobile` flag. | Native mobile controls and CheckCode behavior; separately verify any future runtime use of those dormant branches |
| EPPlus 4.0.5 | Evaluate maintained alternatives or a deliberately licensed upgrade | Spreadsheet fidelity, dates/formulas/cell types, export performance and license review; do not blindly upgrade to a different license model |
| Unity / ServiceLocator | Web Enter and Web Survey now share Unity 2.1.505.0 and CommonServiceLocator 1.0.0; unused business-logic references are removed. Defer composition-root replacement. | DI resolution/lifetimes, WCF service construction and container-specific APIs |
| Roslyn/CodeDOM | Retire bundled Microsoft.Net.Compilers 1.x and obsolete CodeDOM packages separately | Build compiler selection plus runtime ASP.NET compilation; updating one does not validate the other |
| Native/interop/database/map controls | Explicitly inventory ADODB, Jet/ACE, SQLite x86/x64, Npgsql 2.x, ESRI and ComponentArt | Architecture-specific packaging, provider behavior, chart/map equivalence and vendor rights |

**Platform policy (owner decision, 2026-12-02): no end-of-life or end-of-support Windows versions or frameworks.** Target .NET Framework **4.8** for maintained .NET Framework projects. [Microsoft's lifecycle](https://learn.microsoft.com/lifecycle/products/microsoft-net-framework) retired 4.5.1 on 2016-01-12 and 4.5.2/4.6/4.6.1 on 2022-04-26; 4.6.2 ends on 2027-01-12. Versions 4.7 and later follow the support lifecycle of the Windows version they run on. Do not move to 4.8.1 yet. It is unavailable on Windows Server 2016/2019 and Windows 10 LTSC 2019, which are still supported, while 4.8 installs there and 4.8 builds run on 4.8.1 machines. Reconsider 4.8.1 after those Windows versions are explicitly dropped. Old reference assemblies enable compilation, not supported deployment of 4.5.x applications.

The same policy applies to libraries. Per the [ASP.NET support policy](https://dotnet.microsoft.com/platform/support/policy/aspnet), MVC 4, Web Pages 2, Web API 1 and Microsoft OWIN before v4 reached end of support on 2019-07-01; MVC 5, Web Pages 3, Web API 2 and OWIN v4 remain supported. Per the [Entity Framework support policy](https://learn.microsoft.com/ef/efcore-and-ef6/support), the EF 4.1–5.0 NuGet packages are out of support; only the latest EF 6 release (currently 6.5) is supported. Track each remaining instance in [the punchlist](PUNCHLIST.md).

For every upgrade: capture before/after dependency graphs, update actual asset references and configuration/binding redirects, run focused unit/contract/browser tests, build deployable packages, and exercise them with synthetic data. Do not silence restore advisories to obtain a green build.

**Exit gate:** maintained runtime dependency set has no unexplained critical/high advisories, no unintended pre-release dependencies, and upgrades preserve required outputs within existing tolerances. Document justified exceptions with owner and expiry.

## Phase 2: Standardize package management across repositories

Owner: build/release maintainer. Depends on Phase 0 baselines; can proceed product-by-product alongside Phase 1.

1. Keep each repository's history and release boundary independent; do not import histories into a new monorepo.
2. The Cloud `ResourceTests` project provided a test-only **packages.config -> PackageReference** and Central Package Management pilot without changing production runtime dependencies. Production-library conversions have since followed after install-asset and compatibility review, as described above. Legacy CSPROJ can use PackageReference; SDK-style conversion is a separate step.
3. Introduce `Directory.Packages.props` only for eligible PackageReference projects. Central Package Management does **not** govern packages.config. Use deliberate family/target-specific exceptions during transition; do not impose one version on incompatible clones.
4. Inspect install.ps1/content/transforms/build/native assets before each conversion. Classic ASP.NET migration is not supported by the automatic NuGet migrator; retain packages.config in those projects until the assets/runtime compilation have a verified alternative.
5. Add narrowly scoped shared build properties, a released/pinned SDK for modern projects, explicit NuGet feeds/source mapping, lock files where supported, and locked-mode restores for modern CI lanes. Avoid parent-level properties that accidentally retarget legacy projects.
6. Add dependency-update automation and package advisory/SBOM reporting with accountable ownership. Keep related MVC/Razor/WebPages, Azure SDK and native-provider updates grouped.
7. Separate Windows legacy lanes from cross-platform modern lanes. Publish one artifact per application, with installer/database/deployment jobs clearly separated and approvals for actual environment changes.

**Exit gate:** central versions actually drive eligible restores; a deliberate mismatch fails CI; packages.config exceptions are visible; reproducible restore/release artifacts work within each repository; each repository has owners and release policies.

## Phase 3: Extract shared contracts and pure domain code

Owner: desktop/web domain maintainers. Depends on baseline contract tests and clear ownership.

Start with form metadata/serialization, check-code contracts and numerical routines, not MVC controllers or entire EF layers.

- Use the 368 duplicate-source groups as candidates, not instructions to merge.
- Compare wire schemas, namespaces, assembly identities and differences between Desktop, Survey, Enter and Cloud variants.
- Create golden synthetic fixtures for desktop -> publish -> enter -> response -> export round trips, including related forms and versioned WCF/JSON/XML contracts.
- Separate pure statistics/check-code logic from WinForms/WPF, ADODB, System.Web, EF and service access. Preserve numerical algorithms and tolerances; do not combine refactoring with algorithm changes.
- Where needed, use netstandard2.0 contracts to bridge net48 and modern consumers, or multi-target shared libraries. Test both target frameworks.
- Replace clone copies one consumer at a time; retain adapters for existing clients and rollback paths.

**Exit gate:** one shared implementation for each intentionally unified component, source/project/package references rather than bin-folder coupling, and cross-product contract tests prove compatibility.

## Phase 4: Move maintained hosts to current platforms

Owner: application/platform teams. Incremental replacement, not a whole-system rewrite.

- Target a **released, patched .NET 10 LTS** toolchain for new modern services and eligible libraries. Do not pin the currently installed preview SDK. Microsoft lists .NET 10 support through 2028-11-14; .NET 8 and 9 are already out of support at this snapshot.
- Migrate web endpoints toward ASP.NET Core behind adapters/routes. `System.Web` and WCF hosting are not drop-in modern-.NET conversions. Decide whether legacy SOAP contracts require CoreWCF or a compatibility host before replacing them with HTTP APIs.
- Where maintained products use legacy Azure clients, assess replacement with maintained SDKs and test message formats, retry/idempotency, cache behavior, consistency and serialization. Separate infrastructure changes from data migrations. Cloud Contact Tracing is retired and excluded.
- Evaluate modern Windows .NET for WPF/WinForms after vendor-control/native-provider feasibility work. Keeping a supported net48 desktop lane is preferable to a forced UI rewrite with lost epidemiologic functionality.
- Consider an SDK-style `Microsoft.Build.Sql` database project only after validating model/DACPAC equivalence. The [current SQL project target-platform list](https://learn.microsoft.com/en-us/sql/tools/sql-database-projects/concepts/target-platform?view=sql-server-ver17) starts at SQL Server 2014 (`Sql120`); `Epi-Info-Web/Database` currently targets SQL Server 2012 (`Sql110`). Keep the legacy SSDT build and do not retarget until the database owner confirms actual deployment versions and approves a compatibility change.
- Replace unsupported Silverlight, chart/map and installer tooling explicitly, with accessible UI and artifact-parity tests.

**Exit gate:** supported runtime/hosting/dependency stack, upgrade/rollback procedures, synthetic-data operational tests, verified numerical/contract/UI parity, and a documented retirement date for each remaining legacy lane.

## First actionable backlog

The current execution order and acceptance checks are maintained in [PUNCHLIST.md](PUNCHLIST.md). Its next work is a compatibility-tested refresh of vulnerable browser assets, followed by remaining test/release evidence and out-of-support framework work. Keep this document as the strategic plan; do not duplicate or silently reorder the operational queue here.

No schedule estimate is assigned until maintainers identify which products/deployments remain active, supported client OS/database versions, and the required legacy-client compatibility window.

## References

- [NuGet Central Package Management](https://learn.microsoft.com/en-us/nuget/consume-packages/central-package-management)
- [NuGet migration limitations](https://learn.microsoft.com/en-us/nuget/consume-packages/migrate-packages-config-to-package-reference)
- [.NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
- [.NET SDK and Visual Studio compatibility](https://learn.microsoft.com/en-us/dotnet/core/porting/versioning-sdk-msbuild-vs)
- [Incremental ASP.NET to ASP.NET Core migration](https://learn.microsoft.com/en-us/aspnet/core/migration/fx-to-core/start?view=aspnetcore-10.0)
- [NUnit test adapter compatibility](https://docs.nunit.org/articles/vs-test-adapter/Index.html)
- [Retired Service Bus SDKs and AMQP compatibility](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-amqp-dotnet)
- [Cosmos DB .NET SDK v2 retirement](https://learn.microsoft.com/en-us/azure/cosmos-db/sdk-dotnet-v2)
- [Older .NET Framework retirement](https://learn.microsoft.com/en-us/lifecycle/announcements/sha-1-signed-content-retired)
- [Azure Cloud Services extended-support retirement](https://learn.microsoft.com/en-us/azure/cloud-services-extended-support/overview)
- [SQL database projects](https://learn.microsoft.com/en-us/sql/tools/sql-database-projects/sql-database-projects)
- [NuGet JSON candidate](https://www.nuget.org/packages/Newtonsoft.Json/13.0.4), [EF candidate](https://www.nuget.org/packages/EntityFramework/6.5.2), [MVC candidate](https://www.nuget.org/packages/Microsoft.AspNet.Mvc/5.3.0)
