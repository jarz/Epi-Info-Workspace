'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
    const web = path.resolve(__dirname, '..', '..', '..', 'Epi-Info-Web-Survey', 'Epi.Web');
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setContent('<div id="chart"></div>');
        await page.addStyleTag({ path: path.join(web, 'Content', 'css', 'c3.min.css') });
        await page.addScriptTag({ path: path.join(web, 'Scripts', 'c3.min.js') });
        await page.addScriptTag({ path: path.join(web, 'Scripts', 'd3-5.8.2.min.js') });
        await page.evaluate(() => {
            window.c3.generate({
                bindto: '#chart',
                data: { columns: [['synthetic', 1, 2, 3]] },
                transition: { duration: 0 }
            });
        });
        assert.equal(await page.locator('#chart svg .c3-circle').count(), 3);
        assert.equal(await page.evaluate(() => window.d3.color('rgb(10%, 20%, 30%)').toString()), 'rgb(26, 51, 77)');
        assert.deepEqual(errors, [], 'C3 and the existing D3 must render without browser errors');
        console.log('PASS: restored C3 renders and D3 parses a percentage color');
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
