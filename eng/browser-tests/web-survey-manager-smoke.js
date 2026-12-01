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
    assert.ok(reportAlert, 'Expected the report alert in the Survey Manager view');
    assert.equal(handlers.length, 1, 'Expected the alert dismissal handler in the view');

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.setContent(reportAlert[0]);
        for (const [, file] of scripts) await page.addScriptTag({ path: path.join(web, file) });
        assert.deepEqual(errors, [], 'Survey Manager layout scripts must load without errors');
        const plugins = await page.evaluate(() => [typeof jQuery.fn.dialog, typeof jQuery.fn.validationEngine]);
        assert.deepEqual(plugins, ['function', 'function'], 'The legacy dialog and form plugins must remain available');
        await page.addScriptTag({ content: handlers[0][1] });
        const alert = page.getByRole('alert');
        await alert.getByRole('button', { name: 'Close' }).click();
        await alert.waitFor({ state: 'hidden' });
        assert.deepEqual(errors, []);
        console.log(`PASS: loaded ${scripts.length} Survey Manager scripts offline and dismissed the report alert`);
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
