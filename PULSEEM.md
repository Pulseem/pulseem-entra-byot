# Pulseem provider for Microsoft Entra ID BYOT (SMS and voice)

This fork of [Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample](https://github.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample)
(base commit `51d5ac9a`) adds a Pulseem adapter so Microsoft Entra ID can send one-time codes by SMS,
and optionally by voice call, through Pulseem's Direct Send API
(`POST https://api.pulseem.com/api/v1/SmsApi/SendSms`, header `APIKEY`).

## What was added

| File | Purpose |
| --- | --- |
| `javascript/src/functions/providers/pulseem.js` | Adapter: SMS and voice, API-key authentication (one key per channel), asynchronous by default |
| `javascript/src/functions/SendOtp.js` | Uses a provider's `voiceCredentialSpec`, when it has one, for voice requests (three lines; other providers unchanged) |
| `javascript/src/functions/providers/index.js` | Registers `pulseem` in `selectProvider` |
| `setup/providers/pulseem.json` | Provider profile read by `Setup-Epp.ps1` |
| `setup/providers/catalog.json` | Catalog entry `pulseem` |
| `javascript/test/pulseem.test.js` | Unit tests (no dependencies needed) |
| `javascript/test/sendotp.test.js` | End-to-end handler tests for Pulseem SMS and voice (need `npm install`) |
| `setup/tests/*.Tests.ps1` | Fixture lists updated for the fourth catalog entry |

## Settings (non-secret, set by setup)

| Setting | Default | Meaning |
| --- | --- | --- |
| `PULSEEM_SENDER_ID` | (required) | Approved Pulseem sender: 3-11 letters/digits/space/`-`/`_`/`*`, or a 12-digit number |
| `PULSEEM_ALLOWED_COUNTRY_CODES` | `972` | Comma-separated country calling codes the adapter may send to |
| `PULSEEM_IS_ASYNC` | `true` | `true`: Pulseem answers as soon as it accepts the request, before its own recipient checks, so a number it later refuses is reported as accepted. `false`: wait for the per-recipient result, which may not arrive within the 2.5 s provider timeout (Pulseem still sends, so a retry can deliver two codes) |

API keys live only in Key Vault, one per channel:

| Secret | Channel | Notes |
| --- | --- | --- |
| `pulseem-api-key` | SMS | Setup creates a disabled placeholder; upload the real key as a new enabled version in the portal. |
| `pulseem-voice-api-key` | Voice (optional) | Only if you also enable the Entra **Voice** method. Create it in the portal (**Generate/Import**) with the API key of a Pulseem account that is configured on Pulseem's voice-conversion provider. The same sender name (`PULSEEM_SENDER_ID`) must be approved on that account too. |

A Pulseem account sends through one delivery provider. An account on the voice-conversion provider turns
the same SendSms text into a voice call, so voice needs its own account and key.

## Behaviour

- Microsoft Entra ID's message is sent as received (the OTP keeps its leading zeros), with one change:
  the word `Microsoft` is removed. In Pulseem's tests (December 2026), Entra's text
  (`Use verification code … for Microsoft authentication.`), sent from a sender other than Microsoft's,
  was not delivered to an Israeli mobile number; the same text without the word was delivered.
  - Only `Microsoft` or `MICROSOFT` standing as a word is removed, together with what would otherwise be
    left dangling next to it: one space, a possessive `'s`, a joining hyphen (`Microsoft-Konto`), a short
    Hebrew prefix (`ה-Microsoft`, `בMicrosoft`) and brackets or quotes left empty. Nothing else changes.
  - Lowercase `microsoft`, domains (`Microsoft.com`) and longer words (`Microsoft365`) are left alone.
  - If the removal would leave no letter or digit, or would lose the code, the original text is sent.
  - The BYOT contract ([docs/CONTRACT.md](docs/CONTRACT.md)) requires only a nonblank localized message
    containing the passcode. In an SMS the sender name (`PULSEEM_SENDER_ID`) tells users who sent the code.
  - Voice gets the same removal (see the voice bullet below).
- The phone number must be E.164 (`+...`). `+9720...` is normalised to `972...`. A 9-digit number
  starting with 5 is refused, because Pulseem would rewrite it to an Israeli mobile.
- `IsAutomaticUnsubscribeLink` is always `false`.
- Results: `SUCCESS` -> 200; `BLOCKED`, `KOSHER`, `MIRS`, `PALESTINIAN_AUTHORITY`, `CANCELLED` -> 422;
  everything else (including Pulseem's HTTP 200 with `status: "Error"`) -> failure.
- Voice requests use the same SendSms call, with the key in `pulseem-voice-api-key`. The word `Microsoft`
  is removed here too: in Pulseem's test, a voice request that kept the word failed the same way as SMS.
  The code is then read digit by digit and the message is repeated, as the Telesign and Infobip adapters
  do (`voiceMessage.js`). Without a
  usable voice key a voice request fails before anything is sent (502, `credential_unavailable`); SMS is
  unaffected. Both Entra policies (SMS and Voice) point at the same endpoint URL and application ID.
- Voice calls go to the same numbers as SMS (E.164, allowed country codes). Office phone extensions are
  not used.
- Evaluation mode never reads a key or calls Pulseem, so it cannot show whether the voice key works.
  Test voice with a controlled live call before you move voice traffic.

## Test

```powershell
cd javascript
node --test test/pulseem.test.js     # no install needed
npm install; npm test                # full suite
```

PowerShell setup tests need PowerShell 7: `pwsh -File setup/tests/Providers.Tests.ps1` (and the other `*.Tests.ps1`).

## Operational notes

- Pulseem does not deduplicate requests by `SendId`, so a timeout followed by a retry can send two codes.
- A number on the sub-account's removal list is blocked; use a dedicated sub-account for OTPs.
- The `eu` route uses the same `https://api.pulseem.com` endpoint as `global`. It lets tenants whose
  Microsoft Entra ID data is in the EU run setup; it makes no data-residency commitment.
