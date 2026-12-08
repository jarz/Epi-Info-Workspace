'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const syntheticMetricScripts = new Map([
    ['https://synthetic.invalid/metrics/topic.js',
        'window.siteCatalyst = { setLevel1: function () {} }; window.updateVariables = function () {};'],
    ['https://synthetic.invalid/metrics/s_code.js',
        'window.s = { t: function () { return ""; } };']
]);

async function createMobileContext(browser, userAgent) {
    const context = await browser.newContext({
        hasTouch: true,
        isMobile: true,
        serviceWorkers: 'block',
        userAgent,
        viewport: { width: 390, height: 844 }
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
    const [baseUrl, surveyId, relatedSurveyId] = process.argv.slice(2);
    assert.ok(baseUrl && surveyId && relatedSurveyId, 'Expected the hosted site URL and synthetic survey IDs');

    const userAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
    const browser = await chromium.launch({ channel: 'msedge', headless: true });
    try {
        for (const application of ['mvc', 'integrated']) {
            const context = await createMobileContext(browser, userAgent);
            try {
                const page = await context.newPage();
                const pageErrors = [];
                const migrateWarnings = [];
                page.on('pageerror', error => pageErrors.push(error.message));
                page.on('console', message => {
                    if (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:')) {
                        migrateWarnings.push(message.text());
                    }
                });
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
                const mobileStack = await page.evaluate(() => ({
                    jquery: jQuery.fn.jquery,
                    migrate: jQuery.migrateVersion,
                    jqueryUi: jQuery.ui.version,
                    validationEngine: typeof jQuery.fn.validationEngine
                }));
                assert.deepEqual(mobileStack, {
                    jquery: '3.8.0',
                    migrate: '3.6.0',
                    jqueryUi: '1.13.3',
                    validationEngine: 'function'
                }, `${application} mobile layout should serve the pinned compatible browser stack`);
                assert.ok(await page.locator(`link[href*="${expectedTheme}"]`).count(), `${application} Android view should load its configured mobile stylesheet`);
                const surveyUrl = page.url();
                const responseId = new URL(surveyUrl).pathname.split('/').filter(Boolean).at(-2);
                assert.equal(await page.locator('#myform [name="ResponseId"]').inputValue(), responseId,
                    `${application} mobile form should post its response ID`);
                await page.locator('#close').click();
                const exitConfirmation = page.locator('#exitdialog');
                await exitConfirmation.waitFor({ state: 'visible', timeout: 10000 });
                assert.match(await exitConfirmation.textContent(), /Any unsaved changes will be lost/,
                    `${application} mobile Exit should warn before leaving the survey`);
                await page.locator('#simpleclose').click();
                await exitConfirmation.waitFor({ state: 'hidden', timeout: 10000 });
                assert.equal(page.url(), surveyUrl, `${application} mobile Exit cancel should keep the active survey`);
                assert.ok(await answer.isVisible(), `${application} mobile Exit cancel should preserve the current form`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge opens and cancels the hosted Exit confirmation`);
                await page.evaluate(() => {
                    window.mvcdynamicfield_question1 = 'mvcdynamicfield_question1';
                    CCE_ContextOpenSimpleDialogBox(
                        'Synthetic Check Code',
                        'Hosted mobile dialog prompt',
                        'mvcdynamicfield_question1');
                });
                const checkCodeDialog = page.locator('#SimpleDialogBox');
                await checkCodeDialog.waitFor({ state: 'visible', timeout: 10000 });
                assert.equal(await checkCodeDialog.locator('#SimpleDialogBoxPrempt').textContent(),
                    'Hosted mobile dialog prompt',
                    `${application} CheckCodeEngine dialog should render its prompt`);
                await checkCodeDialog.locator('#SimpleDialogBoxButton').click();
                await checkCodeDialog.waitFor({ state: 'hidden', timeout: 10000 });
                assert.ok(await answer.isVisible(), `${application} closing CheckCodeEngine dialog should preserve the active survey`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge opens and closes the hosted CheckCodeEngine dialog`);
                await page.evaluate(() => {
                    const dialogProbe = document.createElement('input');
                    dialogProbe.id = 'mvcdynamicfield_DialogProbe';
                    dialogProbe.type = 'hidden';
                    document.body.appendChild(dialogProbe);
                });
                const dialogAnswer = page.locator('#mvcdynamicfield_DialogProbe');
                for (const [choice, expectedValue] of [['Yes', 'True'], ['No', 'False']]) {
                    await page.evaluate(() =>
                        CCE_ContextOpenDialogBox(
                            'Synthetic Yes/No Check Code',
                            'YN',
                            'DialogProbe',
                            'Choose an answer'));
                    const yesNoDialog = page.locator('#DialogBox');
                    await yesNoDialog.waitFor({ state: 'visible', timeout: 10000 });
                    assert.equal(await yesNoDialog.locator('#DialogBoxPrempt').textContent(), 'Choose an answer',
                        `${application} CheckCodeEngine Yes/No dialog should render its prompt`);
                    const choiceButton = yesNoDialog.locator(`#${choice}Button`);
                    await choiceButton.waitFor({ state: 'visible', timeout: 10000 });
                    await choiceButton.click();
                    await yesNoDialog.waitFor({ state: 'hidden', timeout: 10000 });
                    assert.equal(await dialogAnswer.inputValue(), expectedValue,
                        `${application} CheckCodeEngine ${choice} should assign the expected value`);
                }
                await page.evaluate(() =>
                    CCE_ContextOpenDialogBox(
                        'Synthetic text Check Code',
                        '',
                        'DialogProbe',
                        'Enter a value'));
                const textDialog = page.locator('#DialogBox');
                await textDialog.waitFor({ state: 'visible', timeout: 10000 });
                await textDialog.locator('#DialogBoxInput').fill('hosted dialog answer');
                await textDialog.locator('#DialogBoxOkButton').click();
                await textDialog.waitFor({ state: 'hidden', timeout: 10000 });
                assert.equal(await dialogAnswer.inputValue(), 'hosted dialog answer',
                    `${application} CheckCodeEngine text dialog should assign the entered value`);
                await page.evaluate(() =>
                    CCE_ContextOpenDialogBox(
                        'Synthetic date Check Code',
                        'MM-DD-YYYY',
                        'DialogProbe',
                        'Enter a date'));
                const inputDialog = page.locator('#DialogBox');
                await inputDialog.waitFor({ state: 'visible', timeout: 10000 });
                const dateInput = inputDialog.locator('#DialogBoxDateInput');
                await dateInput.waitFor({ state: 'visible', timeout: 10000 });
                assert.equal(await dateInput.getAttribute('type'), 'date',
                    `${application} mobile CheckCodeEngine date dialog should use a native date input`);
                await dateInput.fill('2026-04-17');
                const selectedDate = await dateInput.inputValue();
                assert.match(selectedDate, /^\d{4}-\d{2}-\d{2}$/,
                    `${application} CheckCodeEngine date input should use the ISO date format`);
                await inputDialog.locator('#DialogBoxOkButton').click();
                await inputDialog.waitFor({ state: 'hidden', timeout: 10000 });
                assert.equal(await dialogAnswer.inputValue(), selectedDate,
                    `${application} CheckCodeEngine date dialog should assign the selected value`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge completes hosted CheckCodeEngine Yes/No, text and native date dialogs`);
                const timeInput = inputDialog.locator('input[type="time"]');
                const errorsBeforeTimeDialogs = pageErrors.length;
                for (const [time, button, expected] of [
                    ['09:12:34', '#DialogBoxCancelButton', selectedDate],
                    ['00:00', '#DialogBoxOkButton', '00:00:00'],
                    ['23:59:58', '#DialogBoxOkButton', '23:59:58']
                ]) {
                    await page.evaluate(() => CCE_ContextOpenDialogBox(
                        'Synthetic time Check Code', 'HH:MM AMPM', 'DialogProbe', 'Enter a time'));
                    await timeInput.waitFor({ state: 'visible', timeout: 10000 });
                    assert.equal(await dateInput.isVisible(), false, `${application} time dialog must not show the date input`);
                    assert.equal(await timeInput.inputValue(), '', `${application} reopened time dialog should start empty`);
                    await timeInput.fill(time);
                    await inputDialog.locator(button).click();
                    await inputDialog.waitFor({ state: 'hidden', timeout: 10000 });
                    assert.equal(await dialogAnswer.inputValue(), expected,
                        `${application} ${button} should leave the expected answer after entering ${time}`);
                }
                assert.deepEqual(pageErrors.slice(errorsBeforeTimeDialogs), [], `${application} time dialogs should not throw`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge cancels and accepts native CheckCodeEngine times with seconds`);
                assert.equal(await dateAnswer.getAttribute('type'), 'date',
                    `${application} mobile date question should render a native date control`);
                assert.equal(await dateAnswer.getAttribute('data-role'), null,
                    `${application} mobile date question should not render jQuery Mobile attributes`);
                const initialDate = await dateAnswer.inputValue();
                await dateAnswer.fill('2026-04-18');
                assert.ok(await dateAnswer.inputValue(), `${application} native date control should accept a date`);
                assert.notEqual(await dateAnswer.inputValue(), initialDate,
                    `${application} native date input should change the date value`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge uses the native date control`);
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
                const suggestions = page.locator('.ui-autocomplete:visible .ui-menu-item-wrapper');
                await suggestions.first().waitFor({ state: 'visible' });
                assert.deepEqual(await suggestions.allTextContents(), ['o&nly']);
                await page.locator('#mvcdynamicfield_SyntheticAutocomplete').evaluate(input =>
                    jQuery(input).autocomplete('destroy').remove());
                await answer.fill('Android browser synthetic answer');

                const navigation = [];
                page.on('response', response => {
                    if (response.request().isNavigationRequest()) {
                        navigation.push([response.request().method(), new URL(response.url()).pathname, response.status()]);
                    }
                });
                try {
                    await page.locator('button[name="Submitbutton"]').click();
                    await page.waitForURL(url => /\/final\//i.test(url.pathname), { timeout: 30000 });
                } catch (error) {
                    const validation = await page.locator('.formErrorContent:visible, .validation-summary-errors:visible').allTextContents();
                    console.error(JSON.stringify({ application, path: new URL(page.url()).pathname, navigation, validation, pageErrors }));
                    throw error;
                }
                assert.deepEqual(pageErrors, [], `${application} mobile survey should not raise browser errors`);
                assert.deepEqual(migrateWarnings, [],
                    `${application} mobile survey should not use deprecated jQuery APIs: ${migrateWarnings.join('; ')}`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge uses the hosted autocomplete action and submits a synthetic answer`);
            } finally {
                await context.close();
            }

            const saveContext = await createMobileContext(browser, userAgent);
            try {
                const savePage = await saveContext.newPage();
                const savePageErrors = [];
                const saveConsoleMessages = [];
                savePage.on('pageerror', error => savePageErrors.push(error.message));
                savePage.on('console', message => {
                    if (message.type() === 'error' ||
                        (message.type() === 'warning' && message.text().startsWith('JQMIGRATE:'))) {
                        saveConsoleMessages.push(`${message.type()}: ${message.text()}`);
                    }
                });
                const homeUrl = new URL(`/${application}/Home/${encodeURIComponent(surveyId)}`, baseUrl);
                const homeResponse = await savePage.goto(homeUrl.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(homeResponse && homeResponse.status(), 200, `${application} Save survey Home should load`);
                await Promise.all([
                    savePage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    savePage.locator('#beginsurvey').click()
                ]);
                const answer = savePage.locator('#mvcdynamicfield_question1');
                await answer.waitFor({ state: 'visible', timeout: 30000 });
                await answer.fill('Android browser draft answer');
                const responseId = new URL(savePage.url()).pathname.split('/').filter(Boolean).at(-2);
                assert.equal(await savePage.locator('#myform [name="ResponseId"]').inputValue(), responseId,
                    `${application} mobile Save form should include its response ID`);
                try {
                    await Promise.all([
                        savePage.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }),
                        savePage.locator('#savediv #Savebutton1').click()
                    ]);
                } catch (error) {
                    const state = await savePage.evaluate(() => ({
                        url: window.location.href,
                        readyState: document.readyState,
                        formAction: document.querySelector('#myform')?.action,
                        saveAction: document.querySelector('#myform [name="is_save_action"]')?.value,
                        validationEngine: typeof jQuery.fn.validationEngine
                    }));
                    console.error(JSON.stringify({
                        application,
                        mobileSaveFailure: error.message,
                        state,
                        savePageErrors,
                        saveConsoleMessages
                    }));
                    throw error;
                }
                assert.ok([...new URL(savePage.url()).searchParams].some(([key, value]) =>
                    key.toLowerCase() === 'issaved' && value.toLowerCase() === 'true'),
                `${application} mobile Save should redirect to the saved response`);
                assert.equal(await answer.inputValue(), 'Android browser draft answer',
                    `${application} mobile Save should persist and reload the current answer`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge saves and reloads a synthetic draft`);
                await savePage.locator('#confirmemail').waitFor({ state: 'visible', timeout: 10000 });
                assert.ok(await savePage.locator('#spPassCode').textContent(),
                    `${application} saved-link dialog should show the response pass code`);
                const sendEmail = savePage.locator('button.login').filter({ hasText: 'Send Email' });
                assert.equal(await sendEmail.count(), 1,
                    `${application} saved-link dialog should expose a single Send Email button`);
                let notificationAttempts = 0;
                await savePage.route(url => /\/post\/notify(?:\/|$)/i.test(url.pathname), route => {
                    notificationAttempts++;
                    return route.abort();
                });
                for (const [email, confirmEmail, expectedMessage] of [
                    ['not-an-email', 'not-an-email', 'Enter a valid email address!'],
                    ['probe@example.com', 'other@example.com', 'The email address did not match.']
                ]) {
                    await savePage.locator('#email').fill(email);
                    await savePage.locator('#confirmemail').fill(confirmEmail);
                    const [alert] = await Promise.all([
                        savePage.waitForEvent('dialog', { timeout: 10000 }).then(async dialog => {
                            await dialog.accept();
                            return dialog;
                        }),
                        sendEmail.click()
                    ]);
                    assert.equal(alert.type(), 'alert');
                    assert.equal(alert.message(), expectedMessage,
                        `${application} saved-link email validation should report the expected error`);
                }
                assert.equal(notificationAttempts, 0,
                    `${application} invalid email input should not request a notification`);
                assert.deepEqual(savePageErrors, [], `${application} mobile Save flow should not raise browser errors`);
                assert.deepEqual(
                    saveConsoleMessages.filter(message => message.startsWith('warning: JQMIGRATE:')),
                    [],
                    `${application} mobile Save flow should not use deprecated jQuery APIs`
                );
                assert.ok(await savePage.locator('#confirmemail').isVisible(),
                    `${application} saved-link dialog should remain open after validation errors`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge validates saved-link email without sending mail`);
            } finally {
                await saveContext.close();
            }

            const relatedContext = await createMobileContext(browser, userAgent);
            try {
                const relatedPage = await relatedContext.newPage();
                const errors = [];
                const dialogs = [];
                relatedPage.on('pageerror', error => errors.push(error.message));
                relatedPage.on('dialog', dialog => {
                    dialogs.push(dialog.message());
                    void dialog.dismiss();
                });
                const relatedHome = new URL(`/${application}/Home/${encodeURIComponent(relatedSurveyId)}`, baseUrl);
                const homeResponse = await relatedPage.goto(relatedHome.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(homeResponse && homeResponse.status(), 200, `${application} related survey Home should load`);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator('#beginsurvey').click()
                ]);
                const parentUrl = relatedPage.url();
                const parentAnswer = `Synthetic ${application} parent answer`;
                const childValue = `Synthetic ${application} child answer`;
                await relatedPage.locator('#mvcdynamicfield_question1').fill(parentAnswer);
                await Promise.all([
                    relatedPage.waitForURL(url => url.toString() !== parentUrl, { timeout: 30000 }),
                    relatedPage.locator('#mvcdynamicfield_childrecords').click()
                ]);
                const childAnswer = relatedPage.locator('#mvcdynamicfield_childquestion');
                await childAnswer.waitFor({ state: 'visible', timeout: 30000 });
                const childResponseId = await relatedPage.locator('input[name="ResponseId"]').inputValue();
                assert.match(childResponseId, /^[0-9a-f-]{36}$/i, `${application} child should have a response ID`);
                await childAnswer.fill(childValue);
                await Promise.all([
                    relatedPage.waitForURL(parentUrl, { timeout: 30000 }),
                    relatedPage.locator('#relatenav a[title="Back"]').click()
                ]);
                assert.equal(await relatedPage.locator('#mvcdynamicfield_question1').inputValue(), parentAnswer,
                    `${application} returning from the child should retain the parent answer`);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/formresponse\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator('#mvcdynamicfield_childrecords').click()
                ]);
                const childOpen = relatedPage.locator('button[name="EditForm"]');
                await childOpen.first().waitFor({ state: 'visible', timeout: 30000 });
                assert.equal(await childOpen.count(), 1, `${application} related list should contain exactly one child`);
                assert.equal((await childOpen.getAttribute('id')).toLowerCase(), childResponseId.toLowerCase(),
                    `${application} related list should identify the created child`);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    childOpen.click()
                ]);
                await childAnswer.waitFor({ state: 'visible', timeout: 30000 });
                assert.equal(await childAnswer.inputValue(), childValue, `${application} reopened child should retain its answer`);
                await Promise.all([
                    relatedPage.waitForURL(parentUrl, { timeout: 30000 }),
                    relatedPage.locator('#relatenav a[title="Back"]').click()
                ]);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/formresponse\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator('#mvcdynamicfield_childrecords').click()
                ]);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator('button[name="AddNewFormId"]').click()
                ]);
                await childAnswer.waitFor({ state: 'visible', timeout: 30000 });
                const secondChildId = await relatedPage.locator('input[name="ResponseId"]').inputValue();
                assert.notEqual(secondChildId.toLowerCase(), childResponseId.toLowerCase(),
                    `${application} adding a related record should create a distinct child`);
                const secondChildValue = `Synthetic ${application} second child answer`;
                await childAnswer.fill(secondChildValue);
                await Promise.all([
                    relatedPage.waitForURL(parentUrl, { timeout: 30000 }),
                    relatedPage.locator('#relatenav a[title="Back"]').click()
                ]);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/formresponse\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator('#mvcdynamicfield_childrecords').click()
                ]);
                await childOpen.first().waitFor({ state: 'visible', timeout: 30000 });
                assert.equal(await childOpen.count(), 2, `${application} related list should contain both children`);
                assert.equal(await relatedPage.locator(`button[name="EditForm"][id="${secondChildId}"]`).count(), 1,
                    `${application} related list should identify the second child`);
                await Promise.all([
                    relatedPage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    relatedPage.locator(`button[name="EditForm"][id="${secondChildId}"]`).click()
                ]);
                await childAnswer.waitFor({ state: 'visible', timeout: 30000 });
                assert.equal(await childAnswer.inputValue(), secondChildValue,
                    `${application} second child should retain its own answer`);
                assert.deepEqual(errors, [], `${application} related navigation should not raise JavaScript errors`);
                assert.deepEqual(dialogs, [], `${application} related navigation should not raise browser alerts`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge creates and reopens two related children with distinct answers`);
            } finally {
                await relatedContext.close();
            }

            const clickContext = await createMobileContext(browser, userAgent);
            try {
                const clickPage = await clickContext.newPage();
                const errors = [];
                const dialogs = [];
                clickPage.on('pageerror', error => errors.push(error.message));
                clickPage.on('dialog', dialog => {
                    dialogs.push(dialog.message());
                    void dialog.dismiss();
                });
                const relatedHome = new URL(`/${application}/Home/${encodeURIComponent(relatedSurveyId)}`, baseUrl);
                const response = await clickPage.goto(relatedHome.toString(), { waitUntil: 'domcontentloaded' });
                assert.equal(response && response.status(), 200, `${application} related survey Home should load`);
                await Promise.all([
                    clickPage.waitForURL(url => /\/survey\//i.test(url.pathname), { timeout: 30000 }),
                    clickPage.locator('#beginsurvey').click()
                ]);
                const parentUrl = clickPage.url();
                await Promise.all([
                    clickPage.waitForURL(url => url.toString() !== parentUrl, { timeout: 30000 }),
                    clickPage.locator('#mvcdynamicfield_childrecordswithclick').click()
                ]);
                await clickPage.locator('#mvcdynamicfield_childquestion').waitFor({ state: 'visible', timeout: 30000 });
                await Promise.all([
                    clickPage.waitForURL(parentUrl, { timeout: 30000 }),
                    clickPage.locator('#relatenav a[title="Back"]').click()
                ]);
                assert.equal(await clickPage.locator('#mvcdynamicfield_question1').inputValue(), 'Click check code ran',
                    `${application} relate button should execute Click check code before navigation`);
                assert.deepEqual(errors, [], `${application} relate Click check code should not raise JavaScript errors`);
                assert.deepEqual(dialogs, [], `${application} relate Click check code should not raise browser alerts`);
                console.log(`PASS: Web Survey ${application} Android-emulated Edge executes relate Click check code before navigation`);
            } finally {
                await clickContext.close();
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
