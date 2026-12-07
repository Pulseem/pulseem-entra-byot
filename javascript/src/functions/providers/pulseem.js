'use strict';

// Pulseem Direct Send API adapter (SMS only, API-key authentication).
// Request: POST https://api.pulseem.com/api/v1/SmsApi/SendSms with header APIKEY.
// Pulseem answers HTTP 200 for business errors too, so the body decides the outcome.
//
// Asynchronous mode (the default) returns as soon as Pulseem accepts the request, so the reply
// fits the Function's 2.5 s provider timeout. Its trade-off: Pulseem answers "Success" before its
// own recipient and sender checks run, so a number Pulseem later refuses (removal list, kosher,
// unapproved sender) is reported to Microsoft Entra ID as accepted.
// Synchronous mode (PULSEEM_IS_ASYNC=false) reports those refusals but may not answer within the
// timeout; Pulseem then still sends, so a timeout followed by a retry can deliver two codes.

const { OUTCOME, ProviderResult, classifyFailure } = require('../providerResult');

const MAX_ID_LENGTH = 50;
// Pulseem sender names: 3-11 English letters, digits, space, '_', '*' or '-', or a 12-digit number.
const SENDER_PATTERN = /^(?:[0-9A-Za-z_ *-]{3,11}|[0-9]{12})$/;
const DEFAULT_COUNTRY_CODES = '972';

// Per-recipient results Pulseem documents as a policy or risk block for that number.
const BLOCKED = new Set(['BLOCKED', 'KOSHER', 'MIRS', 'PALESTINIAN_AUTHORITY', 'CANCELLED']);
// Per-recipient results Pulseem documents as a rejection of this request.
const REJECTED = new Set([
    'INVALID_PHONE_NUMBER', 'INVALID_REFERENCE_LENGTH', 'INVALID_FROM_NUMBER',
    'NOT_ENOUGH_BALANCE', 'NOT_ENOUGH_VOICE_CREDITS', 'ERROR_OCCURRED', 'SEND_FAILED',
]);

function field(object, name) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return undefined;
    if (Object.prototype.hasOwnProperty.call(object, name)) return object[name];
    const pascal = name.charAt(0).toUpperCase() + name.slice(1);
    return Object.prototype.hasOwnProperty.call(object, pascal) ? object[pascal] : undefined;
}

function referenceId(delivery) {
    const value = [delivery.correlationId, delivery.messageId]
        .map((candidate) => String(candidate ?? '').trim())
        .find((candidate) => candidate.length > 0);
    if (!value) throw new Error('a correlation identifier is required');
    return value.slice(0, MAX_ID_LENGTH);
}

function allowedCountryCodes(env) {
    const text = String(env.PULSEEM_ALLOWED_COUNTRY_CODES ?? '').trim() || DEFAULT_COUNTRY_CODES;
    if (!/^[1-9][0-9]{0,2}(,[1-9][0-9]{0,2})*$/.test(text)) {
        throw new Error('PULSEEM_ALLOWED_COUNTRY_CODES is invalid');
    }
    return text.split(',');
}

// Microsoft Entra ID sends E.164 (+<country code><number>). Pulseem rewrites some numbers
// (for example a 9-digit number starting with 5 becomes an Israeli mobile), so only send
// numbers that are unambiguous and inside the configured country codes.
function recipient(phoneNumber, env) {
    const compact = String(phoneNumber ?? '').replace(/[\s\-().]/g, '');
    if (!/^\+[1-9][0-9]{6,14}$/.test(compact)) throw new Error('phone number is not E.164');
    let digits = compact.slice(1);
    if (digits.startsWith('9720')) digits = `972${digits.slice(4)}`;
    if (digits.length === 9 && digits.startsWith('5')) throw new Error('phone number is ambiguous');
    if (!allowedCountryCodes(env).some((code) => digits.startsWith(code))) {
        throw new Error('destination country is not allowed');
    }
    return digits;
}

function isAsync(env) {
    return String(env.PULSEEM_IS_ASYNC ?? '').trim().toLowerCase() !== 'false';
}

const provider = Object.freeze({
    name: 'pulseem',
    authenticationMode: 'apiKey',
    credentialSpec: Object.freeze({ mode: 'apiKey', keyVaultSecretName: 'pulseem-api-key' }),

    createRequest({ channel, endpoint, delivery, credential, env }) {
        if (channel === 'voice') throw new Error('Pulseem supports SMS only');
        const sender = String(env.PULSEEM_SENDER_ID ?? '').trim();
        if (!SENDER_PATTERN.test(sender)) throw new Error('PULSEEM_SENDER_ID is missing or invalid');
        if (typeof delivery.message !== 'string' || !delivery.message.trim()) {
            throw new Error('message is required');
        }
        const reference = referenceId(delivery);
        return {
            url: endpoint,
            method: 'POST',
            headers: {
                APIKEY: credential.secret,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                SendId: reference,
                IsAsync: isAsync(env),
                SMSSendData: {
                    FromNumber: sender,
                    ToNumberList: [recipient(delivery.phoneNumber, env)],
                    TextList: [delivery.message],
                    ReferenceList: [reference],
                    IsAutomaticUnsubscribeLink: false,
                },
            }),
        };
    },

    interpretResponse(response) {
        const json = response.json;
        const rawStatus = field(json, 'status');
        const status = typeof rawStatus === 'string' ? rawStatus.trim().toUpperCase() : null;
        const rawError = field(json, 'error');
        const hasError = rawError != null && String(rawError).trim().length > 0;
        const items = field(json, 'items');
        const itemList = Array.isArray(items) ? items : null;
        const item = itemList && itemList.length ? itemList[0] : null;
        const itemIsObject = item !== null && typeof item === 'object' && !Array.isArray(item);
        const rawItemMessage = itemIsObject ? field(item, 'message') : undefined;
        const itemMessage = typeof rawItemMessage === 'string' ? rawItemMessage.trim().toUpperCase() : null;
        const knownItem = itemMessage === 'SUCCESS' || BLOCKED.has(itemMessage) || REJECTED.has(itemMessage);

        let outcome = OUTCOME.FAIL;
        let recognized = false;
        let statusName = null;
        if (status === 'SUCCESS') {
            if (itemList && itemList.length === 0 && !hasError) {
                // Asynchronous send: Pulseem accepted the request and checks it in the background.
                outcome = OUTCOME.CONTINUE;
                recognized = true;
                statusName = 'ACCEPTED';
            } else if (itemIsObject && knownItem) {
                recognized = true;
                statusName = itemMessage;
                if (itemMessage === 'SUCCESS') outcome = OUTCOME.CONTINUE;
                else if (BLOCKED.has(itemMessage)) outcome = OUTCOME.BLOCK;
            }
        } else if (status === 'ERROR') {
            // A single recipient that was not sent always comes back as status Error. The item
            // keeps its initial SUCCESS when the request failed as a whole (for example an
            // unapproved sender), so only a block or rejection message names the cause.
            recognized = true;
            if (itemIsObject && BLOCKED.has(itemMessage)) {
                outcome = OUTCOME.BLOCK;
                statusName = itemMessage;
            } else if (itemIsObject && REJECTED.has(itemMessage)) {
                statusName = itemMessage;
            } else {
                statusName = 'ERROR';
            }
        }
        if (!response.ok) outcome = OUTCOME.FAIL;

        const sessionId = field(json, 'sessionId');
        return new ProviderResult({
            outcome,
            statusRecognized: recognized,
            providerHttpStatus: response.providerHttpStatus,
            providerMessageId: typeof sessionId === 'string' && /^[0-9A-Za-z-]{1,64}$/.test(sessionId)
                ? sessionId : null,
            providerStatusName: statusName,
            providerStatusDescription: null,
            failureReason: classifyFailure({
                providerHttpStatus: response.providerHttpStatus,
                outcome,
                statusRecognized: recognized,
                // Pulseem answers 401/403 in text/plain; report the HTTP failure, not invalid JSON.
                validJson: response.ok ? response.validJson : true,
            }),
        });
    },
});

module.exports = provider;
