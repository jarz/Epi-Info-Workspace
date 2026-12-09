'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = process.argv[2]
        ? path.resolve(process.argv[2])
        : path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Enter', 'Epi.Web');
    const layout = fs.readFileSync(path.join(web, 'Views', 'Shared', '_Layout.Mobile.cshtml'), 'utf8');
    const activeLayout = layout.replace(/@\*[\s\S]*?\*@/g, '').replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(activeLayout, /jquery-1\.6\.3\.min\.js/);
    assert.doesNotMatch(activeLayout, /jquery\.mobile\.datebox-1\.0\.1/);

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') {
                errors.push(message.text());
            }
        });

        for (const style of [
            'Content/jquery.mobile-1.1.1.css',
            'Content/jquery.mobile.structure-1.1.1.css',
            'Content/css/jquery.mobile.simpledialog.min.css'
        ]) {
            const stylePath = path.join(web, style);
            assert.ok(fs.existsSync(stylePath), `Missing published mobile stylesheet: ${style}`);
        }

        const scriptTags = [...activeLayout.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
        const scripts = [];
        for (const [, attributes, source] of scriptTags) {
            const script = attributes.match(/src\s*=\s*"?@Url\.Content\("~\/Scripts\/([^"]+)"\)"?/i);
            if (!script) {
                if (source.trim()) {
                    scripts.push(source);
                }
                continue;
            }

            const scriptPath = path.join(web, 'Scripts', script[1]);
            assert.ok(fs.existsSync(scriptPath), `Missing published mobile script: ${script[1]}`);
            scripts.push(fs.readFileSync(scriptPath, 'utf8'));
        }

        const html = `
            <!doctype html>
            <html>
            <head>${scripts.map(source => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n')}</head>
            <body>
                <div id="mobilePage" data-role="page" data-theme="c">
                    <div data-role="content">
                        <form id="myform">
                            <input id="firstControl" type="text">
                            <input id="mobileDate" type="date" class="validate[required,custom[isoDate]] text-input" value="2024-06-07">
                            <input id="mobileTime" type="time" step="1" class="validate[required,custom[time]] text-input" value="09:12:34">
                            <button id="dialogButton" type="button">Delete</button>
                        </form>
                    </div>
                </div>
                <div id="successContent">Success</div>
                <div id="container"><div id="footer"></div></div>
            </body>
            </html>`;
        await page.setContent(html);
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => jQuery.fn.jquery), '1.7.1');
        assert.equal(await page.evaluate(() => jQuery.mobile.version), '1.1.1');
        assert.equal(await page.evaluate(() => jQuery.mobile.ajaxEnabled), false);
        assert.equal(await page.evaluate(() => typeof jQuery.fn.validationEngine), 'function');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.datebox), 'undefined');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.simpledialog2), 'function');
        assert.equal(await page.locator('#mobileDate').inputValue(), '2024-06-07');
        assert.equal(await page.locator('#mobileTime').inputValue(), '09:12:34');
        assert.match(await page.locator('#mobilePage').getAttribute('class'), /\bui-page\b/);
        assert.match(await page.locator('#dialogButton').getAttribute('class'), /\bui-btn\b/);
        assert.equal(await page.locator('#successContent').isVisible(), false);

        await page.locator('#mobileDate').fill('2025-03-04');
        await page.locator('#mobileTime').fill('15:16:17');
        assert.equal(await page.locator('#mobileDate').inputValue(), '2025-03-04');
        assert.equal(await page.locator('#mobileTime').inputValue(), '15:16:17');
        assert.equal(await page.evaluate(() => {
            jQuery.validationEngineLanguage.newLang();
            jQuery('#myform').validationEngine();
            return jQuery('#myform').validationEngine('validate');
        }), true, 'Native ISO dates and second-precision times must pass client-side validation');
        assert.deepEqual(await page.evaluate(() => {
            const isoDate = jQuery.validationEngineLanguage.allRules.isoDate.regex;
            return [
                isoDate.test('2024-02-29'),
                isoDate.test('2023-02-29'),
                isoDate.test('2024-04-31'),
                isoDate.test('2024-04-30')
            ];
        }), [true, false, false, true], 'The ISO date rule must accept real leap days and reject impossible dates');

        await page.evaluate(() => {
            jQuery('#dialogButton').simpledialog2({
                mode: 'blank',
                forceInput: false,
                headerText: 'Delete Record',
                headerClose: true,
                themeDialog: 'b',
                blankContent: '<div id="mobileConfirm">Confirm delete?</div>'
            });
        });
        assert.equal(await page.getByText('Confirm delete?').isVisible(), true);
        assert.deepEqual(errors, [], 'Mobile browser assets must initialize and run without browser errors');
        console.log('PASS: Web Enter mobile layout initializes native date/time controls and simple dialogs offline');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
