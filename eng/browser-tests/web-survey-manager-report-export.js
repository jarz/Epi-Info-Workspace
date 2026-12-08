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
                assert.equal(await page.evaluate(() => window.XLSX && window.XLSX.version), '0.20.3',
                    `${application} should load the local SheetJS script`);
                const [templateDownload] = await Promise.all([
                    page.waitForEvent('download', { timeout: 30000 }),
                    page.evaluate(() => window.exportCSVFileHeadder({ Question1: '', Question2: '' }, [], 'fixture'))
                ]);
                assert.equal(templateDownload.suggestedFilename(), 'Survey_Response_Template.xlsx');
                const templateBase64 = fs.readFileSync(await templateDownload.path()).toString('base64');
                const template = await page.evaluate(data => {
                    const workbook = window.XLSX.read(data, { type: 'base64' });
                    return window.XLSX.utils.sheet_to_json(workbook.Sheets['Responses Sheet'], { header: 1 });
                }, templateBase64);
                assert.equal(template.length, 1, `${application} template should contain one header row`);
                assert.ok(template[0].includes('Question2'), `${application} template should include the requested field`);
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

                const reportErrors = [];
                const migrateWarnings = [];
                context.on('page', popup => {
                    popup.on('pageerror', error => reportErrors.push(error.message));
                    popup.on('console', message => {
                        if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                            migrateWarnings.push(message.text());
                        }
                    });
                });
                const popupPromise = page.waitForEvent('popup');
                await reportRow.locator('input[value="Open"]').click();
                const reportPage = await popupPromise;
                await reportPage.waitForLoadState('domcontentloaded');
                await reportPage.locator('#synthetic-report-fixture').waitFor({ state: 'visible' });
                assert.equal(await reportPage.locator('#synthetic-report-fixture').textContent(),
                    'Synthetic hosted report fixture');
                const scripts = await reportPage.evaluate(() => ({
                    jquery: window.jQuery && window.jQuery.fn.jquery,
                    jqueryMigrate: window.jQuery && window.jQuery.migrateVersion,
                    jqueryUi: window.jQuery && window.jQuery.ui && window.jQuery.ui.version,
                    bootstrap: window.jQuery && window.jQuery.fn.tooltip && window.jQuery.fn.tooltip.Constructor.VERSION
                }));
                assert.deepEqual(scripts, {
                    jquery: '3.8.0',
                    jqueryMigrate: '3.6.0',
                    jqueryUi: '1.13.3',
                    bootstrap: '4.6.2'
                },
                    `${application} report scripts should load locally in the expected order`);
                await reportPage.locator('#piechart0 svg .c3-arc').first().waitFor({ state: 'visible' });
                assert.equal(await reportPage.locator('#piechart0 svg .c3-arc').count(), 2,
                    `${application} report chart gadget should render its series`);
                await reportPage.waitForFunction(() => window.syntheticWordcloudStopped === true);
                const wordcloud = await reportPage.evaluate(() => {
                    const canvas = document.getElementById('synthetic-wordcloud');
                    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
                    let coloredPixels = 0;
                    for (let i = 0; i < pixels.length; i += 4) {
                        if (pixels[i] !== 255 || pixels[i + 1] !== 255 || pixels[i + 2] !== 255) {
                            coloredPixels++;
                        }
                    }
                    return { drawn: window.syntheticWordcloudDrawn, coloredPixels };
                });
                assert.ok(wordcloud.drawn > 0 && wordcloud.coloredPixels > 0,
                    `${application} report WordCloud gadget should render text`);
                const widgetCompatibility = await reportPage.evaluate(() => {
                    const $ = window.jQuery;
                    const dialog = $('<div>synthetic</div>').appendTo('body');
                    dialog.dialog({ autoOpen: false, dialogClass: 'legacy-dialog-class' });
                    dialog.dialog('open');
                    const result = {
                        open: dialog.dialog('isOpen'),
                        legacyClass: dialog.dialog('widget').hasClass('legacy-dialog-class'),
                        bootstrapTooltip: $.fn.tooltip.Constructor.VERSION
                    };
                    dialog.dialog('destroy').remove();
                    return result;
                });
                assert.deepEqual(widgetCompatibility, { open: true, legacyClass: true, bootstrapTooltip: '4.6.2' },
                    `${application} report should retain dialog compatibility and Bootstrap tooltip ownership`);
                assert.deepEqual(
                    migrateWarnings,
                    [],
                    `${application} report should not use deprecated jQuery APIs: ${migrateWarnings.join('; ')}`
                );
                assert.deepEqual(reportErrors, [], `${application} report should not raise browser errors`);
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
