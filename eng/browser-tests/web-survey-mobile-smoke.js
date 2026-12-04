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
    const dialogCss = [
        path.join(web, 'Content', 'themes', 'base', 'jquery.ui.core.css'),
        path.join(web, 'Content', 'themes', 'base', 'jquery.ui.theme.css'),
        path.join(web, 'Content', 'themes', 'base', 'jquery.ui.dialog.css')
    ];
    const mobileCss = [
        path.join(web, 'Content', 'jquery.mobile-1.1.1.css'),
        path.join(web, 'Content', 'jquery.mobile.structure-1.1.1.css'),
        path.join(web, 'Content', 'css', 'jquery.mobile.datebox-1.0.1.css')
    ];
    const autocompleteCss = path.join(web, 'Content', 'themes', 'base', 'jquery.ui.autocomplete.css');
    assert.ok(scripts.includes('Scripts/jquery-ui-1.8.16.custom.min.js'),
        'Expected the mobile layout to load the jQuery UI autocomplete plugin');
    assert.ok(layout.includes('jQuery.fn.uiDialog = jQuery.fn.dialog;'),
        'Expected the layout to preserve the jQuery UI dialog API before jQuery Mobile replaces $.fn.dialog');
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
            let autocompleteRequest = null;
            page.on('pageerror', error => errors.push(error.message));
            page.on('dialog', dialog => void dialog.accept());
            const fixture = '<!doctype html><html><body><div data-role="page" id="page"><label for="mvcdynamicfield_Question">Answer</label><input id="mvcdynamicfield_Question"><label for="DateboxOverlay">Overlay date</label><input id="DateboxOverlay" type="text" value="12/03/2026" data-role="datebox"><label for="DateboxDialog">Dialog date</label><input id="DateboxDialog" type="text" value="12/03/2026" data-role="datebox"><div id="VideoDialog" style="display:none"><p>Video dialog</p></div></div></body></html>';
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
            for (const css of mobileCss) {
                await page.addStyleTag({ path: css });
            }
            for (const css of dialogCss) {
                await page.addStyleTag({ path: css });
            }
            await page.addStyleTag({ path: autocompleteCss });
            for (const script of scripts) {
                await page.addScriptTag({ path: path.join(web, script) });
                if (script === 'Scripts/jquery-ui-1.8.16.custom.min.js') {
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
                jqueryMobile: jQuery.mobile.version,
                autocomplete: typeof jQuery.fn.autocomplete,
                jqueryMobileDialog: typeof jQuery.fn.dialog,
                jqueryUiDialog: typeof jQuery.fn.uiDialog,
                jqueryMobileDialogIsSeparate: jQuery.fn.dialog !== jQuery.fn.uiDialog,
                mobileDialogClose: typeof jQuery.mobile.dialog.prototype.close
            }));
            assert.deepEqual(versions, {
                jquery: '1.7.1',
                jqueryMobile: '1.1.1',
                autocomplete: 'function',
                jqueryMobileDialog: 'function',
                jqueryUiDialog: 'function',
                jqueryMobileDialogIsSeparate: true,
                mobileDialogClose: 'function'
            });

            const overlayDate = page.locator('#DateboxOverlay');
            await overlayDate.evaluate(element => {
                jQuery(element).datebox();
                jQuery(element).datebox('open');
            });
            assert.equal(await overlayDate.evaluate(element =>
                jQuery(element).datebox('option', 'useDialog')), false,
            'The default mobile datebox should use its overlay mode');
            await page.waitForFunction(() =>
                jQuery('.ui-datebox-container:visible').length === 1);
            await page.waitForFunction(() =>
                document.querySelector('.ui-datebox-screen:not(.ui-datebox-hidden)'));
            await overlayDate.evaluate(element => jQuery(element).datebox('close'));
            await page.waitForFunction(() =>
                jQuery('.ui-datebox-container:visible').length === 0
                && document.querySelectorAll('.ui-datebox-screen:not(.ui-datebox-hidden)').length === 0);

            const backdropsAfterClose = await overlayDate.evaluate(async element => {
                jQuery(element).datebox('open').datebox('close');
                // Allow the widget's delayed (500 ms) backdrop activation to run.
                await new Promise(resolve => setTimeout(resolve, 600));
                return jQuery('.ui-datebox-screen:visible').length;
            });
            assert.equal(backdropsAfterClose, 0, 'Closing a datebox immediately must not leave the form blocked');

            const dialogDate = page.locator('#DateboxDialog');
            await dialogDate.evaluate(element => {
                jQuery(element).datebox({
                    useDialogForceTrue: true,
                    useDialogForceFalse: false,
                    noAnimation: true
                });
                jQuery(element).datebox('open');
            });
            assert.equal(await dialogDate.evaluate(element =>
                jQuery(element).datebox('option', 'useDialog')), true,
            'The forced mobile datebox should use a jQuery Mobile dialog page');
            await page.waitForFunction(() =>
                document.querySelector('.ui-dialog-datebox.ui-page-active'));
            await dialogDate.evaluate(element => jQuery(element).datebox('close'));
            await page.waitForFunction(() =>
                !document.querySelector('.ui-dialog-datebox.ui-page-active'));
            assert.equal(await page.locator('#page').evaluate(element =>
                element.classList.contains('ui-page-active')), true,
            'Closing the datebox should restore the survey page');

            await page.locator('#VideoDialog').evaluate(element =>
                jQuery(element).uiDialog({ autoOpen: false, modal: true }));
            await page.evaluate(() => OpenVideoDialog());
            assert.equal(await page.locator('#VideoDialog').evaluate(element =>
                jQuery(element).uiDialog('isOpen')), true);
            await page.locator('#VideoDialog').evaluate(element =>
                jQuery(element).uiDialog('close'));
            assert.equal(await page.locator('#VideoDialog').evaluate(element =>
                jQuery(element).uiDialog('isOpen')), false);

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
            const options = page.locator('.ui-autocomplete .ui-menu-item a');
            await options.first().waitFor({ state: 'visible' });
            assert.deepEqual(await options.allTextContents(), ['one', 'only']);
            await options.first().click();
            assert.equal(await answer.inputValue(), 'one');
            const selection = await page.evaluate(() => window.autocompleteSelection);
            assert.deepEqual(selection, ['one', 'synthetic-survey', 'Question', true]);
            assert.deepEqual(errors, [], 'Mobile layout scripts must load without browser errors');
            console.log(`PASS: loaded ${scripts.length} mobile scripts offline, closed datebox in overlay and JQM dialog modes, opened and closed a CheckCodeEngine dialog, and selected an autocomplete result`);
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
