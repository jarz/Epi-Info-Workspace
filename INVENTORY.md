# Epi Info workspace inventory

Snapshot: 2026-12-04. This inventory reflects the six local product checkouts at the listed commits, not the latest upstream state. Counts include tracked and non-ignored untracked files; the Survey API checkout had ten untracked restored package directories. The workspace repository tracks shared tooling and documentation, not the six independent product checkouts.

Since this snapshot, Web Enter and Web Survey histories were imported into
[Epi-Info-Web](https://github.com/jarz/Epi-Info-Web) under `WebEnter/` and
`WebSurvey/`; the Survey API history was subsequently imported under
`SurveyAPI/`. The table and aggregate counts below remain the pre-import
inventory; all three original forks are retained as transition sources and
have not been archived. Imported baseline commit mappings and documented
configuration-value redactions are recorded in the combined repository's
`eng/regression-baselines.json`.

The Cloud Contact Tracing fork was subsequently retired and archived on 2026-12-04; its projects and packages remain in these historical inventory totals, not the active modernization scope.

### Subsequent package-cleanup increment

The working trees now remove 150 Web Survey and 292 Survey API package payload
files from tracking, plus the six obsolete NuGet executable/target files across
Web Enter, Web Survey and Survey API. Local restored copies are retained and
ignored. Repository-root NuGet configurations replace obsolete solution-level
configuration.

Desktop's analysis interpreter, the Common libraries in Web Enter and Web
Survey, Web Enter's DynamicForms, EF and business-logic libraries, and Survey API's console client use centrally versioned
PackageReference and lock files without changing net48 or Newtonsoft.Json
13.0.4; Web Survey Common also retains EPPlus 4.0.5. The tables below remain the
historical snapshot, not recomputed totals for this increment. Other package
consumers and runtime modernization remain unfinished; see [BUILDING.md](BUILDING.md#package-storage-during-modernization).

## Repositories

| Repository | Responsibility | Local HEAD / date | Project files | Main technologies |
| --- | --- | --- | ---: | --- |
| [Community Edition](https://github.com/jarz/Epi-Info-Community-Edition) | Windows form designer, data entry, analysis, statistics, mapping, database adapters | `10319ed9`, 2026-12-04 | 46 | C#, VB, WinForms, WPF; mostly .NET Framework 4.8; isolated tests retargeted to 4.8; ADODB; native SQLite; legacy chart/map controls |
| [Epi-Info-Web](https://github.com/jarz/Epi-Info-Web) | Combined Web Enter, Web Survey, Survey API, and Database build lanes under `WebEnter/`, `WebSurvey/`, `SurveyAPI/`, and `Database/` | `ad3a0de8`, 2026-12-11 | 31 | .NET Framework 4.8 web/API solutions; MVC, WCF, EF, legacy SSDT SQL Server 2012 project |
| [Web Survey (historical source)](https://github.com/jarz/Epi-Info-Web-Survey) | Original anonymous survey publishing and response collection source | `855ef2e1`, 2026-12-04 | 14 | .NET Framework 4.8 production projects; MVC 5.3 / Razor and Web Pages 3.3, EF 6.5.2 in verified local modernizations; WCF, jQuery Mobile |
| [Web Enter (historical source)](https://github.com/jarz/Epi-Info-Web-Enter) | Original authenticated, organizational web data capture source | `48e3d305`, 2026-12-02 | 13 | .NET Framework 4.8 solution projects; MVC 5.3, WCF, EF 6.5.2 in verified local modernization; legacy authentication dependencies |
| [Survey API (historical source)](https://github.com/jarz/Epi-Info-Survey-API) | Original Survey API and console client source | `f967970`, 2026-12-02 | 3 | .NET Framework 4.8 API and console client; MVC 5.3 / Razor-Web Pages 3.3 / Web API 5.3 (Client 6.0), EF 6.5.2, Unity, old Roslyn/CodeDOM packages |
| [Cloud Contact Tracing](https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing) | Azure-oriented contact tracing/data capture, metadata, persistence and workers | `8d018c0e`, 2026-11-22 | 57 | Mostly .NET Framework 4.5.2; MVC/WCF; DocumentDB/Cosmos, Redis, Service Bus, WebJobs; Azure Cloud Services 2.9 |
| [Epi-Info-Web/Database](https://github.com/jarz/Epi-Info-Web/tree/main/Database) | Shared SQL schema for web products | Imported source tip `fe5c2de` | 1 | SSDT SQL project; SQL Server 2012 (`Sql110`) schema provider |

Database-Web's complete source history is imported under `Epi-Info-Web/Database`.
The original consumer schema pins and old-to-new commit map are recorded in
[`eng/database-schema-pins.json`](https://github.com/jarz/Epi-Info-Web/blob/main/eng/database-schema-pins.json)
and
[`eng/database-history-import-map.txt`](https://github.com/jarz/Epi-Info-Web/blob/main/eng/database-history-import-map.txt).

There are **134 unique project files** in the historical inventory: 128 C# projects, one VB project, one SQL project, two Azure cloud projects, one PowerShell project and one installer project. The Epi-Info-Web row groups the 31 project files listed separately in the four historical web/database source rows; do not count those twice. One C# project is malformed. There are seven solutions, including the Cloud compatibility sub-solution. Project-file counts include projects outside the primary solutions.

The inventory identifies 132 projects as non-SDK-style; the malformed project and the installer are not classified by that check. The Cloud `ResourceTests` project is the initial packages.config-to-PackageReference migration and centrally retains both MSTest versions. In Community Edition, the existing Newtonsoft.Json `PackageReference` in [Epi.Data.EpiWeb](https://github.com/jarz/Epi-Info-Community-Edition/blob/master/Epi.Data.EpiWeb/Epi.Data.EpiWeb.csproj) is centrally managed at 13.0.4, matching its four `packages.config` consumers. These package-management pilots do not require SDK-style conversion.

## Dependency evidence

- Current inventory: **58 packages.config manifests** with **513 entries**, plus **three PackageReference declarations** (two MSTest dependencies in Cloud ResourceTests and Newtonsoft.Json in Community Edition's Epi.Data.EpiWeb), for **516 package declarations** total. All three PackageReferences are centrally versioned across the two repositories; declarations span **171 package IDs** and are not a runtime SBOM.
- Tracked `.dll`, `.exe` and `.nupkg` files: Desktop 109, Web Survey 101, Web Enter 17, Survey API 189, Cloud 9, Database 0.
- **364 byte-identical cross-repository source groups**, comprising **874 source-file instances**. This excludes package/build folders and proves duplication, not behavioral equivalence between all clones.
- **16 missing ProjectReference paths** in the snapshot, mostly Cloud compatibility/test projects and the old DocumentDB project name.
- Assemblies such as `Epi.Web.BLL`, `Epi.Web.EF`, `Epi.Web.DynamicForms`, `Epi.Web.MVC` and `EpiInfo.Plugin` are independently defined in multiple repositories. Do not merge projects by assembly name alone.
- Framework targets range from 4.0 through 4.8, plus Silverlight 5. The `v5.0` project is **Silverlight**, not modern .NET 5.
- Desktop has a Visual Studio installer `.vdproj`. The normal Release solution does **not** build it. Cloud also has a `.pssproj` with an empty Build target; success there would not validate deployment.
- [Epi.Web_Bad.csproj](https://github.com/jarz/Epi-Info-Web/blob/main/WebSurvey/Epi.Web/Epi.Web_Bad.csproj) contains invalid XML. It is not in the primary solution and was recorded, not silently ignored or deleted.

### Representative version drift

| Family | Declared versions / issue |
| --- | --- |
| Newtonsoft.Json | 6.0.8, 8.0.3, 9.0.1, 13.0.4 |
| EntityFramework | 6.1.3 (Cloud only), 6.5.2 (Desktop, Web Survey, Web Enter, Survey API) |
| MVC / Razor / WebPages | Mixed MVC 4/5 and Razor/WebPages 2/3 across products; Web Survey's local modernization uses MVC 5.3 and Razor/WebPages 3.3. Some other references point to application bin folders or another developer's checkout |
| Unity | 2.1.505.0, 2.1.505.2, 4.0.1, 5.8.1; namespace/API changes prevent blind alignment |
| Browser libraries | jQuery 1.x/2.x/3.x, Bootstrap 3.x, old jQuery UI/Mobile/validation; managed through NuGet/copied assets, not package.json |
| Azure clients | Legacy WindowsAzure.Storage, DocumentDB, WindowsAzure.ServiceBus, Redis and WebJobs packages |
| Test infrastructure | NUnit 2, legacy Visual Studio MSTest and MSTest 1.1.18; several tests excluded from production solutions |

Manifest versions do not necessarily match loaded assets. For example, Web Survey declares jQuery 3.5.0, but [BundleConfig](https://github.com/jarz/Epi-Info-Web/blob/main/WebSurvey/Epi.Web/App_Start/BundleConfig.cs) selects `jquery-1.*`. NuGet restore does not rewrite these bundles or install-script-managed browser assets.

Earlier restore runs reported advisories for Snappier 1.0.0 and SharpCompress 0.32.2, among old browser/Azure/JSON dependencies. The Desktop MongoDB cohort has since been updated; rerun advisory review against current restores before assigning risk. Package-feed warnings are not an application exploitability assessment.

## Build status and limits

See [BUILDING.md](BUILDING.md) for commands, outputs and the verified build matrix.

Build recovery is complete for the six primary solutions, with selected dependency updates now validated separately. Broader framework and runtime modernization remains. In particular:

- Web Survey now explicitly restores its Common project's existing EPPlus and JSON dependencies and builds BLL/WCF against the current interfaces source.
- Web Enter now builds DynamicForms against its check-code source and the web application against its Common source. Its Newtonsoft.Json and Web API/CORS references now resolve from declared NuGet packages rather than checked-in `bin` copies.
- Cloud now compiles with explicit source/package references, the installed Azure Cloud Services 2.9 targets and a Unity 4-compatible MVC registration API. This does not establish that the legacy hosted service remains deployable.
- Legacy targeting assemblies are restored privately from Microsoft packages. No obsolete framework runtimes were installed.
- Survey API now ignores newly generated bin/obj files; already tracked binaries remain tracked.
- Hosted Web Survey and Web Enter probes create isolated synthetic LocalDB instances, then stop and delete them. No production database or Azure resource was accessed or deployed.
- Website-content packaging now succeeds for Web Survey and Web Enter after adding their secret-free root configuration templates and correcting Web Survey's stale datasource item. Packaging success is not deployment validation.

## Machine-readable inventory

Run:

```powershell
.\eng\Get-Inventory.ps1
```

The [inventory directory](artifacts/inventory/) contains:

- `repositories.csv`: local HEAD, counts and working-tree state.
- `projects.csv`: project kind, framework, assembly name and SDK-style status.
- `packages.csv`: package declarations, including PackageReference.
- `references.csv`: assembly/project references, hint-path existence and paths outside each repository.
- `solutions.csv`: declared solution membership and file existence.
- `duplicate-sources.csv`: cross-repository SHA-256-identical source files.
- `inventory-errors.csv`: malformed project XML.

The script includes tracked files and non-ignored untracked files, so new manifests are visible before commit. The `TrackedBinaries` count includes only tracked files; run `.\eng\tests\Test-InventoryTrackedBinaries.ps1` to exercise this distinction. Framework/GAC references without a HintPath have unknown disk-path status, not a claimed failure. Missing hint paths are evidence to investigate: GAC, registry, transitively copied or checked-in binaries can sometimes still satisfy them.
