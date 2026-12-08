'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Survey', 'Epi.Web');
    const layout = fs.readFileSync(path.join(web, 'Views', 'Shared', '_Layout.Mobile.cshtml'), 'utf8')
        .replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g, '');
    const mobileView = fs.readFileSync(path.join(web, 'Views', 'Survey', 'Index.Mobile.cshtml'), 'utf8')
        .replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g, '');
    const executableMobileView = mobileView
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
    const scripts = [...layout.matchAll(/<script\b[^>]*\bsrc="@Url\.Content\("~\/(Scripts\/[^"]+)"\)"/gi)]
        .map(match => match[1]);
    const autocompleteHandler = mobileView.match(
        /function GetAutoComplete_Val\(obj, SurveyId, TableName\) \{[\s\S]*?\n    \}(?=\s*function EnableAllControls)/
    );
    const jqueryUiCss = path.join(web, 'Content', 'css', 'jquery-ui-manager', 'jquery-ui.min.css');
    const nativeCss = path.join(web, 'Content', 'css', 'mobile-native.css');
    assert.ok(scripts.includes('Scripts/jquery-ui-report-1.13.3.js'),
        'Expected the mobile layout to load the current jQuery UI autocomplete and dialog plugins');
    assert.ok(scripts.includes('Scripts/mobile-dialogs.js'),
        'Expected the mobile layout to load the native mobile dialog helper');
    assert.ok(layout.includes('jQuery.fn.uiDialog = jQuery.fn.dialog;'),
        'Expected the layout to preserve the jQuery UI dialog API');
    assert.doesNotMatch(layout, /jquery\.mobile-\d|jquery\.mobile\.(?:datebox|simpledialog|structure|theme)|jqm-datebox|jquery\.simpledialog/i,
        'Expected the mobile layout to avoid jQuery Mobile assets');
    assert.ok(autocompleteHandler, 'Expected the mobile survey view to define its autocomplete handler');
    assert.doesNotMatch(executableMobileView, /\.dialog\s*\(/,
        'Expected active mobile survey dialog calls to avoid the jQuery Mobile .dialog plugin');
    for (const id of ['dialog', 'VideoDialog', 'RelateNavigation']) {
        assert.ok(executableMobileView.includes(`$("#${id}").uiDialog(`),
            `Expected the mobile survey view to initialize #${id} through the jQuery UI dialog alias`);
    }

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({
            hasTouch: true,
            isMobile: true,
            offline: true,
            serviceWorkers: 'block',
            userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
            viewport: { width: 390, height: 844 }
        });
        try {
            const page = await context.newPage();
            const errors = [];
            const migrateWarnings = [];
            let autocompleteRequest = null;
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => {
                if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                    migrateWarnings.push(message.text());
                }
            });
            page.on('dialog', dialog => void dialog.accept());
            const fixture = '<!doctype html><html><body class="native-mobile"><input id="IsMobile" type="hidden" value="true"><form id="myform"><label for="mvcdynamicfield_Question">Answer</label><input id="mvcdynamicfield_Question"><label for="MobileDate">Date</label><input id="MobileDate" type="date" value="2026-03-12" required><label for="MobileTime">Time</label><input id="MobileTime" type="time" step="1" value="09:12:34" required><label for="MobileChoice">Choice</label><select id="MobileChoice"><option value="one">One</option></select><input id="MobileCheckbox" type="checkbox"></form><input id="mvcdynamicfield_DialogProbe" type="hidden"><div id="DialogBox" style="display:none"><label id="DialogBoxPrempt"></label><input id="DialogBoxInput"><input id="DialogBoxDateInput" type="date" style="display:none"><input id="DialogBoxTimeInput" type="time" step="1" style="display:none"><button id="YesButton" type="button"></button><button id="NoButton" type="button"></button><button id="DialogBoxOkButton" type="button" onclick="CCE_DialogBoxOkButton_Click()"></button><button id="DialogBoxCancelButton" type="button" onclick="CCE_CloseDialogBox()"></button><input id="DialogBoxHiddenField"><input id="DialogBoxType"></div></body></html>';
            await page.route('http://localhost/**', route => {
                const requestUrl = new URL(route.request().url());
                if (requestUrl.pathname.toLowerCase() === '/survey/getautocompletelist') {
                    autocompleteRequest = requestUrl;
                    return route.fulfill({
                        contentType: 'application/json',
                        body: JSON.stringify(['one', 'only'])
                    });
                }
                return route.fulfill({ contentType: 'text/html', body: fixture });
            });
            await page.goto('http://localhost/');
            await page.addStyleTag({ path: nativeCss });
            await page.addStyleTag({ path: jqueryUiCss });
            for (const script of scripts) {
                await page.addScriptTag({ path: path.join(web, script) });
                if (script === 'Scripts/jquery-ui-report-1.13.3.js') {
                    await page.addScriptTag({ content: 'jQuery.fn.uiDialog = jQuery.fn.dialog;' });
                }
            }
            await page.evaluate(() => {
                window.autocompleteSelection = null;
                window.SetCodes_Val = (...args) => { window.autocompleteSelection = args; };
            });
            await page.addScriptTag({
                content: autocompleteHandler[0]
                    .replace('@Url.Action("GetAutoCompleteList", "Survey")', '/Survey/GetAutoCompleteList')
            });

            const versions = await page.evaluate(() => ({
                jquery: jQuery.fn.jquery,
                jqueryMigrate: jQuery.migrateVersion,
                jqueryUi: jQuery.ui.version,
                validationEngine: typeof jQuery.fn.validationEngine,
                autocomplete: typeof jQuery.fn.autocomplete,
                jqueryUiDialog: typeof jQuery.fn.uiDialog,
                mobileDialog: typeof window.ShowMobileDialog
            }));
            assert.deepEqual(versions, {
                jquery: '3.8.0',
                jqueryMigrate: '3.6.0',
                jqueryUi: '1.13.3',
                validationEngine: 'function',
                autocomplete: 'function',
                jqueryUiDialog: 'function',
                mobileDialog: 'function'
            });

            const nativeDate = page.locator('#MobileDate');
            const nativeTime = page.locator('#MobileTime');
            assert.equal(await nativeDate.getAttribute('type'), 'date');
            assert.equal(await nativeDate.getAttribute('required'), '');
            assert.equal(await nativeTime.getAttribute('type'), 'time');
            assert.equal(await nativeTime.getAttribute('step'), '1');
            assert.equal(await nativeTime.getAttribute('required'), '');
            assert.equal(await page.locator('#MobileChoice').evaluate(element => element.tagName), 'SELECT');
            await nativeDate.fill('2026-04-05');
            await nativeTime.fill('23:59:58');
            assert.equal(await nativeDate.inputValue(), '2026-04-05');
            assert.equal(await nativeTime.inputValue(), '23:59:58');

            await page.evaluate(() => ShowMobileDialog(
                'Native mobile dialog',
                '<button type="button" rel="close" id="mobileDialogClose">Close</button>'));
            const mobileDialog = page.locator('.epi-mobile-dialog');
            await mobileDialog.waitFor({ state: 'visible' });
            await mobileDialog.locator('#mobileDialogClose').click();
            await mobileDialog.waitFor({ state: 'hidden' });

            await page.locator('#DialogBox').evaluate(element =>
                jQuery(element).uiDialog({ autoOpen: false, modal: true }));
            await page.evaluate(() =>
                CCE_ContextOpenDialogBox('Synthetic date', 'MM-DD-YYYY', 'DialogProbe', 'Enter a date'));
            const checkCodeDialog = page.locator('#DialogBox');
            const checkCodeDate = checkCodeDialog.locator('#DialogBoxDateInput');
            await checkCodeDate.waitFor({ state: 'visible' });
            await checkCodeDate.fill('2026-05-06');
            await checkCodeDialog.locator('#DialogBoxOkButton').click();
            await checkCodeDialog.waitFor({ state: 'hidden' });
            assert.equal(await page.locator('#mvcdynamicfield_DialogProbe').inputValue(), '2026-05-06');

            await page.evaluate(() =>
                CCE_ContextOpenDialogBox('Synthetic time', 'HH:MM AMPM', 'DialogProbe', 'Enter a time'));
            const checkCodeTime = checkCodeDialog.locator('#DialogBoxTimeInput');
            await checkCodeTime.waitFor({ state: 'visible' });
            await checkCodeTime.fill('23:59:58');
            await checkCodeDialog.locator('#DialogBoxOkButton').click();
            await checkCodeDialog.waitFor({ state: 'hidden' });
            assert.equal(await page.locator('#mvcdynamicfield_DialogProbe').inputValue(), '23:59:58');

            const answer = page.locator('#mvcdynamicfield_Question');
            await answer.fill('o&n');
            await answer.evaluate(element =>
                GetAutoComplete_Val(element, 'synthetic-survey', 'Question'));
            assert.ok(autocompleteRequest, 'The mobile handler should request autocomplete results');
            assert.equal(autocompleteRequest.pathname, '/Survey/GetAutoCompleteList');
            assert.equal(autocompleteRequest.searchParams.get('SourceTableName'), 'Question');
            assert.equal(autocompleteRequest.searchParams.get('SelectedValue'), 'o&n');
            assert.equal(autocompleteRequest.searchParams.get('SurveyId'), 'synthetic-survey');
            await answer.fill('');
            await answer.click();
            await answer.pressSequentially('on');
            const options = page.locator('.ui-autocomplete .ui-menu-item .ui-menu-item-wrapper');
            await options.first().waitFor({ state: 'visible' });
            assert.deepEqual(await options.allTextContents(), ['one', 'only']);
            await options.first().click();
            assert.equal(await answer.inputValue(), 'one');
            const selection = await page.evaluate(() => window.autocompleteSelection);
            assert.deepEqual(selection, ['one', 'synthetic-survey', 'Question', true]);
            assert.deepEqual(errors, [], 'Mobile layout scripts must load without browser errors');
            assert.deepEqual(migrateWarnings, [],
                `Mobile layout scripts should not use deprecated jQuery APIs: ${migrateWarnings.join('; ')}`);
            console.log(`PASS: loaded ${scripts.length} mobile scripts offline, used native date/time controls and CheckCodeEngine dialogs, and selected an autocomplete result`);
        } finally {
            await context.close();
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
