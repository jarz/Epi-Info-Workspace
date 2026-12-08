'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Survey', 'Epi.Web');
    const readView = (...parts) => fs.readFileSync(path.join(web, 'Views', ...parts), 'utf8')
        .replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g, '');
    const layout = readView('Shared', '_LayoutPage2.cshtml');
    const manager = readView('SurveyManager', 'Index.cshtml');
    const scripts = [...layout.matchAll(/<script\b[^>]*\bsrc="@Url\.Content\("~\/(Scripts\/[^"]+)"\)"/gi)];
    const reportAlert = manager.match(/<div class="alert Report-alert\b[^>]*>[\s\S]*?<\/div>/);
    const handlers = [...manager.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
        .filter(match => match[1].includes('$("[data-hide]")'));
    const uiStylesheet = fs.readFileSync(
        path.join(web, 'Content', 'css', 'jquery-ui-manager', 'jquery-ui.min.css'),
        'utf8'
    );
    assert.ok(reportAlert, 'Expected the report alert in the Survey Manager view');
    assert.equal(handlers.length, 1, 'Expected the alert dismissal handler in the view');

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        const warnings = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') errors.push(message.text());
            if (message.type() === 'warning') warnings.push(message.text());
        });
        await page.setContent(`<!doctype html><html><body>
            <form id="myform">
                <input id="requiredA" class="validate[required]">
                <input id="requiredB" class="validate[required]">
            </form>
            <div id="dialog">dialog test</div>
            <input id="date">
            <input id="masked">
            <input id="DialogBoxInput">
            <input id="DialogBoxType" type="hidden">
            ${reportAlert[0]}
        </body></html>`);
        await page.addStyleTag({ content: uiStylesheet });
        for (const [, file] of scripts) await page.addScriptTag({ path: path.join(web, file) });
        assert.deepEqual(errors, [], 'Survey Manager layout scripts must load without errors');
        const versions = await page.evaluate(() => [
            jQuery.fn.jquery,
            jQuery.migrateVersion,
            jQuery.ui.version,
            typeof jQuery.fn.dialog,
            typeof jQuery.fn.validationEngine,
            typeof jQuery.fn.timepicker
        ]);
        assert.deepEqual(
            versions,
            ['3.8.0', '3.6.0', '1.13.3', 'function', 'function', 'function'],
            'Survey Manager must load the pinned modern libraries and required plugins'
        );

        await page.evaluate(() => {
            $('#myform').validationEngine();
            $('#dialog').dialog({ autoOpen: false }).dialog('open');
            $('#date').datepicker().datepicker('show');
            $('#masked').mask('99/99/9999');
            $('#DialogBoxType').val('Time');
            CCE_GetDateTimePicker();
        });
        await page.evaluate(() => $('#date').datepicker('hide'));
        await page.waitForFunction(() => !window.jQuery('#date').datepicker('widget').is(':visible'));
        const timepicker = await page.evaluate(() => {
            const input = window.jQuery('#DialogBoxInput');
            input.timepicker('show');
            const popup = input.datepicker('widget').find('.ui-timepicker-div');
            return { initialized: input.hasClass('hasDatepicker'), shown: popup.length === 1 && popup.is(':visible') };
        });
        assert.deepEqual(timepicker, { initialized: true, shown: true },
            'CheckCodeEngine timepicker must initialize and show its time controls');
        await page.evaluate(() => window.jQuery('#DialogBoxInput').timepicker('hide'));
        await page.waitForFunction(() =>
            !window.jQuery('#DialogBoxInput').datepicker('widget').find('.ui-timepicker-div').is(':visible'));
        await page.evaluate(() => window.jQuery('#DialogBoxInput').datepicker('destroy'));
        const invalid = await page.evaluate(() => $('#myform').validationEngine('validate'));
        assert.equal(invalid, false, 'Required fields must fail validation while empty');
        await page.waitForTimeout(350);
        await page.evaluate(() => $('#requiredA').validationEngine('hidePrompt'));
        await page.waitForTimeout(550);
        assert.equal(await page.locator('.requiredAformError').count(), 0, 'CheckCodeEngine must hide the targeted prompt');
        assert.equal(await page.locator('.requiredBformError').count(), 1, 'Hiding one prompt must preserve other field errors');

        await page.locator('#masked').fill('12342025');
        assert.equal(await page.locator('#masked').inputValue(), '12/34/2025', 'Masked inputs must still format user input');
        await page.locator('#requiredA').fill('one');
        await page.locator('#requiredB').fill('two');
        assert.equal(await page.evaluate(() => $('#myform').validationEngine('validate')), true);
        assert.deepEqual(warnings.filter(warning => warning.startsWith('JQMIGRATE:')), [], 'Manager workflows must not emit Migrate warnings');
        await page.evaluate(() => {
            $('#date').datepicker('hide');
            $('#dialog').dialog('close');
        });

        await page.addScriptTag({ content: handlers[0][1] });
        const alert = page.getByRole('alert');
        await alert.getByRole('button', { name: 'Close' }).click();
        await alert.waitFor({ state: 'hidden' });
        assert.deepEqual(errors, []);
        console.log(`PASS: loaded ${scripts.length} Survey Manager scripts offline, validated fields, exercised UI/mask plugins, and dismissed the report alert`);
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
