# Pulseem provider for Microsoft Entra ID BYOT (SMS)

This fork of [Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample](https://github.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample)
(base commit `51d5ac9a`) adds a Pulseem adapter so Microsoft Entra ID can send SMS one-time codes
through Pulseem's Direct Send API (`POST https://api.pulseem.com/api/v1/SmsApi/SendSms`, header `APIKEY`).

## What was added

| File | Purpose |
| --- | --- |
| `javascript/src/functions/providers/pulseem.js` | Adapter: SMS only, API-key authentication, asynchronous by default |
| `javascript/src/functions/providers/index.js` | Registers `pulseem` in `selectProvider` |
| `setup/providers/pulseem.json` | Provider profile read by `Setup-Epp.ps1` |
| `setup/providers/catalog.json` | Catalog entry `pulseem` |
| `javascript/test/pulseem.test.js` | Unit tests (no dependencies needed) |
| `javascript/test/sendotp.test.js` | Two end-to-end handler tests (need `npm install`) |
| `setup/tests/*.Tests.ps1` | Fixture lists updated for the fourth catalog entry |

## Settings (non-secret, set by setup)

| Setting | Default | Meaning |
| --- | --- | --- |
| `PULSEEM_SENDER_ID` | (required) | Approved Pulseem sender: 3-11 letters/digits/space/`-`/`_`/`*`, or a 12-digit number |
| `PULSEEM_ALLOWED_COUNTRY_CODES` | `972` | Comma-separated country calling codes the adapter may send to |
| `PULSEEM_IS_ASYNC` | `true` | `true`: Pulseem answers as soon as it accepts the request, before its own recipient checks, so a number it later refuses is reported as accepted. `false`: wait for the per-recipient result, which may not arrive within the 2.5 s provider timeout (Pulseem still sends, so a retry can deliver two codes) |

The API key lives only in the Key Vault secret `pulseem-api-key` (setup creates a disabled placeholder;
upload the real key as a new enabled version in the portal).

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
    containing the passcode. The sender name (`PULSEEM_SENDER_ID`) tells users who sent the code.
- The phone number must be E.164 (`+...`). `+9720...` is normalised to `972...`. A 9-digit number
  starting with 5 is refused, because Pulseem would rewrite it to an Israeli mobile.
- `IsAutomaticUnsubscribeLink` is always `false`.
- Results: `SUCCESS` -> 200; `BLOCKED`, `KOSHER`, `MIRS`, `PALESTINIAN_AUTHORITY`, `CANCELLED` -> 422;
  everything else (including Pulseem's HTTP 200 with `status: "Error"`) -> failure.
- Voice requests are refused (Pulseem has no voice OTP endpoint here). Do not enable the Voice policy.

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
