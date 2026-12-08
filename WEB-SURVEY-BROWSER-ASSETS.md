# Web Survey: browser asset inventory and migration proposal

The original inventory below was source-only. The following checks supersede its runtime and packaging assumptions.

## Current verification

- Survey Manager now restores SheetJS 0.20.3 and its Apache-2.0 license from
  the locked upstream package instead of loading the script from a CDN. The
  package's browser script matches the previous CDN integrity hash; the local
  script retains that browser check and has a build-time SHA-256 guard. A clean
  candidate passed 15 asset tests, 160 .NET tests, Release build, ZIP byte and
  license checks, Razor compilation and hosted XLSX-template generation in
  external and integrated modes with external requests blocked. The applied
  product passed the same asset and .NET test counts and a Release rebuild.
  This does not validate every spreadsheet workflow, production or hosted CI.
- Bootstrap 4.6.2 CSS and report JavaScript now restore from locked npm to
  their existing website paths with the MIT license. An isolated clean
  candidate passed npm restore, asset tests, solution rebuild, package-byte
  and Razor checks, the 160-test baseline, offline manager, mobile and C3
  smokes, and synthetic hosted survey, report-open and CSV flows in both
  external and integrated modes. An offline report startup check used its
  then-current jQuery 1.12.4 and jQuery UI 1.12.1 and verified Bootstrap loaded.
  The product asset tests, 160 tests and offline smokes also passed.
  npm no longer reports the Bootstrap 4.2.1 tooltip/popover `data-template`
  advisory. Bootstrap 4.6.2 is still unsupported; the report view inserts
  stored `GadgetHtml` as raw HTML, and these checks do not cover every gadget,
  tooltip/popover behavior, production deployment or hosted CI. npm's locked
  Popper peer package is not served by this asset mapping. The
  web build checks the Bootstrap CSS and JavaScript hashes to reject stale or
  modified generated files.
- The report layout loads jQuery 3.8.0, Migrate 3.6.0 and jQuery UI 1.13.3
  locally from locked npm with their MIT licenses. jQuery 3.8.0 is the latest
  jQuery 3 release; jQuery 4 is outside the UI distribution's peer range
  (`jquery <4.0.0`). The UI upgrade includes the security fixes described in
  the [1.13 upgrade guide](https://jqueryui.com/upgrade-guide/1.13/), which
  also documents changed datepicker and position input handling. UI 1.13
  retains older widget compatibility by default; 1.14 disables it and removes
  IE support, so that upgrade is deferred. The hosted report fixture passes
  in MVC and integrated modes: C3 pie chart and WordCloud render, the legacy
  dialog option works, Bootstrap retains tooltip ownership, and no Migrate
  warnings or browser errors occur. The same run passed the survey/mobile
  hosted flows. Eighteen asset tests, the Release build and all 160 .NET tests
  also pass. This does not cover every stored gadget, production or hosted CI.
  Restoration removes old generated jQuery/UI files only when their hashes
  match the original packages; modified copies stop restoration for review.
  The former jQuery 1.12.4 report advisory is remediated on this route; other
  report gadgets and the legacy desktop/mobile jQuery stacks remain open.
- The MVC host still declares `jQuery.UI.Combined` 1.8.12 in
  `packages.config`. Its 29 content files are already present in the site:
  13 match the restored package byte-for-byte and the other 16 match after
  line-ending normalization. Some theme CSS is still used by the mobile
  layout; the site also publishes the old 1.8.12 scripts. The exact version
  is not available in the `jquery-ui` or `jquery-ui-dist` npm packages.
  Keep this package exception until asset ownership and compatibility are
  resolved; removing its declaration alone would not remove the old assets
  or address their vulnerabilities.
- The report's former tracked `wordcloud2.js` identifies an MIT-licensed
  upstream project but has no version header. Its syntax tree matches npm
  `wordcloud` 1.1.1 after preserving seven site-specific defaults: Georgia,
  bold, random-light, weight factor 18, grid size 10, shrink-to-fit and square
  shape. Repository history specifically changed font weight and grid size.
  Locked npm now restores that source and license, validates and applies those
  defaults, and the web build checks the generated script hash. An isolated
  candidate passed 14 asset tests, 160 .NET tests, Release build, ZIP byte and
  license checks, Razor compilation, an Edge pixel comparison against the former
  script, and hosted synthetic WordCloud rendering in both service modes. This
  is not a version upgrade or validation of every stored report gadget.
- C3 0.7.15 CSS and JavaScript now restore from locked npm to their existing
  paths with the MIT license. Both match the former tracked assets after
  newline normalization; a clean npm install, package-content checks, 160
  tests and an offline Edge chart-rendering smoke passed. npm reports a high
  ReDoS advisory for transitive `d3-color` 1.4.1. D3 5.8.2 JavaScript now
  restores from locked npm with its license at the existing path. The asset
  restore applies the upstream
  [d3-color parser fix](https://github.com/d3/d3-color/pull/100) to the two
  affected expressions in the generated D3 bundle, and validates them before
  writing assets. The web build rejects a stale or modified D3 bundle by
  checking the patched bundle's SHA-256. The npm audit finding remains in `node_modules`,
  which is not published; only the patched D3 bundle is served. An offline
  Edge smoke exercises C3 chart rendering and ordinary percentage-color
  parsing. A subprocess test also exercises a long malformed color with a
  timeout; this is not proof that the original bundle would time out on the
  same input. This narrow patch is not a D3 upgrade or full compatibility
  validation.
- At Web Survey `7f88a979`, all 152 selected tests passed locally. The views now have zero allowlisted missing literal assets. Fifteen status/navigation references were fixed and tested with MVC URL generation under a virtual directory; the other 13 are in views not selected by those actions.
- Survey Manager now loads 19 local scripts with jQuery 3.8.0, Migrate 3.6.0 and jQuery UI 1.13.3. Its [offline smoke](eng/browser-tests/web-survey-manager-smoke.js) exercises required-field failure/success, field-specific CheckCodeEngine prompt hiding, masked input, dialog and datepicker behavior, timepicker show/hide, and alert dismissal; no Migrate warnings or browser errors occur. The legacy desktop/mobile layouts remain unchanged. The smoke does **not** render the full Razor view or exercise deployment settings; hosted Manager workflows are covered separately below.
- The mobile layout now loads its existing jQuery UI 1.8.16 bundle and autocomplete/dialog styles. It saves jQuery UI's dialog bridge as `uiDialog` before jQuery Mobile replaces `$.fn.dialog`, preserving the mobile plugin used by datebox while routing survey dialogs to jQuery UI. The [mobile offline smoke](eng/browser-tests/web-survey-mobile-smoke.js) uses the real local script order in Android-emulated Edge; all 15 scripts load, datebox opens and closes in its default overlay and forced JQM dialog modes, `CheckCodeEngineV1.js` opens and closes a dialog through `uiDialog`, and the actual `GetAutoComplete_Val` handler populates suggestions from a stubbed response and calls `SetCodes_Val` on selection. This fixture does not render the MVC survey view or exercise the MVC autocomplete endpoint/hosted survey form.
- `Survey/GetAutoCompleteList` was missing from Web Survey even though the desktop and mobile views called it. The controller now reads source tables from the active session survey, returns at most ten case-insensitive matches, and emits explicit client errors for missing session/table inputs. Four controller tests cover matching, deduplication, result limits and errors. Two mapping tests cover both database schemas with and without `AllowUpdate`; the shipped SQL schema has no such column. The mobile browser smoke sends a same-origin XHR to a fixture JSON response, including a search value containing `&` to verify query encoding. The synthetic IIS/Edge probe seeds a source table and tests the real MVC action through the form's session in external WCF and integrated modes. That run found the action had no explicit route (`Url.Action` rendered an empty URL) and that the source-table WCF request/response contracts lacked `[DataMember]`, so external mode lost the survey ID and the list. Both are fixed and covered by a route test and a serializer round-trip test. The hosted probe now passes, including seeded autocomplete, synthetic answer submission, opening/cancelling the actual mobile Exit confirmation, and saving/reloading a draft in both modes. Save testing exposed that the mobile form did not post `ResponseId`, and that the synthetic database omitted saved status 2 from `lk_Status`; the form now includes the ID and the fixture seeds the required status. The probe also adds a synthetic date question to the temporary survey template and verifies Android-emulated Edge can open and close the generated mobile datebox control in both modes. Because the view issues a synchronous XHR, which Playwright request events do not reliably report, the probe records the URL by wrapping `XMLHttpRequest.prototype.open`.
- The hosted mobile datebox test also advances the month with the datebox month control, commits the selected date with its Set Date action, and verifies the input changes in both external WCF and integrated modes.
- CI exposed a quick-close race: the non-modal datebox could reveal its transparent backdrop after closing and block the next Submit click. The widget now cancels the pending backdrop timer. The offline Edge smoke closes the datebox immediately and verifies the backdrop stays hidden past the activation delay; the hosted probe still submits through the real button.
- The hosted mobile CheckCodeEngine tests open the real simple-dialog helper and exercise both choices of the Yes/No dialog, text entry and date selection in both service modes. These workflows exposed missing `DialogBox` markup and initialization in the mobile survey view; it now renders the shared controls and initializes a mobile-sized jQuery UI dialog. The follow-on text flow exposed that a previous Yes/No choice left the input hidden; both engine copies now restore it for non-Yes/No dialogs. The date flow exposed that the first tap only initialized the datepicker without opening it; both copies now explicitly open the picker. The simple-dialog flow exposed a close callback mismatch between the bare field ID supplied by the caller and the selector expected by the closer; both CheckCodeEngine copies now resolve the ID consistently.
- The mobile CheckCodeEngine time dialog uses a native time input rather than the desktop timepicker, whose slider API conflicts with jQuery Mobile. In Android-emulated Edge, the hosted test opens the time dialog after date selection, cancels without changing the prior answer, reopens with an empty input, and confirms that OK writes `00:00:00` for midnight and preserves `23:59:58`. It tests the dialog and field value, not a physical handset's OS picker.
- After saving and reloading a draft, the hosted mobile test checks that the saved-link dialog shows a pass code. In both service modes, malformed and mismatched email addresses must show distinct alerts and leave the dialog open. The browser blocks any request to the notification endpoint and the test asserts that none was attempted; SMTP delivery is not tested.
- The hosted probe seeds a separate parent/child survey and exercises mobile related-record navigation in both service modes. It creates and reopens a child, adds a second child from the related-record list, and reopens the second child's distinct answer; a database query verifies both links to the same parent and all three answers. A second relate button executes Click check code before navigation. This exposed a duplicate `onclick` attribute insertion that prevented the mobile survey from rendering; the mobile button now composes the Click handler and navigation like the desktop button. The expanded probe and 160-test baseline passed in [fork CI run 47364636430](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/47364636430). This is Android emulation, not a physical-device test.
- The [inventory script](eng/Get-WebSurveyAssetInventory.ps1) enumerates tracked non-JS/CSS files under `Scripts`, `Content` and `fonts`, checks web-project content membership, and finds the first literal filename mention in tracked Razor, C#, JS, CSS, config or XML sources outside the test/build/package directories it excludes. All **166** files exist: **138** project content items, **105** filenames mentioned, **61** without a literal mention. These are counts of files, not counts of distinct uses. Comments, duplicate filenames, generated markup and configuration limit what this scan can establish. Retain unmatched files pending consumer evidence.
- The inventory covers 142 raster images, five fonts, five source maps, seven XML files, three text files, three spreadsheets and one HTC file. The two mobile themes now publish `backform.png` and no longer request missing `exit1.png`. A fresh website package was checked for the themes, back-button and notice images, and changed Razor views. Of the 28 assets not listed as project content, two sort icons were mentioned in commented-out markup and one workbook (`EmailList-Bulk.xlsx`) is linked from the manager but **not packaged**. Review or replace its sample data before publishing. The other 25 had no literal filename match.
- Hosted survey entry now verifies both classic and blue theme selection, configured home/footer logo URLs, and enabled metrics script/pixel URLs in synthetic settings. Headless Edge checks the mobile theme, logos, and metrics markup, submits a synthetic response, and saves/reloads a synthetic draft in both service modes. The analytics scripts are local test stubs; all other non-local browser requests are blocked. This is Android emulation, not a physical-device test, and does not validate production analytics services.
- The [hosted manager check](eng/browser-tests/web-survey-manager-report-export.js) passed in external WCF and integrated modes locally and in [fork CI run 48139477738](https://github.com/jarz/Epi-Info-Web-Survey/actions/runs/48139477738). It verifies the served jQuery stack, publish datepicker, required-field validation and field-specific prompt hiding, and CheckCodeEngine timepicker show/hide with no browser errors or Migrate warnings. It also loads SheetJS 0.20.3, generates an XLSX template, lists and opens the seeded report, and downloads a response CSV containing metadata and the persisted answer. It uses a temporary test identity, not a deployment identity provider. The linked bulk-email workbook is still not packaged or tested.
- The desktop survey layout now uses jQuery 3.8.0, Migrate 3.6.0 and jQuery UI 1.13.3 with the already-pinned compatible ValidationEngine, mask and timepicker assets. The [offline desktop smoke](eng/browser-tests/web-survey-desktop-smoke.js) loads all 21 script blocks and passes validation, prompt hiding, date/time widgets, dialog, masked/numeric input and tooltip checks with zero browser errors or Migrate warnings. The hosted desktop probe passes in MVC and integrated modes: Edge validates and submits a synthetic response, opens the datepicker, tooltip and CheckCode dialog, and confirms persistence with no browser errors or Migrate warnings. The full hosted WCF probe also passes its existing mobile, Manager and report checks. The Release solution rebuild compiles Razor views and all 160 .NET tests pass. Thirteen obsolete desktop browser asset entries, including the split UI components, old theme, bgiframe and original timepicker, are no longer shipped; the timepicker source remains only to regenerate its compatible copy. The separate mobile layout and its jQuery 1.7.1/UI 1.8.16 stack remain unchanged. jQuery 3 drops IE 8 and earlier support; no legacy IE or production deployment validation was performed.

From the Workspace checkout (Volta, Node 20+, installed browser-test dependencies and Edge for the smoke):

```powershell
.\eng\Get-WebSurveyAssetInventory.ps1 | Group-Object Evidence
volta run --node 20 node .\eng\browser-tests\web-survey-manager-smoke.js
volta run --node 20 node .\eng\browser-tests\web-survey-mobile-smoke.js
volta run --node 20 node .\eng\browser-tests\web-survey-c3-smoke.js
.\eng\Invoke-WebSurveyTestBaseline.ps1
```

### Original inventory
Source: the `Epi-Info-Web-Survey` worktree at branch `copilot/websurvey-browser-inventory` (same content as `copilot/build-and-test-baseline`).
Paths are relative to `Epi.Web/` unless another project is named.

Each fact is marked with one of these labels:

| Label | Meaning |
|---|---|
| **V** | Verified: read in source, checked on disk, or confirmed by an advisory database or official doc. |
| **I** | Inferred: from documented MVC/jQuery behavior or static reasoning; not run. |
| **U** | Unknown. |

Related: [PRIORITIES.md](PRIORITIES.md) item 3, [MODERNIZATION.md](MODERNIZATION.md) Phase 1 (Bootstrap/jQuery and jQuery Mobile rows), and [BUILDING.md](BUILDING.md) for the current root configuration template and synthetic hosted coverage.

## 1. Method

- **Views read:** every `.cshtml` file under `Views/`, including `.Mobile.cshtml` variants. The project has no `.aspx`, `.ascx`, `.master` or `.html` views. **V**
- **References traced:** `<script>`, `<link>` and `Url.Content` references, and `Scripts.Render` / `Styles.Render`. There are no Render calls anywhere. **V**
- **Script emission searched:** dynamic script injection in JS (`createElement('script')`, `getScript`, `document.write`) — none found **V**. Also searched C# that emits JS: `Epi.DynamicForms.Core/Fields/*.cs` and `Epi.Web.CheckCodeEngine` `Rule_*.ToJavaScript`.
- **Versions:** taken from file header comments.
- **Advisories:**
  - OSV API queries per npm package and version.
  - npm registry for the latest versions.
  - unpkg/jsDelivr resolution for unpinned CDN URLs.
- **Breaking-API counts:** regex scans that exclude `//` comment lines. They are counts of call sites, not proof of failure.

## 2. Layouts and which views use them

| Layout | Selected by | Views/actions | Mobile variant |
|---|---|---|---|
| `Views/Shared/_Layout.cshtml` | `_ViewStart.cshtml:2`, plus explicit `Layout=` in AccessDenied, Final/Index, Home/Default, Home/Index, Login/Index, Response/Index, Error, Exception, IsSubmitedError, SurveyClosedError, Survey/Index | Default for all of these, and for Account/Index and Print/Index through `_ViewStart` **V** | `_Layout.Mobile.cshtml`, picked by display-mode-aware layout lookup (Web Pages 2) **I** |
| `Views/Shared/_Layout.Mobile.cshtml` | Mobile display mode (§5) | Home/Index.Mobile, Login/Index.Mobile, Survey/Index.Mobile, Final/Index.Mobile, FormResponse/Index.Mobile, Shared/Exception.Mobile **V** | n/a |
| `Views/Shared/_LayoutPage2.cshtml` | `SurveyManager/Index.cshtml:4` | Survey manager (admin) **V** | none: same layout on mobile **I** |
| `Views/Shared/_LayoutPage3.cshtml` | `Report/Index.cshtml:5` | Reports/dashboard **V** | none |
| (no layout) | `PartialView` | Survey/Print, Survey/ListResponses **V** | n/a |

Structural defects found:

- **Orphan mobile view.** `EIWST/View.Mobile.cshtml` has no desktop counterpart, and the controller returns `INDEX_PAGE`. **V**
- **Missing desktop view.** `FormResponseController.cs:89` returns `View("Index")`, but only `FormResponse/Index.Mobile.cshtml` exists, so desktop user agents probably get a view-not-found error. **I**
- **Missing partial.** `PagerPartial` is referenced at `FormResponse/Index.Mobile.cshtml:702` and `:747`, `Survey/ListResponses.cshtml:156` and `Survey/ListResponsesOld.cshtml:153`, but it is neither on disk nor in the csproj. **V**

## 3. Assets actually served, per layout, in load order

### 3.1 `_Layout.cshtml` (desktop survey)

Line 7 is `X-UA-Compatible` (IE-era).

| Order | Line(s) | Asset (file on disk) | Version (header) | Exists |
|---|---|---|---|---|
| 1 | 8 | Scripts/jquery-1.7.1.js | jQuery 1.7.1 | V |
| 2 | ~9–10 | jquery.validationEngine.js + -en.js | validationEngine 2.2.4 | V |
| 3 | | jquery.numeric.js | unversioned **U** | V |
| 4 | | jquery.maskedinput-1.3.js | 1.3 | V |
| 5 | | jquery-ui-1.8.16.custom.min.js | jQuery UI 1.8.16, full build (all widgets and effects) | V |
| 6 | | jquery.ui.mouse.js, jquery.ui.dialog.js, jquery.ui.position.js, jquery.bgiframe-2.1.2.js, jquery.ui.core.js, jquery.ui.widget.js | UI **1.8.17** single files; bgiframe 2.1.2 | V |
| 7 | | jquery.Epi.Survey.Components.js, CheckCodeEngineV1.js, jquery.PreventEnter.js | Epi-authored | V |
| 8 | | idle-timer.js, jquery-ui-sliderAccess.js, jquery-ui-timepicker-addon.js, jquery.idletimeout.js, jquery.idletimer.js | sliderAccess 0.2, timepicker 0.9.9, idletimeout 1.2, idletimer 0.8.092209 | V |
| 9 | | Print.js (Epi), awesomplete.css/js | awesomplete unversioned **U** | V |
| 10 | ≤36 | page.css, validationEngine.jquery.css, ui-lightness/jquery-ui-1.8.16.custom.css, jquery.ui.all.css (1.8.17; @imports base → core, dialog, theme) | | V |
| 11 | ≤36 | `https://www.google.com/recaptcha/api.js` (async defer; https; no SRI, as is normal for reCAPTCHA) | external | V |
| 12 | 38–50 | `CUSTOM_THEME=="CLASSIC"` ? epistyle.css + epistyle_controls.css : epistyle-blue.css + epistyle-blue_controls.css | Epi | V |
| 13 | 53 | jquery.tools.min.js | jQuery Tools 1.2.7 (tooltip) | V |

Notes:

- **Mixed jQuery UI versions.** The 1.8.17 core, widget, mouse, dialog and position files load after the full 1.8.16 build and redefine it. **V**
- **Theme.** The tracked stale `bin/Epi.Web.MVC.dll.config:69` sets `BLUE`. The real deployed value is **U**.
- **Dead CSS hook.** The `PIE.htc` `behavior:` rules in `epistyle-blue*.css` are all inside comments. **V**

### 3.2 `_Layout.Mobile.cshtml`

| Order | Line(s) | Asset | Version | Exists |
|---|---|---|---|---|
| 1 | 8–17 | Content/jquery.mobile-1.1.1.css, jquery.mobile.structure-1.1.1.css, Site.Mobile.css, MobilePage.css, validationEngine.jquery.Mobile.css, TabletEpiStyle.css, awesomplete.css | JQM 1.1.1 | V |
| 2 | 19 | Scripts/mobileautocomplete.js (vanilla fork of awesomplete; loads before jQuery) | U | V |
| 3 | 21 | **jquery-1.7.1.js** | 1.7.1 | V |
| 4 | 22–33 | jquery-ui-1.8.16.custom.min.js, validationEngine + en, numeric, maskedinput-1.3, Components, CheckCodeEngineV1, PreventEnter, jquery-ui-sliderAccess, jquery.tools | jQuery UI 1.8.16; plugins as §3.1 | V |
| 5 | 34–38 | inline `mobileinit` handler: `$.mobile.ajaxEnabled = false` | | V |
| 6 | 40–45 | jquery.mobile-1.1.1.js; jquery.mobile.datebox-1.0.1.js (`1.0.1-2012022700`) + css; jquery.mobile.simpledialog.min css/js (`1.0.1-2012021300`); jquery.mobile.simpledialog2.min.js (`1.0.1-2012061300`) | | V |
| 7 | 49–56 | MobileEpiStyle.css (CLASSIC) or mobile-epistyle-blue.css | Epi | V |
| – | 130 | `_ViewSwitcher` partial is commented out | | V |

The redundant jQuery 1.6.3 script was removed: no code ran between it and jQuery 1.7.1, which was already the global used by all following plugins. The view-asset test now asserts a single core. The old 1.6.3 file remains on disk as an orphan pending a separate file-cleanup review.

### 3.3 `_LayoutPage2.cshtml` (SurveyManager)

- The Manager route is isolated from the legacy survey layouts: it loads jQuery 3.8.0, Migrate 3.6.0 and jQuery UI 1.13.3 from locked npm assets, with the matching UI stylesheet and icons. It still serves **CheckCodeEngine.js** and retains the existing numeric, idle-timeout, print and Awesomplete plugins. **V**
- ValidationEngine 3.0.0 is sourced from upstream commit `f86d2382d67c5b1a7965de0ac27946bfe0386d57` because upstream publishes no npm package. Its MIT declaration and copyright notice are retained; the original source SHA-256 is `9fb7d912258a6ffc1bfcbe207ade8d4537302ee4019453d02ee23b32855963e8`. Asset restoration applies count-checked jQuery 3 API updates and a Manager-only `hidePrompt` adapter so CheckCodeEngine continues to hide only the affected field's prompt. **V**
- Masked Input 1.3 and timepicker 0.9.9 are served as Manager-only generated copies. Restoration guards each compatibility edit, while the desktop/mobile copies remain unchanged. The old UI 1.8.16 submodules and bgiframe are no longer loaded on this route. **V**
- **Line 34:** Google Fonts Material Icons (https). **V**
- **Admin styles:** epiwebsurvey_admin.css and Bootstrap 4.6.2 CSS only. The original Bootstrap JavaScript include was removed; see [current verification](#current-verification).
- The expanded [offline smoke](eng/browser-tests/web-survey-manager-smoke.js) loads the actual local script order and checks versions, validation, prompt compatibility, mask formatting, dialog/date/timepicker availability, and absence of Migrate warnings. The hosted report check covers report listing/opening and CSV export.
- **View-level scripts in `SurveyManager/Index.cshtml`:**

  | Line(s) | Asset | Version / pinning | Status |
  |---|---|---|---|
  | 6–10 | c3.min.js | C3 0.7.15 | **V** |
  | 6–10 | d3-5.8.2.min.js | d3 5.8.2 | **V** |
  | 9 | `Scripts/xlsx-0.20.3.full.min.js` | locked npm package, local SRI and build-time SHA-256 | **V** |
  | 12–14 | jloading-overlay, jquery-1.9.1 | commented out | **V** |

### 3.4 `_LayoutPage3.cshtml` (Report)

- **Lines 10–34:** the local stack is entirely commented out. **V**
- **Lines 40–42:** locked local jQuery 3.8.0, Migrate 3.6.0 and jQuery UI
  1.13.3 scripts; the jQuery 1.12.4 report asset is retired. **V**
- **Lines 43–46:**
  - bootstrap.min.css 4.6.2
  - jquery.tools.min.js
  - bootstrapV4.min.js 4.6.2. jQuery 3.8.0 satisfies its `<4.0.0` guard. **V**
- **Tooltip collision:** `$.fn.tooltip` is defined by jQuery UI 1.13.3, then jQuery Tools, then Bootstrap, so the last loaded (Bootstrap) wins. **I**
- **View-level assets (`Report/Index.cshtml:7–10`):** c3.min.js 0.7.15, d3-5.8.2.min.js, wordcloud2.js (version **U**), c3.min.css. **V**

### 3.5 Other served or emitted script

- **Omniture.** `OmniturePartial.cshtml:4–5` takes the script src from config keys `OMNITURE_TOPIC_LEVEL_JS` and `S_CODE_JS`. The URL and its http/https scheme are **U**. The partial is rendered from Home/Index:246, Home/Index.Mobile:278, Final/Index:155 and Final/Index.Mobile:85. The stale config has `OMNITURE_IS_ENABLED=FALSE`.
- **C#-emitted inline jQuery (`Epi.DynamicForms.Core/Fields/*.cs`).** This code runs inside whichever layout's jQuery is loaded.
  - **Mobile datebox:** `MobileDatePicker.cs:189` emits `data-role="datebox"`.
  - **Check-code bindings:** CheckCodeEngine `Rule_*.cs` has 69 files with `ToJavaScript`. They emit calls to `CCE_*` functions defined in CheckCodeEngineV1.js / CheckCodeEngine.js.
- **Not present anywhere:** `jQuery.noConflict`, `Scripts.Render` and `Styles.Render`. **V**

## 4. Declared vs served vs on disk

### 4.1 Original `packages.config` inventory

| Package (declared) | Content on disk | Served version | Finding |
|---|---|---|---|
| jQuery **3.5.0** | **no** jquery-3.5.0 file; `packages/` has no jQuery.3.5.0 | 1.7.1 (desktop/admin, mobile), 1.6.3 (mobile, overwritten), 3.8.0 (report) | Dependabot bump fb9023b3 (2023-05-31, merged 32461d5a 2024-11-29) changed only the manifest. The report route was separately upgraded from 1.12.4; other layouts remain on old files. **V** |
| bootstrap **3.4.1** | Content/bootstrap*.css and Scripts/bootstrap*.js are **3.3.7** | 4.2.1 (Content/css + bootstrapV4) | Dependabot a3ed09a2 changed only the manifest. 3.3.7 files are unserved; 4.2.1 is served but undeclared. **V** |
| jQuery.Validation **1.19.4** | Scripts/jquery.validate.js header says **1.6** | none | Dependabot b9383510 changed only the manifest. Unserved. **V** |
| jquery.mobile 0.5.3 | jquery.mobile-1.0b3 and 1.1.1 files | 1.1.1 | Served version undeclared. **V** |
| jQuery.UI.Combined 1.8.12 | jquery-ui-1.8.12(.min).js, themes/base 1.8.12 | 1.8.16 custom + 1.8.17 parts; formerly 1.12.1 CDN | 1.8.12 scripts were not directly loaded by the inventoried layouts, but are published; some theme CSS is used. **V** |
| Modernizr 2.0.6, knockoutjs 2.0.0, jQuery.vsdoc 1.6, Microsoft.jQuery.Unobtrusive.Ajax/Validation 2.0.20505 | present | none | Declared but unserved. **V** |
| Microsoft.AspNet.Web.Optimization 1.0.0-beta2, WebGrease | DLL refs | bundles never rendered | Dead runtime path (see 4.2). **V** |

- **`packages/` folder:** 150 tracked files, including jQuery.1.5.1, jQuery.1.7, jquery.mobile.0.5.3, jQuery.Mobile.MVC.0.0.2, jQuery.Validation.1.8.0/1.8.1, knockoutjs, Modernizr.1.7/2.0.6 and unobtrusive. It does not match packages.config. **V**
- **Unobtrusive validation is off in practice.** `Account/Index` uses `Html.ValidationMessageFor`, and the stale config sets `ClientValidationEnabled` / `UnobtrusiveJavaScriptEnabled` to true. But jquery.validate and unobtrusive are never served, so validation is server-side only. **V**/**I**

### 4.2 BundleConfig

- **Registration.** `App_Start/BundleConfig.cs:10–37` registers the following, and is called from `Global.asax.cs:56`: **V**

  | Bundle | Source |
  |---|---|
  | `~/bundles/jquery` | `~/Scripts/jquery-1.*` (the wildcard would match the 1.5.1, 1.6.x, 1.7.1 and 1.9.1 files) |
  | `~/bundles/jqueryui` | |
  | `~/bundles/jqueryval` | |
  | `~/bundles/modernizr` | |
  | `~/Content/css` | site.css |
  | `~/Content/themes/base/css` | 1.8.12 theme CSS |

- **Never rendered.** No view renders any of these bundles. **V**

### 4.3 csproj and the file system

- **Content list.** `Epi.Web.csproj` lists 300 Scripts/Content/Views items, and all exist on disk. **V**
- **On disk but not in the csproj:** Content/css/bootstrap.txt, about 27 images, and Content/Text/EmailList-Bulk.xlsx. **V**
- **Framework references:** TargetFramework v4.8, MVC 4.0, WebPages 2.0, and Microsoft.Web.Mvc.FixedDisplayModes 1.0.1 (csproj:99). **V**
- **FixedDisplayModes not wired up.** No `FixedRazorViewEngine` is registered in code. **V**
- **Second project file.** `Epi.Web_Bad.csproj` also exists. **V**
- **Missing file:** `PagerPartial` (§2). **V**

**Orphaned (on disk, not served by any layout or view). All V.**

| Area | Files |
|---|---|
| jQuery | Scripts/jquery.js (v1.3.2), jquery-1.5.1(.min), jquery-1.6.2.min, jquery-1.6.3(.min).js, jquery-1.6.3-vsdoc, jquery-1.6.min.js (header says **1.6.4**), jquery-1.9.1(.min/.map/.intellisense), `_references.js` (references 1.9.1) |
| jQuery UI | jquery-ui-1.8.12(.min).js, Scripts/jquery.ui.all.css, Content/themes/base/* (1.8.12), Content/css/jquery-ui-1.8.16.custom.css (the ui-lightness copy is the one served) |
| jQuery Mobile | jquery.mobile-1.0b3(.min) js+css, jquery.mobile-1.1.1.min.js, jquery.mobile*.min.css, jquery.mobile.theme-1.1.1(.min).css, themes/D(.min).css, EpiTheme(.min).css, jqm-datebox.core.js, jqm-datebox.mode.flipbox.js, jqm-datebox.css, jqm-docs.js, demos.css |
| Bootstrap and frameworks | Scripts/bootstrap(.min).js and Content/bootstrap*.css (3.3.7), knockout-2.0.0, modernizr-2.0.6-development-only, PIE.htc |
| Validation | jquery.validate*, jquery.unobtrusive-ajax*, jquery.validate.unobtrusive* |
| Epi | MobileCheckCodeEngine.js |
| Other plugins | autoNumeric-1.7.4.js, jloading-overlay.js/.css, jquery.number_format.js, jquery.simpledialog.0.1.min.js/.css |
| Other CSS | Site.css (BundleConfig only) |

## 5. Mobile display modes

`Global.asax.cs:51–53` inserts three `DefaultDisplayMode("Mobile")` entries at index 0. They are inserted in the order Android, Opera Mobi, iPad. **V**

| Eval order | ContextCondition | Result |
|---|---|---|
| 1 | `context.Request.UserAgent` contains `"iPad"` | Mobile **V** |
| 2 | UA contains `"Opera Mobi"` | Mobile **V** |
| 3 | UA contains `"Android"` | Mobile **V** |
| 4 | built-in MVC "Mobile" mode: `GetOverriddenBrowser().IsMobileDevice` (browser caps) | Mobile **I** (MVC 4 default) |
| 5 | default | desktop |

Lines 48–49 and 59–68 are commented-out older variants (separate Android/Opera modes and a broad combined condition). **V**

**Consequences**

- **Overrides can't force desktop.** The three custom conditions read the raw User-Agent and **ignore the browser override**, so a "Desktop" override cannot force desktop on Android, iPad or Opera Mobi. Only mode 4 honours it. **V** (code) / **I** (runtime)
- **Null User-Agent probably throws.** The conditions have no null check, so a request without a User-Agent probably throws `NullReferenceException` during view lookup. **I**
- **The view switcher is unreachable.** `ViewSwitcherController.cs:8–15` calls `SetOverriddenBrowser` / `ClearOverriddenBrowser`, which store a cookie (default `.ASPXBrowserOverride`, **I**). It then calls `Redirect(returnUrl)` without validating the URL, which is an **open redirect** if the action is reachable.
  - `RouteConfig.cs` has no generic `{controller}/{action}` route; the default route is commented out at lines 23–27 and at the end of the file. **V**
  - There is no ViewSwitcher route. **V**
  - The `_ViewSwitcher` partial is commented out (`_Layout.Mobile.cshtml:131`). **V**
  - So the switcher is unreachable. **I**
- **A second, independent mobile flag drives field rendering.** Controllers compute it separately from the display mode. **V**
  - `SurveyController.cs:80–89` sets it from `Request.Browser.IsMobileDevice || SurveyHelper.IsMobileDevice(UA)`.
  - `SurveyHelper.cs:403` matches `Opera Mobi`, `Android`, `Mobile`, `Phone` or `Opera Mini`, and `IsAndroid` is a substring check.
  - `Utility/FormProvider.cs:22–47` uses the flag to set `form.IsMobile`, which selects the `Mobile*` field renderers (datebox, JQM checkboxradio refresh).
  - The two flags can disagree. An iPhone (`Mobile` token) always gets the mobile fields, but gets the mobile *layout* only if browser caps report it as mobile. **I** If it gets the desktop layout, the mobile renderers call JQM/datebox APIs that are not loaded.

**Modern user agents**

| Client | UA today | Layout | Field renderers |
|---|---|---|---|
| iPadOS 13+ Safari (not mini) | desktop macOS UA, no `iPad` token ([WebKit Safari 13](https://webkit.org/blog/9674/new-webkit-features-in-safari-13/)) **V** | **desktop** **I** | desktop **I** |
| Android phone | contains `Android` and `Mobile` | mobile | mobile |
| Android tablet | contains `Android` | **mobile** (tablets get the phone UI) | mobile |
| iPhone | `iPhone … Mobile` | depends on browser caps **U** | mobile |
| Opera Mobile | `Opera Mobi` (rare today) | mobile | mobile |
| Chrome "Request desktop site" on Android | desktop Linux UA | desktop | desktop |

**Mobile-only latent defects**

- **Mobile `.dialog("open")` remains a compatibility risk.** jQuery Mobile 1.1.1's `mobile.dialog` widget exposes `close` but no `open`; older mobile view and CheckCodeEngine calls use the jQuery UI dialog API. The offline mobile smoke does not exercise those dialogs; validate each rendered workflow before changing it.
- **Autocomplete runtime gap fixed.** The mobile layout now loads its local jQuery UI 1.8.16 bundle and autocomplete stylesheet. The offline Edge smoke verifies the plugin remains available after jQuery Mobile loads and can select a synthetic result. The MVC endpoint and hosted form path remain untested by this smoke.
- **sliderAccess dependency is now present.** The mobile layout loads jQuery UI before `jquery-ui-sliderAccess.js`; slider behavior still needs field-level browser coverage.

## 6. Plugins and breaking-API usage

### 6.1 Plugin stack, per layout

| Plugin | Version | Served on | Depends on | Status |
|---|---|---|---|---|
| jQuery UI (full custom + legacy modules) | 1.8.16 + 1.8.17 | _Layout | jQuery ≤1.8 (uses `$.browser`, `$.curCSS`, `.andSelf`) | blocks jQuery 1.9+ |
| jQuery UI (local npm) | 1.13.3 | _LayoutPage2, _LayoutPage3 | jQuery `<4.0.0` | Manager widget smoke and synthetic report flows pass |
| jQuery Migrate (local npm) | 3.6.0 | _LayoutPage2, _LayoutPage3 | jQuery 3.x | zero warnings in tested Manager and hosted report flows |
| jQuery Mobile | 1.1.1 | _Layout.Mobile | jQuery **1.6.4 or 1.7.1 only** ([JQM 1.1.1 notes](https://blog.jquerymobile.com/2012/07/12/jqm-1-1-1/)) **V** | abandoned project |
| datebox / simpledialog / simpledialog2 | 1.0.1 (2012) | _Layout.Mobile | JQM 1.1 | abandoned |
| validationEngine | 2.2.4 / 3.0.0 | _Layout and _Layout.Mobile / _LayoutPage2 | old build uses `.live`/`.die`; Manager has a local prompt-API adapter | legacy builds still block jQuery 1.9+ |
| maskedinput | 1.3 | legacy layouts; Manager-specific copy on _LayoutPage2 | original uses `$.browser` at load; Manager copy guards the IE branch and updates event APIs | legacy copies still block jQuery 1.9+ |
| bgiframe | 2.1.2 | _Layout only | `$.browser` at **load**; IE6-only purpose | removed from Manager with the jQuery UI upgrade |
| timepicker-addon / sliderAccess | 0.9.9 / 0.2 | _Layout, _LayoutPage2 (+ sliderAccess on mobile) | jQuery UI slider/datepicker | Manager uses a compatibility copy; broader widget coverage remains open |
| idletimeout / idletimer / idle-timer.js | 1.2 / 0.8.092209 / U | _Layout, _LayoutPage2 | jQuery UI dialog | old |
| jQuery Tools | 1.2.7 (tooltip) | all four | no hits in the scan | name collision on `$.fn.tooltip` |
| Bootstrap | 4.6.2 | CSS only on _LayoutPage2; JS on _LayoutPage3 | JS requires jQuery ≥1.9.1; some components require Popper | Report startup and synthetic report-open flow checked; other gadgets remain unverified |
| awesomplete / mobileautocomplete | U | _Layout, _LayoutPage2 / mobile | none (vanilla) | ok |
| c3 / d3 / wordcloud2 | 0.7.15 / 5.8.2 / U | SurveyManager, Report | none | old, no advisories |
| Modernizr | 2.0.6 | **not served** | | |

**Check-code runtime.** The check-code runtime is Epi-authored JS, and the copy served depends on the layout: **V**

- **`CheckCodeEngineV1.js`**: served by the survey layouts (`_Layout` and `_Layout.Mobile`).
- **`CheckCodeEngine.js`**: served by `_LayoutPage2`.
- **`MobileCheckCodeEngine.js`**: on disk but orphaned.

The C# `Rule_*.ToJavaScript` output calls its `CCE_*` functions. The runtime is coupled to the following:

- validationEngine `hidePrompt` (`CheckCodeEngineV1.js:2746`)
- datebox: 12 calls, e.g. `:1190` `datebox('disable')`
- JQM `checkboxradio("refresh")` (`:1512`, `:1517`)
- jQuery UI datepicker/timepicker

### 6.2 Breaking-API call sites (non-comment)

Target: jQuery 1.9 (removals) and 3.x. Counts are call sites. **V** (grep); whether each one breaks at runtime is **I**.

| API | Epi JS (served) | Views (inline) | C#-emitted JS | Vendor (served) |
|---|---|---|---|---|
| `$.browser` (removed 1.9) | – | – | – | maskedinput-1.3.js:8 (load-time), :369; bgiframe-2.1.2.js:9 (load-time); jquery.ui.core.js:80; jquery.ui.mouse.js:107; jquery.ui.dialog.js:802, 827; jquery.mobile-1.1.1.js:814 |
| `.live` / `.die` (removed 1.9) | – | Survey/Index.Mobile.cshtml:409 | – | validationEngine.js:27, 67–69 (live), 103–107 (die); jquery.mobile.simpledialog.min.js:8 |
| `.size()` (removed 3.0) | Print.js:5, 8 | – | – | validationEngine.js:615+; jquery-ui-1.8.16.custom.min.js ×5 |
| `.andSelf` / `$.curCSS` / `attrFn` / `$.event.handle` | – | – | – | jquery.ui.core.js:201 (andSelf), curCSS ×11 in UI 1.8.17 files incl. position.js:104+; UI 1.8.16 custom: curCSS ×19, andSelf ×6, attrFn ×1; dialog.js:42, 400 (attrFn); jquery.mobile-1.1.1.js:1795 (attrFn), :1807 (`$.event.handle`) |
| `$(window).load(fn)` (removed 3.0) | – | – | **AutoComplete.cs:282, Select.cs:259** (MobileAutoComplete.cs:286 is commented) | – |
| `.attr()`/`.removeAttr()` for checked/disabled/selected (semantics changed 1.9; use `.prop`) | CheckCodeEngineV1.js: 20 (checked ×5, disabled ×9, selected ×6; e.g. 649 `.attr("selected","Yes")`, 1167, 1306 `.attr('disabled', false)`, 1512, 1543); CheckCodeEngine.js: 19 | Account/Index.cshtml:13, 41; SurveyManager now uses `.prop()` for checked state | Hidden.cs:105, MirrorField.cs:102, MobileMirrorField.cs:89, MobileNumericTextBox.cs.cs:106 | – |
| `.bind` / `.delegate` (deprecated 3.0, still present in 3.7) | – | `.bind` ×5 in unchanged layouts; `.delegate` ×11 (FormResponse/Index.Mobile:48, …) | – | Legacy survey vendors remain; Manager compatibility copies use `.on()` |
| `$.parseJSON` (deprecated 3.0, removed 4.0) | – | – (SurveyManager uses `JSON.parse`) | – | – |
| `$.trim` (deprecated 3.5) | – | Survey/Index:442, Survey/Index.Mobile:443 | – | – |
| positional `:first` etc. (deprecated 3.4) | Print.js:28 `body:first` | _Layout:94, _LayoutPage2:72, _LayoutPage3:77, Survey/Index:277 | – | – |
| `async:false` XHR (deprecated by browsers) | – | ×22 (FormResponse/Index.Mobile:136, …) | – | – |

**Fatal at page load if jQuery ≥1.9 is served:**

- **`_Layout`:** maskedinput and bgiframe both use `$.browser` at load time. Survey Manager uses an isolated guarded masked-input copy and no longer loads bgiframe.
- **`_Layout.Mobile`:** maskedinput uses `$.browser` at load time; JQM 1.1.1 hard-requires jQuery ≤1.7.1.

**I:** jQuery Migrate 1.x restores `$.browser`, `.live` and `.die`.

## 7. Security advisories for served and declared versions

Source: OSV (npm ecosystem). **V**

| Component | Served where | Advisories |
|---|---|---|
| jquery 1.6.3 / 1.7.1 | mobile, desktop, admin | CVE-2012-6708 [GHSA-2pqj-h3vj-pqgw](https://github.com/advisories/GHSA-2pqj-h3vj-pqgw), CVE-2015-9251 [GHSA-rmxg-73gg-4p98](https://github.com/advisories/GHSA-rmxg-73gg-4p98), CVE-2019-11358 [GHSA-6c3j-c64m-qhgq](https://github.com/advisories/GHSA-6c3j-c64m-qhgq), CVE-2020-7656 [GHSA-q4m3-2j7h-f7xw](https://github.com/advisories/GHSA-q4m3-2j7h-f7xw), CVE-2020-11023 [GHSA-jpcq-cgw6-v4j6](https://github.com/advisories/GHSA-jpcq-cgw6-v4j6) |
| jquery 3.8.0 (local npm asset) | report | no advisories found by the current npm audit |
| jquery 3.5.0 (declared only) | – | no report asset; the report's prior 1.12.4 advisory is remediated, but other served 1.x cores remain vulnerable |
| jquery-ui 1.8.16 / 1.8.17 | desktop, admin | CVE-2010-5312 [GHSA-wcm2-9c89-wmfm](https://github.com/advisories/GHSA-wcm2-9c89-wmfm), CVE-2012-6662 [GHSA-qqxp-xp9v-vvx6](https://github.com/advisories/GHSA-qqxp-xp9v-vvx6), CVE-2016-7103 [GHSA-hpcf-8vf9-q4gj](https://github.com/advisories/GHSA-hpcf-8vf9-q4gj), CVE-2021-41182 [GHSA-9gj3-hwp5-pmwc](https://github.com/advisories/GHSA-9gj3-hwp5-pmwc), CVE-2021-41183 [GHSA-j7qv-pgf6-hvh4](https://github.com/advisories/GHSA-j7qv-pgf6-hvh4), CVE-2021-41184 [GHSA-gpqq-952q-5327](https://github.com/advisories/GHSA-gpqq-952q-5327), CVE-2022-31160 [GHSA-h6gj-6jjq-h8g9](https://github.com/advisories/GHSA-h6gj-6jjq-h8g9) |
| jquery-ui 1.13.3 (local npm asset) | report | no advisories found by the current npm audit |
| jquery-mobile (all versions) | mobile | [GHSA-fj93-7wm4-8x2g](https://github.com/advisories/GHSA-fj93-7wm4-8x2g) XSS, **no fixed version** |
| bootstrap 4.6.2 | admin, report | The earlier 4.2.1 version was affected by CVE-2019-8331 [GHSA-9v3m-8fp8-mj99](https://github.com/advisories/GHSA-9v3m-8fp8-mj99); 4.6.2 is outside its affected range but is unsupported. |
| bootstrap 3.3.7 (on disk, unserved) | – | CVE-2016-10735, CVE-2018-14040, CVE-2018-14042, CVE-2018-20676, CVE-2018-20677, CVE-2019-8331, CVE-2024-6485 |
| bootstrap 3.4.1 (declared) | – | CVE-2024-6485 [GHSA-vxmc-5x29-h64v](https://github.com/advisories/GHSA-vxmc-5x29-h64v), CVE-2025-1647 [GHSA-q58r-hwc8-rm9j](https://github.com/advisories/GHSA-q58r-hwc8-rm9j); 5.3.8+ has none |
| jquery-validation 1.19.4 (declared, unserved) | – | CVE-2022-31147, CVE-2025-3573; 1.21.0+ has none |
| xlsx via unpinned unpkg (currently 0.18.5) | admin | CVE-2023-30533 [GHSA-4r6h-8v6p-xvw6](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6), CVE-2024-22363 [GHSA-5pgg-2g8v-p4x9](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9). Fixed builds are published only on the SheetJS CDN, not npm (**I**). |
| maskedinput, d3 5.8.2, c3 0.7.15, awesomplete, json2csv 5.0.7 | | no OSV entries found (absence ≠ safe) |

**Supply-chain risks:**

- **Unpinned CDN URLs.** The unpkg and jsDelivr URLs have no version pin and no SRI, so the code served can change without any repo change.
- **Report jQuery advisories.** The report's formerly served jQuery 1.12.4
  advisories are remediated by the 3.8.0 route update. The desktop/mobile
  layouts still serve vulnerable 1.x files.

**Latest npm versions (checked 2026-12-08, V):**

| Package | Latest |
|---|---|
| jquery | 4.1.0 |
| jquery-migrate | 4.0.2 |
| jquery-ui | 1.14.2 |
| bootstrap | 5.3.9 |
| jquery-validation | 1.22.1 |

The report route pins jQuery **3.8.0** with Migrate **3.6.0** because its
jQuery UI 1.13.3 peer range excludes jQuery 4. The remaining layout upgrades
are still gated by the plugin and field-renderer compatibility work (**V**).

## 8. Findings from the original inventory

1. **SurveyManager Bootstrap failure: since reproduced and fixed.** See [current verification](#current-verification).
2. **Duplicate jQuery on mobile.** `_Layout.Mobile.cshtml:20–21` loads 1.6.3, then 1.7.1. **V**
3. **Mixed jQuery UI 1.8.16 / 1.8.17** on `_Layout` and `_LayoutPage2`. **V**
4. **Mobile dialog compatibility needs browser coverage; autocomplete dependency is now loaded and its plugin flow passes offline** (§5).
5. **Display-mode override ignored; probable null-UA crash; open redirect in an unreachable ViewSwitcher** (§5). **V**/**I**
6. **Missing files.** `PagerPartial` is missing **V**. The desktop `FormResponse/Index` view is missing, which probably causes a view-not-found error on desktop **I**.
7. **Manifests misreport what is served.** packages.config claims jQuery 3.5.0, Bootstrap 3.4.1 and Validation 1.19.4, none of which is on disk or served. **V**
8. **IE-era markup.** `X-UA-Compatible` meta; bgiframe (an IE6 shim); PIE.htc references, all commented out. **V**

## 9. Proposed migration sequence (gated)

**Every step:**

- **Rollback:** each step is a layout-scoped change, so rollback is a revert of that layout's file plus its assets. **V**
- **Gate:** no step starts until the test lane's seams for it are green against the *current* behavior.
- **Hosting:** a hosted app needs a test root `Web.config` (absent, per BUILDING.md), plus database and WCF service stand-ins or fakes.

| Step | Change | Tests required first (test lane) | Gate to proceed | Risks | Rollback |
|---|---|---|---|---|---|
| **a. Characterize** | No product change | S1–S9 (§10) | All seams pass on the baseline; browser checklist B1 recorded (manual if no host) | Hosting may be impossible short-term, so rely on static and controller seams plus a static harness | n/a |
| **b. One jQuery and one jQuery UI per layout** | Mobile now uses one 1.7.1 core and loads the 1.8.16 bundle for autocomplete and sliderAccess. Desktop/admin still mix 1.8.16 and 1.8.17 components. Delete the bgiframe load after compatibility checks. | S6 manifest snapshot updated; B1 survey entry, dates and dialogs | Snapshot diff equals intended removals; B1 unchanged | Subtle dialog differences between 1.8.16 and 1.8.17 | revert layout |
| **c. jQuery Migrate diagnostics** | Desktop/admin: move 1.7.1 → 1.12.4 + **Migrate 1.4.1** (development build, warnings logged). Mobile layout **stays on 1.7.1** because JQM 1.1.1 requires it. | S6; B1 run with the console captured; warning inventory | Zero *errors*; warnings catalogued per call site | maskedinput/bgiframe `$.browser` load failures (Migrate 1.x restores `$.browser`) | revert layout |
| **d. Replace plugins** | **Mobile (decision needed):** (1) responsive single layout (Bootstrap 5 or plain CSS) with native `<input type=date/time>`, dropping JQM, datebox and simpledialog and possibly display modes; (2) interim JQM 1.4.5 + datebox 4.x (still abandoned, still has the unfixed XSS); (3) keep JQM 1.1.1 isolated on 1.7.1 (status quo, accepts the risk). **Recommend (1).** **Desktop:** validationEngine → its current release or native/jquery-validation; maskedinput → maintained fork or native `pattern`; drop bgiframe; one idle-timeout library; replace jQuery Tools tooltip. **CheckCodeEngine:** abstract the date/checkbox/validation-prompt calls behind CCE_* adapters before swapping widgets. | S2, S3, S4, S5, S7; B1/B2 per field type; mobile device matrix (§5 table) | All field types render and check-code rules (hide/show/enable/disable/assign/goto/dialog) behave identically on both renderers | Largest change; mobile UX change; iPad behavior | per-layout flag (e.g. appSetting that selects the old or new layout) |
| **e. jQuery 3.8.0 + Migrate 3.6.0** | The report route is already on this pair. For remaining eligible layouts, first fix Epi call sites from §6.2: `.attr`→`.prop`; `.live/.delegate/.bind`→`.on`; `$.parseJSON`→`JSON.parse`; `$(window).load`→`.on('load')` **in the C# emitters**; `.size()`→`.length`; `$.trim`→`String.prototype.trim`; positional selectors. Then remove Migrate once the warning count is 0. | S4 C#-emission assertions updated in the same PR; S5; B1/B2 with Migrate warnings at 0 | Migrate warnings 0; B1/B2 pass | Hidden `attr("checked")` semantics in check-code; emitter output changes need the S4 snapshot updated at the same time | revert, or restore Migrate |
| **f. jQuery UI 1.14.x, Bootstrap 5.3.x, CDN hygiene** | Upgrade jQuery UI (datepicker/dialog/autocomplete/slider) and timepicker. Bootstrap 4.6.2 → 5.3.x markup migration (data-bs-*, Popper bundle) in SurveyManager/Report. The report's code.jquery.com scripts are now local; address remaining external scripts. Pin xlsx (SheetJS CDN fixed build) and json2csv with SRI. Resolve the `$.fn.tooltip` collision. | S6; B3 SurveyManager/Report checklist (export to xlsx/csv, charts, modals) | B3 passes; no unpinned or SRI-less external script remains | Bootstrap markup churn; xlsx API changes | revert layout |
| **g. Remove dead assets, fix manifests** | Delete the orphans in §4.3, BundleConfig + Web.Optimization (or start rendering it), vsdoc/intellisense files and `packages/` remnants. Make packages.config truthful, or move client assets to LibMan/npm. Remove the IE-era meta/PIE. Fix or delete PagerPartial refs, EIWST/View.Mobile and the FormResponse desktop view. | S1, S6 (every referenced file exists; no unreferenced file under Scripts/Content) | S6 reports 0 missing and 0 orphaned | Something referenced dynamically (e.g. a config-driven URL) | git revert |

**Coupling and sequencing constraints:**

- **Mobile stays on 1.7.1 until JQM is replaced.** Step (c) is desktop/admin only.
- **Step (d) gates step (e) for the mobile layout.**
- **Do not reintroduce manager Bootstrap JS as part of a jQuery upgrade.** The manager now uses Bootstrap CSS only; any new JS plugin needs its own B3 check.
- **Pair with display-mode tests.** PRIORITIES.md item 3 also asks to confirm display-mode behavior first; S2 covers that.

## 10. Test seams requested from the test lane

| ID | Seam | Kind | Needs a host? |
|---|---|---|---|
| S1 | **Route table**: the routes in `RouteConfig` (no default and no ViewSwitcher route); the static-file ignore list | unit (RouteCollection + fake HttpContext) | no |
| S2 | **Display-mode selection**: for a UA matrix (null, empty, iPad legacy, iPadOS 13 desktop UA, Android phone, Android tablet, iPhone, Opera Mobi, desktop Chrome/Edge/Firefox), assert the selected `DisplayModeProvider` mode id; assert override-cookie behavior (currently ignored for the 3 custom modes) | unit (DisplayModeProvider + fake HttpContextBase) | no |
| S3 | **Layout resolution per action**: for each controller action, the view name returned and its effective layout under desktop and Mobile modes (including `View("Index")` on FormResponse with no desktop view) | controller tests + RazorViewEngine with a VirtualPathProvider over `Views/`, or a static parse of `Layout =` / `_ViewStart` | no (static) / partial |
| S4 | **Field-renderer emission**: `FormProvider` IsMobile/IsAndroid per UA; snapshot the HTML/JS emitted by each `Epi.DynamicForms.Core/Fields/*` renderer (desktop and Mobile*), including `$(window).load` and `.attr('disabled')` | unit | no |
| S5 | **Check-code JS emission**: snapshot `Rule_*.ToJavaScript` output for representative check-code (hide/unhide, enable/disable, assign, goto, dialog, date functions) to lock the `CCE_*` contract | unit | no |
| S6 | **Asset manifest**: parse every `.cshtml`; extract `<script src>`/`<link href>`/`Url.Content`; assert each local file exists; snapshot the ordered list per layout and view; list external URLs with pin/SRI flags; report orphaned files under Scripts/Content | static test (NUnit or script) | no |
| S7 | **JS unit harness** for `CheckCodeEngineV1.js`, `CheckCodeEngine.js`, `Print.js` and `jquery.Epi.Survey.Components.js` against fixture DOM, run with each candidate jQuery (1.7.1, 1.12.4+Migrate for the diagnostic transition, 3.8.0+Migrate 3.6.0) and Migrate warnings collected | headless browser or jsdom static page | no ASP.NET host |
| S8 | **Static layout harness pages**: one HTML per layout loading its exact script stack (from S6) plus fixture form markup; assert no console errors at load and that the expected `$.fn.*` plugins are defined (would catch the Bootstrap guard and mobile `dialog`/`autocomplete` gaps) | headless browser | no ASP.NET host |
| S9 | **Hosted browser smoke** (B1 survey desktop: entry, validation, masks, date/time, dialogs, idle timeout, check-code; B2 survey mobile with the same items plus datebox and checkboxradio; B3 SurveyManager/Report: export, charts, modals, tooltips; plus a keyboard/a11y pass) | Playwright against IIS Express | **yes**: test root `Web.config`, DB/WCF fakes or a seeded environment |

The NUnit baseline covers custom display modes, view-level literal assets, layout order, route-dependent images and mobile theme images. The offline S8-style checks cover Survey Manager and the mobile script stack, but do not render the complete Razor view. Hosted S9 coverage now includes seeded survey entry/submission, autocomplete, mobile Exit cancellation, CheckCodeEngine simple-dialog open/close and Yes/No/text/date workflows, mobile Save/draft reload and saved-link email validation, and generated mobile datebox month navigation, date selection and open/close; broader S9 workflows and remaining mobile dialog workflows remain open. See [current verification](#current-verification).

## 11. Unknowns

- **Real configuration:** the deployed `CUSTOM_THEME`, Omniture URLs and enablement, and whether a root `Web.config` in production registers extra modules or headers (e.g. CSP).
- **Unconfirmed runtime behavior:** all items marked **I** above, especially:
  - mobile layout resolution for explicit `Layout = "~/Views/Shared/_Layout.cshtml"`
  - the null-UA exception
  - iPhone browser-caps detection
  - mobile related-record navigation with a seeded parent/child survey; the existing CheckCodeEngine coverage exercises the JavaScript dialog helpers, not every generated survey rule
- **Unversioned files:** jquery.numeric.js, awesomplete, mobileautocomplete.js and idle-timer.js have no version headers. WordCloud's upstream version has since been identified; see current verification.
- **Commit history unreviewed:** whether `Epi.Web_Bad.csproj` or `packages/` contents are used by any build or deploy script.
- **External dependencies:** the current views still reference reCAPTCHA and Google Fonts; the original unpinned xlsx and json2csv references are no longer active.
