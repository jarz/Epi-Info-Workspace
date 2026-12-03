'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const syntheticMetricScripts = new Map([
    ['https://synthetic.invalid/metrics/topic.js',
        'window.siteCatalyst = { setLevel1: function () {} }; window.updateVariables = function () {};'],
    ['https://synthetic.invalid/metrics/s_code.js',
        'window.s = { t: function () { return ""; } };']
]);

async function main() {
    const [baseUrl, surveyId] = process.argv.slice(2);
    assert.ok(baseUrl && surveyId, 'Expected the hosted site URL and synthetic survey ID');

    const userAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const application of ['mvc', 'integrated']) {
            const context = await browser.newContext({
                hasTouch: true,
                isMobile: true,
                serviceWorkers: 'block',
                userAgent,
                viewport: { width: 390, height: 844 }
            });
            try {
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
                const page = await context.newPage();
                const pageErrors = [];
                page.on('pageerror', error => pageErrors.push(error.message));
                page.on('dialog', dialog => void dialog.accept());

                const homeUrl = new URL(`/${application}/Home/${encodeURIComponent(surveyId)}`, baseUrl);
                const homeResponse = await page.goto(homeUrl.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(homeResponse && homeResponse.status(), 200, `${application} survey Home should load`);
                const expectedTheme = application === 'mvc' ? 'MobileEpiStyle.css' : 'mobile-epistyle-blue.css';
                assert.ok(await page.locator(`link[href*="${expectedTheme}"]`).count(), `${application} should select its configured mobile theme`);
                assert.equal(await page.locator('img[src="https://synthetic.invalid/home-logo.png"]').count(), 1, `${application} should render the configured home logo`);
                assert.equal(await page.locator('img[src="https://synthetic.invalid/footer-logo.png"]').count(), 1, `${application} should render the configured footer logo`);
                for (const scriptUrl of syntheticMetricScripts.keys()) {
                    assert.equal(await page.locator(`#metrics script[src="${scriptUrl}"]`).count(), 1, `${application} should render configured metrics script ${scriptUrl}`);
                }
                assert.ok((await homeResponse.text()).includes('https://synthetic.invalid/metrics/pixel.gif'), `${application} should render the configured metrics pixel URL`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge renders configured theme, logos and metrics URLs`);
                assert.ok(await page.locator('#PassCode').inputValue(), 'Home should provide the synthetic passcode');
                assert.ok(await page.locator('#ResponseId').inputValue(), 'Home should provide the synthetic response ID');

                await Promise.all([
                    page.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    page.locator('#beginsurvey').click()
                ]);

                const answer = page.locator('#mvcdynamicfield_question1');
                const dateAnswer = page.locator('#mvcdynamicfield_datequestion');
                try {
                    await Promise.all([
                        answer.waitFor({ state: 'visible', timeout: 30000 }),
                        dateAnswer.waitFor({ state: 'visible', timeout: 30000 })
                    ]);
                } catch (error) {
                    const inputs = await page.locator('input').evaluateAll(elements =>
                        elements.map(element => ({ id: element.id, name: element.name, type: element.type })));
                    console.error(JSON.stringify({ application, url: page.url(), title: await page.title(), inputs, pageErrors }));
                    throw error;
                }
                assert.ok(await page.locator(`link[href*="${expectedTheme}"]`).count(), `${application} Android view should load its configured mobile stylesheet`);
                const surveyUrl = page.url();
                await page.locator('#close').click();
                const exitConfirmation = page.locator('#exitdialog');
                await exitConfirmation.waitFor({ state: 'visible', timeout: 10000 });
                assert.match(await exitConfirmation.textContent(), /Any unsaved changes will be lost/,
                    `${application} mobile Exit should warn before leaving the survey`);
                await page.locator('#simpleclose').click();
                await exitConfirmation.waitFor({ state: 'detached', timeout: 10000 });
                assert.equal(page.url(), surveyUrl, `${application} mobile Exit cancel should keep the active survey`);
                assert.ok(await answer.isVisible(), `${application} mobile Exit cancel should preserve the current form`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge opens and cancels the hosted Exit confirmation`);
                assert.equal(await dateAnswer.getAttribute('data-role'), 'datebox',
                    `${application} mobile date question should render the hosted datebox control`);
                const dateboxButton = dateAnswer.locator('xpath=..').locator('a.ui-input-clear');
                await dateboxButton.waitFor({ state: 'visible' });
                await dateboxButton.click();
                await page.waitForFunction(() =>
                    window.jQuery && jQuery('.ui-datebox-container:visible').length === 1);
                await dateAnswer.evaluate(element => jQuery(element).datebox('close'));
                await page.waitForFunction(() =>
                    window.jQuery && jQuery('.ui-datebox-container:visible').length === 0);
                assert.ok(await answer.isVisible(), `${application} closing hosted datebox should preserve the active survey`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge opens and closes the hosted datebox`);
                // The view issues a synchronous XHR, which Playwright request events do not reliably report.
                const autocompleteUrl = await page.evaluate(() => {
                    const requestedUrls = [];
                    const originalOpen = XMLHttpRequest.prototype.open;
                    XMLHttpRequest.prototype.open = function (method, url) {
                        requestedUrls.push(new URL(url, document.baseURI).href);
                        return originalOpen.apply(this, arguments);
                    };
                    try {
                        const input = document.createElement('input');
                        input.id = 'mvcdynamicfield_SyntheticAutocomplete';
                        input.value = 'o&N';
                        document.body.appendChild(input);
                        GetAutoComplete_Val(input, 'untrusted-survey-id', 'SyntheticAutocomplete');
                        jQuery(input).autocomplete('search');
                    } finally {
                        XMLHttpRequest.prototype.open = originalOpen;
                    }
                    return requestedUrls.find(url => new URL(url).pathname.toLowerCase().endsWith('/survey/getautocompletelist')) || null;
                });
                assert.ok(autocompleteUrl, `${application} should request the real hosted autocomplete action`);
                const autocompleteRequest = new URL(autocompleteUrl);
                assert.equal(autocompleteRequest.searchParams.get('SourceTableName'), 'SyntheticAutocomplete');
                assert.equal(autocompleteRequest.searchParams.get('SelectedValue'), 'o&N');
                assert.equal(autocompleteRequest.searchParams.get('SurveyId'), 'untrusted-survey-id');
                const suggestions = page.locator('.ui-autocomplete:visible li a');
                await suggestions.first().waitFor({ state: 'visible' });
                assert.deepEqual(await suggestions.allTextContents(), ['o&nly']);
                await answer.fill('Android browser synthetic answer');

                await Promise.all([
                    page.waitForURL(url => /\/final\//i.test(url.pathname), { timeout: 30000 }),
                    page.locator('button[name="Submitbutton"]').click()
                ]);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge uses the hosted autocomplete action and submits a synthetic answer`);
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
