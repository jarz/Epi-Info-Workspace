'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = process.argv[2]
        ? path.resolve(process.argv[2])
        : path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Enter', 'Epi.Web');
    const layout = fs.readFileSync(path.join(web, 'Views', 'Shared', '_Layout.cshtml'), 'utf8');
    const activeLayout = layout.replace(/@\*[\s\S]*?\*@/g, '').replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(activeLayout, /jquery\.form\.js|jquery-1\.7\.1\.js|jquery-ui-1\.8\.16/);

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        const migrateWarnings = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') {
                errors.push(message.text());
            }
            if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                migrateWarnings.push(message.text());
            }
        });

        await page.setContent(`
            <form id="myform">
                <input id="firstControl" class="validate[required]" type="text">
                <input id="masked" type="text">
                <input id="dateTime" type="text">
                <div id="successContent">Success</div>
                <div id="pages"><a href="#next">Next</a></div>
            </form>
            <form id="liveForm"></form>
            <div id="dialog">Desktop dialog</div>
            <div id="TimeOutdialog"><span id="dialog-countdown"></span></div>
            <button id="resume">Continue</button>
        `);
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'jquery-ui-report', 'jquery-ui.min.css') });
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'validationEngine.jquery.css') });

        const scriptPaths = [...activeLayout.matchAll(/src="@Url\.Content\("~\/Scripts\/([^"]+)"\)"/g)]
            .map(match => match[1]);
        assert.ok(scriptPaths.length > 0, 'Desktop layout must reference local scripts');
        for (const script of scriptPaths) {
            const scriptPath = path.join(web, 'Scripts', script);
            assert.ok(fs.existsSync(scriptPath), `Missing published desktop script: ${script}`);
            await page.addScriptTag({ path: scriptPath });
        }

        const initScript = [...layout.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
            .map(match => match[1])
            .find(source => source.includes('$(document).ready'));
        assert.ok(initScript, 'Desktop layout initialization script must be present');
        await page.addScriptTag({ content: initScript });

        assert.equal(await page.evaluate(() => jQuery.fn.jquery), '3.8.0');
        assert.equal(await page.evaluate(() => jQuery.migrateVersion), '3.6.0');
        assert.equal(await page.evaluate(() => jQuery.ui.version), '1.13.3');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.validationEngine), 'function');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.mask), 'function');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.timepicker), 'function');
        assert.equal(await page.locator('#successContent').isVisible(), false);
        assert.equal(await page.locator('#firstControl').evaluate(element => document.activeElement === element), true);

        await page.evaluate(() => {
            jQuery('#dialog').dialog({ autoOpen: true });
            jQuery('#masked').mask('99/99');
            jQuery('#dateTime').timepicker({ showSecond: true, timeFormat: 'hh:mm:ss' });
            jQuery.idleTimeout('#TimeOutdialog', '#resume', {
                idleAfter: 3600,
                pollingInterval: 3600,
                keepAliveURL: '/keepalive'
            });
        });
        assert.equal(await page.locator('.ui-dialog').count(), 1);
        assert.equal(await page.evaluate(() => Boolean(jQuery.data(jQuery('#TimeOutdialog')[0], 'idletimeout'))), true);

        await page.locator('.ui-dialog-titlebar-close').click();
        await page.locator('#masked').focus();
        assert.equal(await page.locator('#masked').evaluate(element => document.activeElement === element), true);
        await page.keyboard.type('1234');
        assert.equal(await page.locator('#masked').inputValue(), '12/34');

        await page.locator('#dateTime').click();
        assert.equal(await page.locator('#ui-datepicker-div').isVisible(), true);
        assert.ok(await page.locator('#ui-datepicker-div .ui-timepicker-div').count() > 0);

        const valid = await page.evaluate(() => jQuery('#myform').validationEngine('validate'));
        assert.equal(valid, false, 'Required desktop fields must fail validation when empty');
        assert.ok(await page.locator('.formError').count() > 0, 'Validation failure must show an error prompt');

        const liveValidation = await page.evaluate(async () => {
            const form = jQuery('#liveForm');
            form.validationEngine({ bindMethod: 'live' });
            const field = jQuery('<input id="liveRequired" class="validate[required]" type="text">').appendTo(form);
            field.trigger('focus');
            field.trigger('blur');
            await new Promise(resolve => setTimeout(resolve, 10));
            const prompts = () => jQuery('.parentFormliveForm.formError');
            const beforeDetach = prompts().length;
            const bindMethod = form.data('jqv').bindMethod;
            form.validationEngine('detach');
            prompts().remove();
            field.trigger('focus');
            field.trigger('blur');
            await new Promise(resolve => setTimeout(resolve, 10));
            return { beforeDetach, afterDetach: prompts().length, bindMethod };
        });
        assert.ok(liveValidation.beforeDetach > 0, `Delegated validation must show errors for dynamically-bound fields: ${JSON.stringify(liveValidation)}`);
        assert.equal(liveValidation.bindMethod, 'live');
        assert.equal(liveValidation.afterDetach, 0, 'Detaching delegated validation must remove its field handlers');

        assert.deepEqual(errors, [], 'Desktop browser assets must initialize and run without browser errors');
        assert.deepEqual(migrateWarnings, [], 'Desktop browser assets must not use deprecated jQuery APIs');
        console.log('PASS: Web Enter desktop assets initialize jQuery UI, validation, masks and idle timeout offline');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
