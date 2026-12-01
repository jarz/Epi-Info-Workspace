# Epi Info maintenance punchlist

Snapshot: 2026-12-01. This is the near-term execution queue; [MODERNIZATION.md](MODERNIZATION.md) remains the broader strategy. Keep product repositories and release boundaries independent. Do not treat successful builds or synthetic probes as deployment approval.

## Completed baseline

- [x] Web Enter now restores Newtonsoft.Json 13.0.4 and ASP.NET Web API/CORS 5.2.9 from NuGet, with aligned references and redirects. Stale checked-in copies were removed. The Release build, 141 selected tests, hosted WCF/MVC probes in external and integrated modes, and website packaging passed. [Commit](https://github.com/jarz/Epi-Info-Web-Enter/commit/134d4925373bb6c1b5c0c4a25c1bfeff8c5868ef) · [Hosted CI](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46692350460)
- [x] The Workspace documentation records that dependency baseline in [BUILDING.md](BUILDING.md).

## Next work, in priority order

1. [x] **Refresh dependency evidence.** The [inventory snapshot](INVENTORY.md) before the Web Enter RC1 removal recorded 134 projects, 58 `packages.config` manifests, 539 package declarations, 167 package IDs and 368 duplicate-source groups. It records Web Survey and Web Enter Newtonsoft.Json 13.0.4 and Web API/CORS 5.2.9 where applicable.
   - Inventory output is in ignored `artifacts\inventory\`; the one malformed Web Survey project remains explicitly recorded, not silently repaired.

2. [x] **Inventory Web Survey browser assets and resolve the static coverage gaps.** All **152/152** local unit tests pass. Literal view asset checks now have **zero allowlisted missing files**. The notice icon uses its published path; the footer keeps its support contacts without requesting two nonexistent decorative icons.
   - Of the original 28 route-relative references, **15** occurred in selected views and now use application-relative URLs. Five route shapes, including optional segments and a virtual application root, are covered. Nine references in EIWST `View.Mobile` and four in Response `Index` are snapshotted as unselected legacy markup, not counted as working links.
   - Both mobile theme image sets pass disk and project-content checks. A fresh Release website package contained the back-button image and notice icon. The [non-JS/CSS inventory](eng/Get-WebSurveyAssetInventory.ps1) covers 166 tracked assets including fonts, maps and templates; filename matches are leads, not proof of runtime use. Nothing was deleted as an orphan.
   - Headless Edge reproduced Bootstrap 4.2.1 rejecting jQuery 1.7.1. After removing only Bootstrap JS from the manager layout, all 23 local scripts loaded and the report warning dismissed. Bootstrap CSS and the Report layout are unchanged. See [coverage and follow-ups](WEB-SURVEY-BROWSER-ASSETS.md#current-verification).
   - At `7f88a979`, a fresh Release solution rebuild passed the local IIS Express/WCF/LocalDB probe: both data-service modes read synthetic data and integrated mode rendered the real home view. [Fork CI passed on `304d600d`](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/46717763641) after the tooling pin was published.
   - **Open separately:** validate deployment-supplied URLs with synthetic settings and run hosted manager report/export and mobile-entry browser flows. The linked bulk-email workbook is not in the published site; replace it with a validated synthetic template or review it for distribution before adding it. Do not publish historical sample contact data by default.

3. [x] **Remove Web Enter's unused pre-release authentication dependencies.** Forms and Windows sign-in use classic `System.Web`; SAMS/OIDC uses a custom MVC callback and the IdentityModel JWT validator. No active path requires ASP.NET Core RC1 middleware.
   - Web Enter `5bb1ee0` added session-state correlation, signature/issuer/audience/lifetime/nonce checks and verified-email account mapping. External and integrated repositories now both call `GetOAuthUser`. The [published GitHub Actions run](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46703796031) passed the 165-case baseline and hosted Forms password rejection and cookie/session persistence in both data-service modes.
   - The removal of 25 RC1 packages and `TokenClient` passed a fresh local Release build, all 165 tests, and hosted Forms/WCF probes using RC1-free binaries. The fresh package omitted the RC1 assemblies and retained the JWT validator. [Fork CI passed](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46710979367) on the removal commit `fab697e797322d908e05f38484a67761f226f984`.
   - **Deployment gate:** keep SAMS disabled until the real provider's issuer, keys and verified-email contract are confirmed. Synthetic tests do not establish live Active Directory behavior or deployment readiness.

4. [x] **Modernize the classic ASP.NET view stack for the first product: Web Enter.** Local product commit `62d6f62` upgrades [MVC to 5.3.0](https://www.nuget.org/packages/Microsoft.AspNet.Mvc/5.3.0) and [Razor](https://www.nuget.org/packages/Microsoft.AspNet.Razor/3.3.0)/[WebPages](https://www.nuget.org/packages/Microsoft.AspNet.WebPages/3.3.0) to 3.3.0. Web API/CORS remains 5.2.9; no framework target, auth protocol or database schema changed.
   - Before: the MVC 4 package at `efc9ab7` had the display-mode shim, 165 tests and 42 compiling views. [Fork CI passed](https://github.com/jarz/Epi-Info-Web-Enter/actions/runs/46717762776) on that exact pre-migration revision.
   - After: a tracked-files-only export restored, built, passed **167/167 tests** and compiled **42/42 views**. The [package gate](BUILDING.md#web-enter-razor-compilation-gate) verified NuGet DLL hashes and the absence of the old shim. Local IIS Express resolved old MVC/WebPages/Helpers requests to the packaged versions, bound posted credentials, issued and retained a Forms session, and read synthetic data in both WCF and integrated modes. Desktop, Android, iPad and Opera Mobi requests to the same login URL selected the same views before and after the migration.
   - **Next:** publish the new Workspace tooling before the Web Enter CI pin and confirm fork CI on the MVC 5 revision. Evaluate Web Survey independently; do not infer compatibility or deployment readiness from Web Enter. Client-side library advisories and the pre-existing `System.Net.Http` build warning remain separate work.

5. [ ] **Retarget maintained Web Enter projects toward .NET Framework 4.8.** Stage the .NET Framework 4.5.1 Common/DynamicForms projects and 4.7.2 web app separately from package-family upgrades; confirm hosting requirements before changing targets.
   - Done when all maintained projects in the selected solution build and test at the agreed target and the hosted probes pass on the supported Windows/IIS configuration.

6. [ ] **Close the remaining test and release-evidence gaps.** Recover canonical numerical fixtures and expand the excluded legacy test paths only where inputs and expected results can be sourced. Separately test the Desktop MSI install/upgrade path on a clean supported Windows machine; extraction and launch checks are not installer validation.
   - Done when exclusions have explicit owners/reasons, restored tests have authoritative fixtures, and installer upgrade behavior is recorded without production data.

## Gated work

- [ ] **Cloud Service Bus and DocumentDB migration:** first confirm whether a maintained deployment uses these clients and identify its approved test environment. If active, test message/query compatibility with authorized synthetic data; otherwise record an explicit maintenance/archive disposition. Do not infer use or credentials from checked-in endpoints.
