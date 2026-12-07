# Pulseem SMS and voice provider for Microsoft Entra ID (BYOT)

This repository is **Pulseem's provider fork** of Microsoft's open-source
[external phone provider sample](https://github.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample)
(Azure-Samples, MIT license), based on upstream commit `51d5ac9a`. It adds a Pulseem adapter so that
Microsoft Entra ID can send sign-in one-time codes by SMS (and optionally by voice call) through Pulseem, using Entra ID's
Bring Your Own Telephony (BYOT) option. Each organization deploys it as an Azure Function
in its own Azure subscription.

> **This is not a Microsoft product.** It is a Pulseem integration built on Microsoft's
> public sample. Microsoft does not endorse, certify or support it.

## Who it is for

Organizations that use Microsoft Entra ID and want it to send verification codes by SMS,
and optionally by voice call, through their Pulseem account.

## What it supports

| | |
| --- | --- |
| Channels | **SMS**, and optionally **voice call**. Voice needs a second Pulseem API key, from an account on Pulseem's voice-conversion provider (see [After setup](#install)). |
| Runtime | **JavaScript (Node.js) only.** The C# and Python folders and their releases contain no Pulseem adapter. |
| Destinations | Israel (`972`) only, by default. To allow other country calling codes, add them to the setup command (see [Install](#install)). |
| Routes | `global` and `eu`. Setup picks the route from your tenant. Both use the same Pulseem API endpoint, so the `eu` route is not a data-residency commitment. |
| Results | A success means Pulseem **accepted** the request, not that the SMS was delivered. See [PULSEEM.md](PULSEEM.md) for the asynchronous setting and retry behaviour. |

## Before you start

- A Pulseem account with an **API key** and an **approved sender name**. If you are
  missing either, contact [support@pulseem.com](mailto:support@pulseem.com).
- The [prerequisites](docs/Set%20up%20SMS%20and%20voice%20with%20your%20own%20telephony%20provider%20by%20using%20APIs%20-%20BYOT.md#prerequisites)
  and [required permissions](docs/Set%20up%20SMS%20and%20voice%20with%20your%20own%20telephony%20provider%20by%20using%20APIs%20-%20BYOT.md#required-permissions)
  in Microsoft's customer guide. Setup runs in Azure Cloud Shell (PowerShell) or
  PowerShell 7.

## Install

Current release: [`epp-packages-4-1-javascript`](https://github.com/Pulseem/pulseem-entra-byot/releases/tag/epp-packages-4-1-javascript),
built and tested from commit `052e93ce75f3e29db1a5ac2f5d20cc6f77e7a42d`.

```powershell
$repository = 'Pulseem/pulseem-entra-byot'
$revision   = '052e93ce75f3e29db1a5ac2f5d20cc6f77e7a42d'

Invoke-WebRequest `
    -Uri "https://raw.githubusercontent.com/$repository/$revision/setup/Setup-Epp.ps1" `
    -OutFile .\Setup-Epp.ps1

# Review the downloaded script before you run it.
.\Setup-Epp.ps1 -SourceRepository $repository -SourceRef $revision `
    -Provider pulseem -Language javascript `
    -PackageReleaseTag epp-packages-4-1-javascript
```

`-PackageReleaseTag` pins the install to that exact release. Setup checks the downloaded
package against the release's `SHA256SUMS.txt`, and asks for your approved Pulseem sender
name.

To send to countries other than Israel, add the allowed country calling codes to the
`.\Setup-Epp.ps1` command, for example
`-ProviderEnvironment @{ PULSEEM_ALLOWED_COUNTRY_CODES = '972,1,44' }`. The other Pulseem
settings and their defaults are listed in [PULSEEM.md](PULSEEM.md).

After setup:

1. In the Azure portal, open **Key Vault** > **Secrets** > `pulseem-api-key`. If the secret
   did not exist yet, setup created it as a disabled placeholder. Select **New Version**,
   paste your Pulseem API key, and make sure the new version is **enabled**.
2. Optional, for voice calls: in the same Key Vault select **Generate/Import**, name the secret
   `pulseem-voice-api-key`, and paste the API key of your Pulseem account that is configured for
   voice conversion. The same sender name must be approved on that account. Setup's closing message
   lists only `pulseem-api-key`; the voice key is this extra step. Skip it if you only use SMS.
3. Continue with Microsoft's customer guide:
   [evaluation, policy and testing](docs/Set%20up%20SMS%20and%20voice%20with%20your%20own%20telephony%20provider%20by%20using%20APIs%20-%20BYOT.md#step-4-update-the-authentication-method-policy).
   The SMS and Voice policies use the same endpoint URL and application ID. Enable the Voice policy
   only if you completed step 2, and test it with a live call before you move voice traffic.

Settings, behaviour and tests of the Pulseem adapter are described in [PULSEEM.md](PULSEEM.md).

## Support

- **Pulseem adapter, Pulseem account, API key, sender name or delivery:**
  [support@pulseem.com](mailto:support@pulseem.com)
- **Microsoft Entra ID or Azure configuration:** Microsoft support

Never include API keys, one-time codes, phone numbers, encrypted request bodies or raw
provider responses in an email, an issue or a pull request.

To report a security vulnerability, do not open a public issue. Follow Pulseem's
[security policy](https://github.com/Pulseem/.github/blob/main/SECURITY.md).

## About the rest of this page

Everything below this section is Microsoft's original README for the sample. It describes
the sample's built-in providers (Infobip, Soprano and Telesign), not Pulseem. Its Quick
start downloads setup from Microsoft's repository, which does not include the Pulseem
provider, and its "Get help" section refers to Microsoft's repository. **To install
Pulseem, use the [Install](#install) section above.**

---

# External phone provider Azure Functions sample

This external phone provider (EPP) sample connects Microsoft Entra ID to a phone provider for
SMS and voice one-time passwords (OTPs). It includes **Infobip, Soprano, and Telesign** adapters
that use **OAuth through managed identity federation**.

Guided setup deploys one regional endpoint with one provider. Choose JavaScript, C#, or Python;
JavaScript is the default.

## Quick start

**[Start onboarding: download and run the setup script](docs/GETTING-STARTED.md#2-download-and-run-the-setup-script)**

Guided setup creates your application registration, deploys the Azure resources, and configures
the endpoint. Check the [required access and tools](docs/GETTING-STARTED.md#1-get-ready) first,
then follow the download-and-run instructions. The guide continues with provider authorization,
testing, and activation.

## Features

- One [Send OTP API](docs/CONTRACT.md) for SMS, voice, and evaluation requests.
- Guided deployment with Azure Functions authentication (Easy Auth), Key Vault, and monitoring.
- Evaluation mode to check authentication and decryption without sending a message.

## Prerequisites

- A Microsoft Entra ID tenant and Azure subscription with the required
  [roles, tools, regional availability, and quota](setup/docs/README.md#prerequisites).
- A provider account with access to the intended channels and destinations. Check
  [Microsoft's telephony-provider guidance](https://learn.microsoft.com/entra/identity/authentication/concept-phone-providers)
  for current availability and onboarding requirements.
- A separate test environment and resource prefix. Guided setup creates the dedicated application
  registration for you.
- A budget for [Azure hosting and provider charges](docs/COST-CALCULATOR.md).

## Architecture

![Single-region architecture showing Easy Auth, SendOtp, the Key Vault encryption certificate, outbound OAuth identity, monitoring, and phone delivery](docs/images/single-region-architecture.png)

[Open the full-size diagram](docs/images/single-region-architecture.svg).

Easy Auth validates the Microsoft caller. The Function decrypts the request and, in live mode,
submits it to the configured provider. A successful response confirms **provider acceptance**;
confirm recipient delivery separately.

## Get started

Follow the **[deployment guide](docs/GETTING-STARTED.md)**:

1. [Prepare access, tools, and budget](docs/GETTING-STARTED.md#1-get-ready).
2. [Download and run the setup script](docs/GETTING-STARTED.md#2-download-and-run-the-setup-script).
3. [Authorize the provider and test](docs/GETTING-STARTED.md#3-connect-your-provider-and-test).
4. [Activate and hand over](docs/GETTING-STARTED.md#4-activate-and-hand-over).

## Documentation

| Task | Guide |
| --- | --- |
| Deploy or rerun setup | [Setup reference](setup/docs/README.md) |
| Configure provider access | [Configuration and validation](docs/ONBOARDING.md) |
| Understand settings and provider behavior | [Technical reference](TECHNICAL.md) |
| Resolve a problem | [Troubleshooting](setup/docs/Troubleshooting.md) |
| Monitor requests and failures | [Monitoring](docs/MONITORING.md) |
| Review the request and response | [Send OTP API](docs/CONTRACT.md) |
| Develop or extend the sample | [JavaScript](javascript/README.md), [C#](dotnet/README.md), [Python](python/README.md), or [Telephony provider guide (BYOT)](docs/Telephony%20provider%20guide-%20Bring%20Your%20Own%20Telephony%20%28BYOT%29.md) |

See the [documentation index](docs/README.md) for all guides.

### Advanced deployment guides

- [Multi-region resiliency](docs/MULTI-REGION-RESILIENCY.md).
- [Configure multiple phone providers](docs/MULTI-PROVIDER-IMPLEMENTATION.md).

## Get help

For provider access and account issues, use your provider's support channel. For Microsoft Entra ID
configuration, use Microsoft support. Report sample issues in
[GitHub Issues](https://github.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample/issues).

Keep credentials, phone numbers, OTPs, encrypted request bodies, and raw provider responses out
of issues and support requests.
