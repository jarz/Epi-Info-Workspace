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

    for (const obsolete of [
        'Content/jquery.mobile-1.0b3.css',
        'Content/jquery.mobile-1.0b3.min.css',
        'Content/css/jquery.mobile.simpledialog.min.css',
        'Content/css/jquery.simpledialog.0.1.css',
        'Scripts/jquery.mobile-1.0b3.js',
        'Scripts/jquery.mobile-1.0b3.min.js',
        'Scripts/jquery.mobile.simpledialog.min.js',
        'Scripts/jquery.simpledialog.0.1.min.js'
    ]) {
        assert.equal(fs.existsSync(path.join(web, obsolete)), false, `Obsolete mobile dialog asset is still published: ${obsolete}`);
    }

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
            'Content/css/MobileDialogs.css'
        ]) {
            const stylePath = path.join(web, style);
            assert.ok(fs.existsSync(stylePath), `Missing published mobile stylesheet: ${style}`);
        }
        const dialogStyles = fs.readFileSync(path.join(web, 'Content', 'css', 'MobileDialogs.css'), 'utf8');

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
            <head><style>${dialogStyles}</style>${scripts.map(source => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n')}</head>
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
        assert.equal(await page.evaluate(() => typeof jQuery.fn.simpledialog2), 'undefined');
        assert.equal(await page.evaluate(() => typeof MobileDialogs.show), 'function');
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
            CCE_ContextOpenMobileSimpleDialogBox('Delete Record', 'Confirm delete?', 'mobilePage');
        });
        const dialog = page.getByRole('dialog', { name: 'Delete Record' });
        assert.equal(await dialog.isVisible(), true);
        assert.equal(await dialog.getByText('Confirm delete?').isVisible(), true);
        await dialog.getByRole('button', { name: 'OK' }).click();
        assert.equal(await page.getByRole('dialog').count(), 0);

        await page.evaluate(() => {
            const content = document.createElement('label');
            content.textContent = 'Email: ';
            const input = document.createElement('input');
            input.type = 'email';
            input.id = 'dialogEmail';
            content.appendChild(input);
            MobileDialogs.show({
                title: 'Saved survey',
                content,
                buttons: [
                    { label: 'Delete', onClick: () => { window.dialogAction = 'delete'; } },
                    { label: 'Cancel', autofocus: true }
                ]
            });
        });
        assert.equal(await page.getByRole('dialog').getByLabel('Email:').isVisible(), true);
        assert.equal(await page.getByRole('button', { name: 'Cancel' }).evaluate(button => button === document.activeElement), true);
        await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
        assert.equal(await page.evaluate(() => window.dialogAction), 'delete');
        assert.equal(await page.getByRole('dialog').count(), 0);

        await page.evaluate(() => {
            MobileDialogs.show({ title: 'Escape test', message: 'Dismiss this dialog.' });
        });
        await page.keyboard.press('Escape');
        assert.equal(await page.getByRole('dialog').count(), 0);
        assert.deepEqual(errors, [], 'Mobile browser assets must initialize and run without browser errors');
        console.log('PASS: Web Enter mobile layout initializes native date/time controls and replacement dialogs offline');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
