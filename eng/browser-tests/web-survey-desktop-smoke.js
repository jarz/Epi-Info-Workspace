'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Survey', 'Epi.Web');
    const candidateCore = process.env.DESKTOP_JQUERY_CORE;
    const candidateMigrate = process.env.DESKTOP_JQUERY_MIGRATE;
    const candidateUI = process.env.DESKTOP_JQUERY_UI;
    const candidateValidationEngine = process.env.DESKTOP_VALIDATION_ENGINE;
    assert.equal(Boolean(candidateCore), Boolean(candidateMigrate),
        'Set both DESKTOP_JQUERY_CORE and DESKTOP_JQUERY_MIGRATE for the diagnostic candidate');
    const layout = fs.readFileSync(path.join(web, 'Views', 'Shared', '_Layout.cshtml'), 'utf8')
        .replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g, '');
    const scripts = [...layout.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    const browser = await chromium.launch({ channel: 'msedge', headless: true });

    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        try {
            const page = await context.newPage();
            const errors = [];
            const warnings = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => {
                if (message.type() === 'error') errors.push(message.text());
                if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                    warnings.push(message.text());
                }
            });
            await page.setContent(`<!doctype html><html><body>
                <div id="successContent"></div>
                <form id="myform">
                    <input id="requiredA" class="validate[required]">
                    <input id="requiredB" class="validate[required]">
                    <input id="date">
                    <input id="time">
                    <input id="masked">
                    <input id="numeric">
                </form>
                <div id="dialog">dialog test</div>
                <div id="pages"></div>
            </body></html>`);

            for (const [, attributes, body] of scripts) {
                const source = attributes.match(/src="@Url\.Content\("~\/(Scripts\/[^"]+)"\)"/i);
                if (source) {
                    if (source[1] === 'Scripts/jquery-1.7.1.js' && candidateCore) {
                        await page.addScriptTag({ path: candidateCore });
                        await page.addScriptTag({ path: candidateMigrate });
                    } else if (source[1] === 'Scripts/jquery.validationEngine.js' && candidateValidationEngine) {
                        await page.addScriptTag({ path: candidateValidationEngine });
                    } else if (candidateUI &&
                        (source[1] === 'Scripts/jquery-ui-1.8.16.custom.min.js' ||
                            source[1].startsWith('Scripts/jquery.ui.'))) {
                        if (source[1] === 'Scripts/jquery-ui-1.8.16.custom.min.js') {
                            await page.addScriptTag({ path: candidateUI });
                        }
                    } else {
                        await page.addScriptTag({ path: path.join(web, source[1]) });
                    }
                } else if (!/\bsrc\s*=/.test(attributes) && body.trim()) {
                    await page.addScriptTag({ content: body });
                }
            }

            const plugins = await page.evaluate(() => ({
                jquery: jQuery.fn.jquery,
                migrate: jQuery.migrateVersion || null,
                ui: jQuery.ui.version,
                validationEngine: typeof jQuery.fn.validationEngine,
                datepicker: typeof jQuery.fn.datepicker,
                dialog: typeof jQuery.fn.dialog,
                mask: typeof jQuery.fn.mask,
                numeric: typeof jQuery.fn.numeric,
                timepicker: typeof jQuery.fn.timepicker
            }));
            assert.equal(plugins.jquery, process.env.DESKTOP_JQUERY_VERSION || (candidateCore ? '1.12.4' : '1.7.1'));
            assert.equal(plugins.migrate,
                process.env.DESKTOP_JQUERY_MIGRATE_VERSION || (candidateCore ? '1.4.1' : null));
            assert.equal(plugins.ui, process.env.DESKTOP_JQUERY_UI_VERSION || (candidateUI ? '1.13.3' : '1.8.16'));
            for (const plugin of ['validationEngine', 'datepicker', 'dialog', 'mask', 'numeric', 'timepicker']) {
                assert.equal(plugins[plugin], 'function',
                    `Desktop layout must load ${plugin}; browser errors: ${errors.join('; ') || 'none'}`);
            }

            const invalid = await page.evaluate(() => {
                jQuery('#myform').validationEngine();
                return jQuery('#myform').validationEngine('validate');
            });
            assert.equal(invalid, false, 'Required desktop fields must fail validation while empty');
            await page.waitForFunction(() => document.querySelectorAll('.requiredAformError').length === 1);
            await page.locator('#requiredA').evaluate(input =>
                jQuery(input).validationEngine('hidePrompt'));
            await page.waitForFunction(() => document.querySelectorAll('.requiredAformError').length === 0);
            await page.locator('#requiredA').fill('one');
            await page.locator('#requiredB').fill('two');
            assert.equal(await page.evaluate(() => jQuery('#myform').validationEngine('validate')), true);

            const widgets = await page.evaluate(() => {
                const $ = jQuery;
                $('#masked').mask('99/99/9999');
                $('#numeric').numeric();
                const date = $('#date').datepicker();
                date.datepicker('show');
                const dateShown = $.datepicker._datepickerShowing;
                date.datepicker('hide');

                const time = $('#time').timepicker({ showSecond: true, timeFormat: 'hh:mm:ss' });
                time.timepicker('show');
                const timeShown = $.datepicker._datepickerShowing;
                time.timepicker('hide');

                const dialog = $('#dialog').dialog({ autoOpen: false });
                dialog.dialog('open');
                const dialogOpened = dialog.dialog('isOpen');
                dialog.dialog('close');
                return { dateShown, timeShown, dialogOpened };
            });
            assert.deepEqual(widgets, { dateShown: true, timeShown: true, dialogOpened: true });
            await page.locator('#masked').click();
            await page.locator('#masked').pressSequentially('12342025');
            assert.equal(await page.locator('#masked').inputValue(), '12/34/2025');
            await page.locator('#numeric').click();
            await page.locator('#numeric').pressSequentially('12a3');
            assert.equal(await page.locator('#numeric').inputValue(), '123');
            assert.deepEqual(errors, [], 'Desktop layout scripts and fixture workflows must not raise browser errors');
            console.log(`PASS: loaded ${scripts.length} desktop layout script blocks with jQuery ${plugins.jquery}, validation, widgets and input plugins`);
            console.log(`Migrate warnings: ${warnings.length}${warnings.length ? `\n${warnings.join('\n')}` : ''}`);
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
