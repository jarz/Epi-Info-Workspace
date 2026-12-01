'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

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
                    const hostname = new URL(route.request().url()).hostname;
                    return ['localhost', '127.0.0.1'].includes(hostname) ? route.continue() : route.abort();
                });
                const page = await context.newPage();
                const pageErrors = [];
                page.on('pageerror', error => pageErrors.push(error.message));
                page.on('dialog', dialog => void dialog.accept());

                const homeUrl = new URL(`/${application}/Home/${encodeURIComponent(surveyId)}`, baseUrl);
                const homeResponse = await page.goto(homeUrl.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(homeResponse && homeResponse.status(), 200, `${application} survey Home should load`);
                assert.ok(await page.locator('#PassCode').inputValue(), 'Home should provide the synthetic passcode');
                assert.ok(await page.locator('#ResponseId').inputValue(), 'Home should provide the synthetic response ID');

                await Promise.all([
                    page.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    page.locator('#beginsurvey').click()
                ]);

                const answer = page.locator('#mvcdynamicfield_question1');
                try {
                    await answer.waitFor({ state: 'visible', timeout: 30000 });
                } catch (error) {
                    const inputs = await page.locator('input').evaluateAll(elements =>
                        elements.map(element => ({ id: element.id, name: element.name, type: element.type })));
                    console.error(JSON.stringify({ application, url: page.url(), title: await page.title(), inputs, pageErrors }));
                    throw error;
                }
                assert.ok(await page.locator('link[href*="MobileEpiStyle.css"]').count(), 'Android view should load its mobile stylesheet');
                await answer.fill('Android browser synthetic answer');

                await Promise.all([
                    page.waitForURL(url => /\/final\//i.test(url.pathname), { timeout: 30000 }),
                    page.locator('button[name="Submitbutton"]').click()
                ]);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge submits a synthetic answer`);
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
