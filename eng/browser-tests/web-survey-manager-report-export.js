'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

async function main() {
    const [baseUrl, surveyId, reportId] = process.argv.slice(2);
    assert.ok(baseUrl && surveyId && reportId,
        'Expected the hosted site URL, synthetic survey ID and report ID');
    const origin = new URL(baseUrl).origin;
    assert.ok(['localhost', '127.0.0.1'].includes(new URL(baseUrl).hostname),
        'The manager fixture must use a loopback host');
    const managerKey = fs.readFileSync(0, 'utf8').trim();
    assert.ok(managerKey, 'Expected the temporary manager credential on stdin');

    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const application of ['mvc', 'integrated']) {
            const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
            try {
                await context.route('**/*', route => {
                    return new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
                });
                const page = await context.newPage();
                const signInUrl = new URL(`/${application}/SyntheticWcfProbe/ManagerSignIn`, baseUrl);
                for (const headers of [{}, { 'X-Synthetic-Manager-Key': 'incorrect' }]) {
                    const denied = await context.request.post(signInUrl.toString(), { headers, maxRedirects: 0 });
                    assert.equal(denied.status(), 403, `${application} must reject missing or incorrect manager credentials`);
                    assert.ok(!(await context.cookies()).some(cookie => cookie.name === '.ASPXAUTH'),
                        `${application} must not issue an authentication cookie on rejection`);
                }
                const signInResponse = await context.request.post(signInUrl.toString(), {
                    headers: { 'X-Synthetic-Manager-Key': managerKey }, maxRedirects: 0
                });
                assert.equal(signInResponse.status(), 204, `${application} synthetic manager sign-in should succeed`);
                const managerUrl = new URL(`/${application}/SurveyManager/Index`, baseUrl);
                const managerResponse = await page.goto(managerUrl.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(managerResponse && managerResponse.status(), 200, `${application} Survey Manager should load`);
                console.log(`PASS: Web Survey ${application} manager page loads`);

                await page.locator('a.SurveyReportsExpand').click();
                await page.locator('#SurveyReportsDiv').waitFor({ state: 'visible' });
                console.log(`PASS: Web Survey ${application} report section opens`);
                const reportListResponsePromise = page.waitForResponse(response =>
                    response.url().includes('/SurveyManager/GetSurveyReportList'));
                await page.locator('select.Report').selectOption(surveyId);
                const reportListResponse = await reportListResponsePromise;
                assert.equal(reportListResponse.status(), 200, `${application} report list should load`);
                const reportList = await reportListResponse.json();
                assert.ok(Array.isArray(reportList), `${application} report list response should be an array`);
                assert.equal(reportList.length, 1, `${application} should return the synthetic report`);
                assert.ok(reportList[0].ReportURL.endsWith(reportId),
                    `${application} report URL should reference the synthetic report`);
                const reportRow = page.locator('#ReportTable tr').nth(1);
                await reportRow.waitFor({ state: 'visible' });
                console.log(`PASS: Web Survey ${application} report list renders`);
                assert.match(await reportRow.innerText(), /Synthetic hosted report/);
                assert.match(await reportRow.innerText(), /\b1\b/);

                const popupPromise = page.waitForEvent('popup');
                await reportRow.locator('input[value="Open"]').click();
                const reportPage = await popupPromise;
                await reportPage.waitForLoadState('domcontentloaded');
                await reportPage.locator('#synthetic-report-fixture').waitFor({ state: 'visible' });
                assert.equal(await reportPage.locator('#synthetic-report-fixture').textContent(),
                    'Synthetic hosted report fixture');
                await reportPage.close();
                console.log(`PASS: Web Survey ${application} manager lists and opens the synthetic report`);

                await page.locator('a.downloadExpand').click();
                await page.locator('#DownLoadDiv').waitFor({ state: 'visible' });
                await page.locator('#SurveyKey').selectOption(surveyId);
                await page.locator('#SurveyMode').selectOption('1');
                await page.locator('#FileName').fill('SyntheticResponses');

                const [download] = await Promise.all([
                    page.waitForEvent('download', { timeout: 30000 }),
                    page.locator('#DownLoadResponse').click()
                ]);
                assert.equal(download.suggestedFilename(), 'SyntheticResponses.csv');
                const downloadPath = await download.path();
                assert.ok(downloadPath, 'The response CSV should be available for inspection');
                const csv = fs.readFileSync(downloadPath, 'utf8');
                assert.ok(csv.includes('MetaData_ResponseId'), 'The CSV should include response metadata columns');
                assert.ok(csv.includes('Android browser synthetic answer'), 'The CSV should include the persisted synthetic answer');
                console.log(`PASS: Web Survey ${application} manager downloads synthetic responses as CSV`);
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
