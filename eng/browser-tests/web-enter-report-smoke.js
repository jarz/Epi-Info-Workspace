'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = process.argv[2]
        ? path.resolve(process.argv[2])
        : path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Enter', 'Epi.Web');
    const layout = fs.readFileSync(path.join(web, 'Views', 'Shared', '_LayoutPage3.cshtml'), 'utf8');
    const activeLayout = layout.replace(/@\*[\s\S]*?\*@/g, '').replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(activeLayout, /https:\/\/code\.jquery\.com/);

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

        await page.setContent(`
            <form id="myform">
                <input id="firstControl" type="text">
                <div id="successContent">Success</div>
                <div id="pages"><a href="#report">Report</a></div>
            </form>
            <div id="dialog">Report dialog</div>
            <div id="chart"></div>
        `);
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'bootstrap.min.css') });
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'jquery-ui-report', 'jquery-ui.min.css') });
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'c3.min.css') });

        for (const script of [
            'jquery-report-3.8.0.min.js',
            'jquery-migrate-report-3.6.0.min.js',
            'jquery-ui-report-1.13.3.min.js',
            'jquery.tools.min.js',
            'bootstrapV4.min.js',
            'c3.min.js',
            'd3-5.8.2.min.js',
            'wordcloud2.js'
        ]) {
            const scriptPath = path.join(web, 'Scripts', script);
            assert.ok(fs.existsSync(scriptPath), `Missing published Report script: ${script}`);
            await page.addScriptTag({ path: scriptPath });
        }

        const initScript = [...layout.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
            .map(match => match[1])
            .find(source => source.includes('$(document).ready'));
        assert.ok(initScript, 'Report layout initialization script must be present');
        await page.addScriptTag({ content: initScript });

        assert.equal(await page.evaluate(() => jQuery.fn.jquery), '3.8.0');
        assert.equal(await page.evaluate(() => jQuery.migrateVersion), '3.6.0');
        assert.equal(await page.evaluate(() => jQuery.ui.version), '1.13.3');
        assert.equal(await page.evaluate(() => typeof jQuery.fn.tooltip), 'function');
        assert.equal(await page.evaluate(() => typeof WordCloud), 'function');
        assert.equal(await page.locator('#successContent').isVisible(), false);
        assert.equal(await page.locator('#firstControl').evaluate(element => document.activeElement === element), true);

        await page.evaluate(() => {
            jQuery('#dialog').dialog({ autoOpen: true });
            window.c3.generate({
                bindto: '#chart',
                data: { columns: [['synthetic', 1, 2]] },
                transition: { duration: 0 }
            });
        });
        assert.equal(await page.locator('.ui-dialog').count(), 1);
        assert.equal(await page.locator('#chart svg .c3-circle').count(), 2);
        assert.deepEqual(errors, [], 'Report browser assets must initialize without browser errors');
        console.log('PASS: Web Enter Report assets initialize jQuery UI, Bootstrap, C3 and WordCloud offline');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
