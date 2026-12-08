'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const syntheticMetricScripts = new Map([
    ['https://synthetic.invalid/metrics/topic.js',
        'window.siteCatalyst = { setLevel1: function () {} }; window.updateVariables = function () {};'],
    ['https://synthetic.invalid/metrics/s_code.js',
        'window.s = { t: function () { return ""; } };']
]);

async function createDesktopContext(browser) {
    const context = await browser.newContext({
        serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        viewport: { width: 1365, height: 900 }
    });
    await context.route('**/*', route => {
        const requestUrl = route.request().url();
        const hostname = new URL(requestUrl).hostname;
        if (['localhost', '127.0.0.1'].includes(hostname)) {
            return route.continue();
        }
        const metricScript = syntheticMetricScripts.get(requestUrl);
        if (metricScript) {
            return route.fulfill({ contentType: 'application/javascript', body: metricScript });
        }
        return route.abort();
    });
    return context;
}

async function main() {
    const [baseUrl, surveyId] = process.argv.slice(2);
    assert.ok(baseUrl && surveyId, 'Expected the hosted site URL and synthetic survey ID');

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const application of ['mvc', 'integrated']) {
            const context = await createDesktopContext(browser);
            try {
                const page = await context.newPage();
                const errors = [];
                const warnings = [];
                page.on('pageerror', error => errors.push(error.message));
                page.on('console', message => {
                    if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                        warnings.push(message.text());
                    }
                });
                page.on('dialog', dialog => void dialog.accept());

                const homeUrl = new URL(`/${application}/Home/${encodeURIComponent(surveyId)}`, baseUrl);
                const homeResponse = await page.goto(homeUrl.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(homeResponse && homeResponse.status(), 200, `${application} desktop Home should load`);
                await Promise.all([
                    page.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    page.locator('#beginsurvey').click()
                ]);

                const answer = page.locator('#mvcdynamicfield_question1');
                const dateAnswer = page.locator('#mvcdynamicfield_datequestion');
                await Promise.all([
                    answer.waitFor({ state: 'visible', timeout: 30000 }),
                    dateAnswer.waitFor({ state: 'visible', timeout: 30000 })
                ]);

                const plugins = await page.evaluate(() => ({
                    jquery: jQuery.fn.jquery,
                    migrate: jQuery.migrateVersion,
                    ui: jQuery.ui.version,
                    validation: typeof jQuery.fn.validationEngine,
                    mask: typeof jQuery.fn.mask,
                    timepicker: typeof jQuery.fn.timepicker
                }));
                assert.deepEqual(plugins, {
                    jquery: '3.8.0',
                    migrate: '3.6.0',
                    ui: '1.13.3',
                    validation: 'function',
                    mask: 'function',
                    timepicker: 'function'
                });

                await dateAnswer.click();
                await page.locator('#ui-datepicker-div').waitFor({ state: 'visible' });
                await page.keyboard.press('Escape');
                await page.locator('#ui-datepicker-div').waitFor({ state: 'hidden' });

                const saveButton = page.locator('#Savebutton[title]');
                await saveButton.hover();
                await page.waitForFunction(() => {
                    const button = document.querySelector('#Savebutton[title]');
                    const tooltip = document.getElementById(button.getAttribute('aria-describedby'));
                    return tooltip && tooltip.textContent.trim().length > 0;
                });

                await page.evaluate(() => {
                    window.mvcdynamicfield_question1 = 'mvcdynamicfield_question1';
                    CCE_ContextOpenSimpleDialogBox(
                        'Synthetic desktop Check Code',
                        'Hosted desktop dialog prompt',
                        'mvcdynamicfield_question1');
                });
                const dialog = page.locator('#SimpleDialogBox');
                await dialog.waitFor({ state: 'visible', timeout: 10000 });
                assert.equal(await dialog.locator('#SimpleDialogBoxPrempt').textContent(),
                    'Hosted desktop dialog prompt');
                await dialog.locator('#SimpleDialogBoxButton').click();
                await dialog.waitFor({ state: 'hidden', timeout: 10000 });

                await answer.fill('Desktop browser synthetic answer');
                await dateAnswer.evaluate(input =>
                    jQuery(input).datepicker('setDate', new Date(2026, 11, 8)));
                await page.locator('button[name="Submitbutton"]').click();
                await page.waitForURL(url => /\/final\//i.test(url.pathname), { timeout: 30000 });

                assert.deepEqual(errors, [], `${application} desktop route must not raise browser errors`);
                assert.deepEqual(warnings, [], `${application} desktop route must not emit Migrate warnings: ${warnings.join('; ') || 'none'}`);
                console.log(`PASS: Web Survey ${application} desktop Edge validates, uses datepicker/tooltip/CheckCode dialog, and submits`);
            } finally {
                await context.close();
            }
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
