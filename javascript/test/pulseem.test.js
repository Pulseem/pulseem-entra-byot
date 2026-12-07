'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { selectProvider } = require('../src/functions/providers');
const { OUTCOME } = require('../src/functions/providerResult');
const { OtpDelivery } = require('../src/functions/delivery');
const profile = require('../../setup/providers/pulseem.json');

const endpoint = 'https://api.pulseem.com/api/v1/SmsApi/SendSms';
const credential = Object.freeze({ mode: 'apiKey', secret: 'PRIVATE-API-KEY', identity: '' });
const env = Object.freeze({ PULSEEM_SENDER_ID: 'Pulseem' });

function delivery(overrides = {}) {
    return new OtpDelivery({
        phoneNumber: '+972 50-000-0000',
        message: 'Your code is 004213. PRIVATE-MESSAGE',
        otp: '004213',
        channel: 'sms',
        messageId: 'ms-request-id',
        correlationId: 'b6d6f0a2-5c1e-4f63-9d1b-1f7f7f2a9e10',
        locale: 'he-IL',
        riskContext: null,
        ...overrides,
    });
}

function build(overrides = {}) {
    return selectProvider('pulseem').createRequest({
        channel: 'sms', endpoint, delivery: delivery(), credential, env, ...overrides,
    });
}

function bodyOf(overrides) {
    return JSON.parse(build(overrides).body);
}

function response(json, { status = 200, validJson = true } = {}) {
    return { providerHttpStatus: status, ok: status >= 200 && status < 300, json, validJson, elapsedMs: 5 };
}

test('pulseem is selectable and uses API-key authentication from Key Vault', () => {
    const pulseem = selectProvider(' PuLsEeM ');
    assert.equal(pulseem.name, 'pulseem');
    assert.equal(pulseem.authenticationMode, 'apiKey');
    assert.deepEqual(pulseem.credentialSpec, { mode: 'apiKey', keyVaultSecretName: 'pulseem-api-key' });
    assert.deepEqual(pulseem.voiceCredentialSpec, { mode: 'apiKey', keyVaultSecretName: 'pulseem-voice-api-key' });
    assert.equal(profile.deployment.authentication.mode, pulseem.authenticationMode);
    assert.equal(profile.deployment.authentication.keyVaultSecretName, pulseem.credentialSpec.keyVaultSecretName);
});

test('SMS maps to one asynchronous Pulseem SendSms call with the original message', () => {
    const request = build();
    assert.equal(request.url, endpoint);
    assert.equal(request.method, 'POST');
    assert.deepEqual(request.headers, {
        APIKEY: 'PRIVATE-API-KEY', 'Content-Type': 'application/json', Accept: 'application/json',
    });
    assert.deepEqual(JSON.parse(request.body), {
        SendId: 'b6d6f0a2-5c1e-4f63-9d1b-1f7f7f2a9e10',
        IsAsync: true,
        SMSSendData: {
            FromNumber: 'Pulseem',
            ToNumberList: ['972500000000'],
            TextList: ['Your code is 004213. PRIVATE-MESSAGE'],
            ReferenceList: ['b6d6f0a2-5c1e-4f63-9d1b-1f7f7f2a9e10'],
            IsAutomaticUnsubscribeLink: false,
        },
    });
});

test('the OTP is delivered exactly as received, including leading zeros', () => {
    for (const message of ['000123', 'קוד האימות שלך: 0007', '  spaced 0012 text\n']) {
        assert.deepEqual(bodyOf({ delivery: delivery({ message }) }).SMSSendData.TextList, [message]);
    }
});

test('the word Microsoft is removed with what it would leave dangling; nothing else changes', () => {
    const text = (message, otp = null) => bodyOf({ delivery: delivery({ message, otp }) }).SMSSendData.TextList[0];
    const cases = [
        ['Use verification code 123456 for Microsoft authentication.', 'Use verification code 123456 for authentication.'],
        ['Microsoft verification code: 004213', 'verification code: 004213'],
        ['Your MICROSOFT account code is 0042', 'Your account code is 0042'],
        ['Use 1234 for Microsoft’s sign-in.', 'Use 1234 for sign-in.'],
        ["Use 1234 for Microsoft's sign-in.", 'Use 1234 for sign-in.'],
        ['Use 1234 to verify your account with Microsoft.', 'Use 1234 to verify your account with.'],
        ['Use\u00A0verification code 1234 for\u00A0Microsoft\u00A0authentication.', 'Use\u00A0verification code 1234 for\u00A0authentication.'],
        ['Microsoft Microsoft code 0042', 'code 0042'],
        ['Code 0042\nMicrosoft authentication', 'Code 0042\nauthentication'],
        ['Code: 0042 (Microsoft)', 'Code: 0042'],
        ['Code 0042 for "Microsoft" sign-in.', 'Code 0042 for sign-in.'],
        ['Код 0042 «Microsoft».', 'Код 0042.'],
        ['Code 0042 für die Microsoft-Authentifizierung.', 'Code 0042 für die Authentifizierung.'],
        ['Microsoft® code 0042', 'code 0042'],
        ['השתמש בקוד 004213 לאימות Microsoft.', 'השתמש בקוד 004213 לאימות.'],
        ['קוד 0042 לחשבון ה-Microsoft שלך', 'קוד 0042 לחשבון שלך'],
        ['קוד 0042 לאימות בMicrosoft', 'קוד 0042 לאימות'],
        ['使用验证码 0042 进行Microsoft身份验证', '使用验证码 0042 进行身份验证'],
    ];
    const reviewCases = [
        ["Use 1234 for MICROSOFT'S sign-in.", 'Use 1234 for sign-in.'],
        ['\u05e7\u05d5\u05d3 0042 \u05dc\u05d7\u05e9\u05d1\u05d5\u05df \u05d4-\u200EMicrosoft \u05e9\u05dc\u05da', '\u05e7\u05d5\u05d3 0042 \u05dc\u05d7\u05e9\u05d1\u05d5\u05df \u05e9\u05dc\u05da'],
        ['\u05e7\u05d5\u05d3 0042 \u05dc\u05d0\u05d9\u05de\u05d5\u05ea \u200EMicrosoft\u200E.', '\u05e7\u05d5\u05d3 0042 \u05dc\u05d0\u05d9\u05de\u05d5\u05ea.'],
        ['\u3010Microsoft\u3011\u60a8\u7684\u9a8c\u8bc1\u7801\u662f123456', '\u60a8\u7684\u9a8c\u8bc1\u7801\u662f123456'],
    ];
    for (const [message, expected] of [...cases, ...reviewCases]) {
        assert.equal(text(message), expected, message);
        assert.equal(text(message, message.match(/\d{4,}/)[0]), expected, message);
    }
});

test('removing the word never joins the code to other digits or letters, with or without the otp field', () => {
    const text = (message, otp) => bodyOf({ delivery: delivery({ message, otp }) }).SMSSendData.TextList[0];
    for (const message of ['Code 0042 (Microsoft)17', 'Use(Microsoft)for 1234', '0042\u200FMicrosoft\u200F17']) {
        for (const otp of [null, undefined, '0042', '1234']) assert.equal(text(message, otp), message);
    }
});

test('a message is sent exactly as received when the word is absent, part of another word, a domain, or all there is', () => {
    const text = (message, otp = null) => bodyOf({ delivery: delivery({ message, otp }) }).SMSSendData.TextList[0];
    for (const message of [
        'MicrosoftOnline code 0042', 'Code 0042 for MyMicrosoft', 'Code 0042 Microsoft365', '  spaced 0012 text\n',
        'code 0042 see microsoft.com', 'Code 0042 at Microsoft.com', 'Code 0042\n@login.microsoft.com #0042',
        'Microsoft', 'Microsoft.', 'לאימותMicrosoft 0042',
    ]) {
        assert.equal(text(message), message);
    }
});

test('only the removal site is tidied; spacing and brackets elsewhere are kept', () => {
    const text = (message) => bodyOf({ delivery: delivery({ message }) }).SMSSendData.TextList[0];
    assert.equal(text('Code  0042 () for Microsoft authentication.\n'), 'Code  0042 () for authentication.\n');
    assert.equal(text('Votre code : 0042. Microsoft'), 'Votre code : 0042.');
});

test('the code is never merged with other digits or lost', () => {
    const text = (message, otp) => bodyOf({ delivery: delivery({ message, otp }) }).SMSSendData.TextList[0];
    assert.equal(text('Code 0042(Microsoft)17', '0042'), 'Code 0042(Microsoft)17');
});

test('asynchronous send is the default; only the value false selects synchronous', () => {
    for (const value of ['false', ' FALSE ', 'False']) {
        assert.equal(bodyOf({ env: { ...env, PULSEEM_IS_ASYNC: value } }).IsAsync, false);
    }
    for (const value of [undefined, '', 'true', 'TRUE', 'yes']) {
        assert.equal(bodyOf({ env: { ...env, PULSEEM_IS_ASYNC: value } }).IsAsync, true);
    }
});

test('identifiers are limited to Pulseem\'s 50 characters and fall back to the message ID', () => {
    let body = bodyOf({ delivery: delivery({ correlationId: 'x'.repeat(80) }) });
    assert.equal(body.SendId.length, 50);
    assert.equal(body.SMSSendData.ReferenceList[0].length, 50);
    assert.equal(bodyOf({ delivery: delivery({ correlationId: '' }) }).SendId, 'ms-request-id');
    assert.equal(bodyOf({ delivery: delivery({ correlationId: '   ' }) }).SendId, 'ms-request-id');
    assert.throws(() => build({ delivery: delivery({ correlationId: '', messageId: '' }) }));
});

test('sender names follow Pulseem\'s rule', () => {
    for (const sender of ['Pulseem', 'Acme OTP', 'abc', 'Pulseem-2FA', '972500000000']) {
        assert.equal(bodyOf({ env: { PULSEEM_SENDER_ID: sender } }).SMSSendData.FromNumber, sender);
    }
    assert.throws(() => build({ env: {} }), /PULSEEM_SENDER_ID/);
    for (const sender of ['ab', 'ThisNameIsTooLong', 'Pulseem12345', '9725000000008', 'שולח', 'Pulse.em', '+97250']) {
        assert.throws(() => build({ env: { PULSEEM_SENDER_ID: sender } }), /PULSEEM_SENDER_ID/);
    }
});

test('only unambiguous E.164 numbers inside the allowed country codes are sent', () => {
    const to = (phoneNumber, extra = {}) => bodyOf({ delivery: delivery({ phoneNumber }), env: { ...env, ...extra } })
        .SMSSendData.ToNumberList[0];
    assert.equal(to('+972500000000'), '972500000000');
    assert.equal(to('+972 (50) 000.0000'), '972500000000');
    assert.equal(to('+9720500000000'), '972500000000');
    assert.equal(to('+14155550100', { PULSEEM_ALLOWED_COUNTRY_CODES: '972,1' }), '14155550100');
    assert.throws(() => to('+14155550100'), /country/);
    assert.throws(() => to('+447700900123', { PULSEEM_ALLOWED_COUNTRY_CODES: '972,1' }), /country/);
    assert.throws(() => to('+508000000',{ PULSEEM_ALLOWED_COUNTRY_CODES: '508' }), /ambiguous/);
    assert.throws(() => to('972500000000'), /E\.164/);
    assert.throws(() => to('+12'), /E\.164/);
    assert.throws(() => to('+972500000000x12'), /E\.164/);
    assert.throws(() => to('+972500000000', { PULSEEM_ALLOWED_COUNTRY_CODES: '972;1' }), /COUNTRY_CODES/);
});

test('voice uses the same SendSms call with Microsoft\'s text; the code is read digit by digit and the message twice', () => {
    const voice = (message, otp) => bodyOf({ channel: 'voice', delivery: delivery({ message, otp }) });
    const body = voice('Use verification code 123456 for Microsoft authentication.', '123456');
    assert.deepEqual(body.SMSSendData.TextList, [
        'Use verification code 1, 2, 3, 4, 5, 6 for Microsoft authentication. Use verification code 1, 2, 3, 4, 5, 6 for Microsoft authentication.',
    ]);
    assert.equal(body.SMSSendData.FromNumber, 'Pulseem');
    assert.deepEqual(body.SMSSendData.ToNumberList, ['972500000000']);
    assert.equal(body.SMSSendData.IsAutomaticUnsubscribeLink, false);
    assert.deepEqual(voice('Your code is 004213.', null).SMSSendData.TextList, ['Your code is 004213. Your code is 004213.']);
    assert.deepEqual(bodyOf({ channel: 'sms' }).SMSSendData.TextList, ['Your code is 004213. PRIVATE-MESSAGE']);
});

test('an empty message and unknown channels are refused', () => {
    assert.throws(() => build({ delivery: delivery({ message: '   ' }) }), /message/);
    assert.throws(() => build({ channel: 'fax' }), /channel/);
    assert.throws(() => build({ channel: undefined }), /channel/);
});

test('the request never carries the nonce, the OTP field or the risk context', () => {
    const request = build({ delivery: delivery({ otp: 'PRIVATE-OTP', riskContext: { ipAddress: 'PRIVATE-IP' } }) });
    assert.doesNotMatch(JSON.stringify(request), /PRIVATE-OTP|PRIVATE-IP|nonce/i);
});

// Response shapes of Pulseem's Direct Send API (POST /api/v1/SmsApi/SendSms).
// A single recipient that is not sent always comes back with status Error.
const cases = [
    ['sync acceptance', response({ sendId: 's', status: 'Success', error: null, count: 1, success: 1, failure: 0, sessionId: 'a1b2-c3', items: [{ toNumber: '972500000000', reference: 'r', message: 'SUCCESS' }] }), OUTCOME.CONTINUE, 200, null, 'SUCCESS'],
    ['async acceptance (empty items, no error)', response({ status: 'Success', error: null, count: 1, success: 0, failure: 0, items: [] }), OUTCOME.CONTINUE, 200, null, 'ACCEPTED'],
    ['PascalCase acceptance', response({ Status: 'Success', Items: [{ Message: 'SUCCESS' }] }), OUTCOME.CONTINUE, 200, null, 'SUCCESS'],
    ['recipient on removal list', response({ status: 'Error', error: 'SEND_FAILED', success: 0, failure: 1, items: [{ message: 'BLOCKED' }] }), OUTCOME.BLOCK, 422, 'provider_blocked', 'BLOCKED'],
    ['kosher number', response({ status: 'Error', items: [{ message: 'KOSHER' }] }), OUTCOME.BLOCK, 422, 'provider_blocked', 'KOSHER'],
    ['country filter', response({ status: 'Error', items: [{ message: 'CANCELLED' }] }), OUTCOME.BLOCK, 422, 'provider_blocked', 'CANCELLED'],
    ['blocked with a Success status', response({ status: 'Success', items: [{ message: 'MIRS' }] }), OUTCOME.BLOCK, 422, 'provider_blocked', 'MIRS'],
    ['invalid number', response({ status: 'Error', error: 'SEND_FAILED', items: [{ message: 'INVALID_PHONE_NUMBER' }] }), OUTCOME.FAIL, 502, 'provider_rejected', 'INVALID_PHONE_NUMBER'],
    ['no balance', response({ status: 'Error', error: 'NOT_ENOUGH_BALANCE', items: [{ message: 'NOT_ENOUGH_BALANCE' }] }), OUTCOME.FAIL, 502, 'provider_rejected', 'NOT_ENOUGH_BALANCE'],
    ['sender not approved (item keeps SUCCESS)', response({ status: 'Error', error: 'Your sender name is not approved. Please contact Pulseem support.', items: [{ message: 'SUCCESS' }] }), OUTCOME.FAIL, 502, 'provider_rejected', 'ERROR'],
    ['request error, empty items', response({ status: 'Error', error: 'Invalid From Number', items: [] }), OUTCOME.FAIL, 502, 'provider_rejected', 'ERROR'],
    ['free text in an error item is not echoed', response({ status: 'Error', items: [{ message: 'phone 972500000000 code 1234' }] }), OUTCOME.FAIL, 502, 'provider_rejected', 'ERROR'],
    ['Success with an error text and no items', response({ status: 'Success', error: 'Invalid input type.', items: [] }), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['Success with a null item', response({ status: 'Success', items: [null] }), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['Success with items as an object', response({ status: 'Success', items: {} }), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['Success with an unknown item message', response({ status: 'Success', items: [{ message: 'SOMETHING_NEW' }] }), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['unknown status', response({ status: 'Queued' }), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['JSON array body', response([{ status: 'Success' }]), OUTCOME.FAIL, 502, 'unrecognized_provider_status', null],
    ['malformed json', response(null, { validJson: false }), OUTCOME.FAIL, 502, 'invalid_provider_json', null],
    ['invalid API key (403 text/plain)', response(null, { status: 403, validJson: false }), OUTCOME.FAIL, 400, 'provider_http_error', null],
    ['throttled', response({ status: 'Error' }, { status: 429 }), OUTCOME.FAIL, 429, 'provider_http_error', 'ERROR'],
    ['server error ("Error" string body)', response('Error', { status: 500 }), OUTCOME.FAIL, 502, 'provider_http_error', null],
    ['HTTP error with a success body', response({ status: 'Success', items: [] }, { status: 503 }), OUTCOME.FAIL, 502, 'provider_http_error', 'ACCEPTED'],
];

for (const [name, providerResponse, outcome, httpStatus, failureReason, statusName] of cases) {
    test(`interpretResponse: ${name}`, () => {
        const result = selectProvider('pulseem').interpretResponse(providerResponse);
        assert.equal(result.outcome, outcome);
        assert.equal(result.httpStatus, httpStatus);
        assert.equal(result.failureReason, failureReason);
        assert.equal(result.providerStatusName, statusName);
        assert.doesNotMatch(JSON.stringify(result), /PRIVATE|972500000000|1234|approved/);
    });
}

test('only a plain session ID is kept as the provider message ID', () => {
    const pulseem = selectProvider('pulseem');
    const ok = (sessionId) => pulseem.interpretResponse(response({ status: 'Success', sessionId, items: [{ message: 'SUCCESS' }] }));
    assert.equal(ok('6f1c2a7e-0b9d-4c55-a1e2-7d3b9e0c1f44').providerMessageId, '6f1c2a7e-0b9d-4c55-a1e2-7d3b9e0c1f44');
    assert.equal(ok('phone 972500000000').providerMessageId, null);
    assert.equal(ok(42).providerMessageId, null);
});

test('the provider profile is deployable and matches the adapter', () => {
    const deployment = profile.deployment;
    assert.equal(deployment.enabled, true);
    assert.equal(deployment.providerName.toLowerCase(), 'pulseem');
    assert.deepEqual(deployment.languages, ['javascript']);
    for (const region of deployment.supportedEndpointRegions) {
        const route = deployment.routes[region];
        assert.equal(route.smsEndpoint, endpoint);
        assert.ok(route.timeoutMilliseconds >= 1 && route.timeoutMilliseconds <= 2500);
    }
    const variables = deployment.environmentVariables;
    for (const name of Object.keys(variables)) assert.match(name, /^PULSEEM_[A-Z0-9_]+$/);
    assert.equal(variables.PULSEEM_IS_ASYNC.default, 'true');
    assert.equal(variables.PULSEEM_ALLOWED_COUNTRY_CODES.default, '972');
    const senderPattern = new RegExp(variables.PULSEEM_SENDER_ID.validation.pattern);
    for (const sender of ['Pulseem', '972500000000']) assert.match(sender, senderPattern);
    for (const sender of ['ab', 'Pulseem12345']) assert.doesNotMatch(sender, senderPattern);
    assert.doesNotMatch(JSON.stringify(deployment), /tenantId|appId|scope/);
});
