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
    const scripts = [...layout.matchAll(/<script\b[^>]*\bsrc="@Url\.Content\("~\/(Scripts\/[^"]+)"\)"/gi)]
        .map(match => match[1]);
    const autocompleteHandler = mobileView.match(
        /function GetAutoComplete_Val\(obj, SurveyId, TableName\) \{[\s\S]*?\n    \}(?=\s*function EnableAllControls)/
    );
    const autocompleteCss = path.join(web, 'Content', 'themes', 'base', 'jquery.ui.autocomplete.css');
    assert.ok(scripts.includes('Scripts/jquery-ui-1.8.16.custom.min.js'),
        'Expected the mobile layout to load the jQuery UI autocomplete plugin');
    assert.ok(autocompleteHandler, 'Expected the mobile survey view to define its autocomplete handler');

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
            page.on('pageerror', error => errors.push(error.message));
            await page.setContent('<!doctype html><html><body><div data-role="page"><label for="mvcdynamicfield_Question">Answer</label><input id="mvcdynamicfield_Question"></div></body></html>');
            await page.addStyleTag({ path: autocompleteCss });
            for (const script of scripts) {
                await page.addScriptTag({ path: path.join(web, script) });
            }
            await page.evaluate(() => {
                window.autocompleteSelection = null;
                window.autocompleteRequest = null;
                window.SetCodes_Val = (...args) => { window.autocompleteSelection = args; };
                jQuery.ajax = options => {
                    window.autocompleteRequest = options.url;
                    options.success(['one', 'only'], 'success');
                };
            });
            await page.addScriptTag({
                content: autocompleteHandler[0]
                    .replace('@Url.Action("GetAutoCompleteList", "Survey")', '/survey/autocomplete')
            });

            const versions = await page.evaluate(() => ({
                jquery: jQuery.fn.jquery,
                jqueryMobile: jQuery.mobile.version,
                autocomplete: typeof jQuery.fn.autocomplete
            }));
            assert.deepEqual(versions, {
                jquery: '1.7.1',
                jqueryMobile: '1.1.1',
                autocomplete: 'function'
            });

            const answer = page.locator('#mvcdynamicfield_Question');
            await answer.evaluate(element =>
                GetAutoComplete_Val(element, 'synthetic-survey', 'Question'));
            await answer.click();
            await answer.pressSequentially('on');
            const options = page.locator('.ui-autocomplete .ui-menu-item a');
            await options.first().waitFor({ state: 'visible' });
            assert.deepEqual(await options.allTextContents(), ['one', 'only']);
            await options.first().click();
            assert.equal(await answer.inputValue(), 'one');
            const callback = await page.evaluate(() => ({
                request: window.autocompleteRequest,
                selection: window.autocompleteSelection
            }));
            assert.equal(callback.request,
                '/survey/autocomplete?SourceTableName=Question&SelectedValue=&SurveyId=synthetic-survey');
            assert.deepEqual(callback.selection, ['one', 'synthetic-survey', 'Question', true]);
            assert.deepEqual(errors, [], 'Mobile layout scripts must load without browser errors');
            console.log(`PASS: loaded ${scripts.length} mobile scripts offline and selected a result through the survey autocomplete handler`);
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
