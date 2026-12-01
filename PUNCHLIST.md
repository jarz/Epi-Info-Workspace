# Epi Info maintenance punchlist

Snapshot: 2026-12-01. This is the near-term execution queue; [MODERNIZATION.md](MODERNIZATION.md) remains the broader strategy. Keep product repositories and release boundaries independent. Do not treat successful builds or synthetic probes as deployment approval.

## Completed baseline

- [x] Web Enter now restores Newtonsoft.Json 13.0.4 and ASP.NET Web API/CORS 5.2.9 from NuGet, with aligned references and redirects. Stale checked-in copies were removed. The Release build, 141 selected tests, hosted WCF/MVC probes in external and integrated modes, and website packaging passed. [Commit](https://github.com/jarz/Epi-Info-Web-Enter/commit/134d4925373bb6c1b5c0c4a25c1bfeff8c5868ef) · [Hosted CI](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46692350460)
- [x] The Workspace documentation records that dependency baseline in [BUILDING.md](BUILDING.md).

## Next work, in priority order

1. [x] **Refresh dependency evidence.** Ran `eng\Get-Inventory.ps1`; refreshed [INVENTORY.md](INVENTORY.md) and [MODERNIZATION.md](MODERNIZATION.md) against the current product commits. The inventory now records 134 projects, 58 `packages.config` manifests, 539 package declarations, 167 package IDs and 368 duplicate-source groups. It records Web Survey and Web Enter Newtonsoft.Json 13.0.4 and Web API/CORS 5.2.9 where applicable; stale 13.0.1 text is removed.
   - Inventory output is in ignored `artifacts\inventory\`; the one malformed Web Survey project remains explicitly recorded, not silently repaired.

2. [ ] **Complete static browser-asset coverage in Web Survey.** Host-free tests in [`ViewAssetReferences.cs`](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web.Test/Views/ViewAssetReferences.cs) and [`When_Layouts_Load_Browser_Assets.cs`](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web.Test/Views/When_Layouts_Load_Browser_Assets.cs) scan all `.cshtml` views for script/style, literal `Url.Content`, and direct image/media references, including inline-generated markup and both quote styles. App-relative/root-relative local assets are checked for disk and project-content presence; external and dynamic references are classified separately; JS/CSS orphans are snapshotted. The supported baseline runner passes 151/151.
   - Exactly three pre-existing `Url.Content` references remain allowlisted; any additional missing local reference fails: `~/Contentcss//images/exclamationcircle.png` in [Index.Mobile.cshtml](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web/Views/Home/Index.Mobile.cshtml), plus missing `~/Content/images/email1.png` and `~/Content/images/phone.png` in [FooterPartial.cshtml](https://github.com/jarz/Epi-Info-Web-Survey/blob/master/Epi.Web/Views/Shared/FooterPartial.cshtml). No production assets or package versions were changed.
   - **Remaining gap:** 28 `../../Content/...` media references are recorded by exact view, line, and value, but their browser URL base cannot be established from a view file alone; disk existence and project-content inclusion are not yet verified for them. Dynamic configuration values, image/other non-JS/CSS orphans, and browser/runtime behavior also remain outside the static checks. Keep this item open until these gaps have an explicit resolution or disposition.
   - Static coverage also found that the Survey Manager layout loads jQuery 1.7.1 before Bootstrap 4.2.1, whose JavaScript requires jQuery 1.9.1 or later. This is source-level evidence only; browser/runtime behavior remains unverified and needs a separate follow-up.

3. [ ] **Remove Web Enter's unused pre-release authentication dependencies.** Forms and Windows sign-in use classic `System.Web`; SAMS/OIDC uses a custom MVC callback and the IdentityModel JWT validator. No active path uses ASP.NET Core RC1 middleware. `TokenClient`, the only remaining RC1 source consumer, has no tracked callers or configuration references.
   - Web Enter `5bb1ee0` added session-state correlation, signature/issuer/audience/lifetime/nonce checks and verified-email account mapping. External and integrated repositories now both call `GetOAuthUser`. The [published GitHub Actions run](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46703796031) passed the 165-case baseline and hosted Forms password rejection and cookie/session persistence in both data-service modes.
   - The removal of 25 RC1 packages and `TokenClient` passed a fresh local Release build, all 165 tests, and hosted Forms/WCF probes using RC1-free binaries. The fresh package omitted the RC1 assemblies and retained the JWT validator. Keep this item open until the removal is published and fork CI passes on that revision.
   - **Deployment gate:** keep SAMS disabled until the real provider's issuer, keys and verified-email contract are confirmed. Synthetic tests do not establish live Active Directory behavior or deployment readiness.

4. [ ] **Modernize the classic ASP.NET view stack one product at a time.** After the authentication audit, evaluate MVC, Razor and WebPages as a coordinated family; keep Web API 5.2.9 separate unless compatibility evidence requires changing it. Recheck supported package versions at implementation time.
   - Done when routes, model binding, login, session, view compilation, WCF integration and website packaging pass for the selected product, with binding redirects and published assemblies verified.

5. [ ] **Retarget maintained Web Enter projects toward .NET Framework 4.8.** Stage the .NET Framework 4.5.1 Common/DynamicForms projects and 4.7.2 web app separately from package-family upgrades; confirm hosting requirements before changing targets.
   - Done when all maintained projects in the selected solution build and test at the agreed target and the hosted probes pass on the supported Windows/IIS configuration.

6. [ ] **Close the remaining test and release-evidence gaps.** Recover canonical numerical fixtures and expand the excluded legacy test paths only where inputs and expected results can be sourced. Separately test the Desktop MSI install/upgrade path on a clean supported Windows machine; extraction and launch checks are not installer validation.
   - Done when exclusions have explicit owners/reasons, restored tests have authoritative fixtures, and installer upgrade behavior is recorded without production data.

## Gated work

- [ ] **Cloud Service Bus and DocumentDB migration:** first confirm whether a maintained deployment uses these clients and identify its approved test environment. If active, test message/query compatibility with authorized synthetic data; otherwise record an explicit maintenance/archive disposition. Do not infer use or credentials from checked-in endpoints.
