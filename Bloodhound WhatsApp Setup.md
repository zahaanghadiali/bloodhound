# Bloodhound WhatsApp setup notes

Completed: 4 October 2026. Confirmed working by sending “Hi” from another WhatsApp number and receiving Bloodhound’s reply.

## What connects to what

A message arrives at the business number → Meta sends it to Bloodhound’s webhook → Bloodhound processes it → Bloodhound replies through Meta’s Cloud API.

There are two separate pieces: registering the number with Meta’s Cloud API, and configuring the application to use that registration. Linking a WhatsApp number to a Facebook Page or business portfolio does not by itself complete Cloud API registration.

## Our current setup

- Project folder: `/Users/zahaanghadiali/Desktop/bloodhound`
- Local environment file: `.env.local` inside that folder (ignored by Git)
- Website: https://bloodhound-orpin.vercel.app/
- Webhook: https://bloodhound-orpin.vercel.app/api/webhooks/whatsapp
- Vercel project: https://vercel.com/bloodhound1/bloodhound
- Meta app: Bloodhound, App ID `2174635646425126`
- Business portfolio: Pawsitive Space | Bloodhound, ID `853451050894437`
- Current WhatsApp Business Account ID: `1635280724646754`
- Business number: `+91 70212 94562`
- Current Phone Number ID: `1406958615824110`
- Integration system user: `bloodhound`, ID `61594815009754`

These IDs are different things. Use the **Phone Number ID**, not the actual telephone number, App ID, or WhatsApp Business Account ID, in `WHATSAPP_PHONE_NUMBER_ID`.

## The four environment variables

| Variable | Purpose / source |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | Authorizes the backend to use Meta’s API. Generated for the system user and Bloodhound app. |
| `WHATSAPP_PHONE_NUMBER_ID` | Identifies the registered sending number. Current value is `1406958615824110`. |
| `WHATSAPP_APP_SECRET` | From Meta app → App settings → Basic → App secret. Used to validate incoming webhook signatures. |
| `WHATSAPP_VERIFY_TOKEN` | A random value we created, shared between the app environment and Meta’s webhook setup. It is not the access token or the registration PIN. |

The secret values are deliberately not copied into this note. Keep them in `.env.local` and Vercel’s secret environment variables. Do not commit them to Git.

**Local changes do not update Vercel automatically.** Set the same four values in Vercel → Bloodhound → Environment Variables. We updated Production and Preview. Redeploy Production after changing them, because the existing deployment keeps its previous environment.

## How the number was set up

1. In Meta Developers, open Bloodhound → the “Connect on WhatsApp” use case → Basic setup → Step 2. Production setup. Labels may change over time.
2. The original number appeared as **Seema / WhatsApp Business App**, with old Phone Number ID `423913204145352`. It was not a working Cloud API registration. Do not reuse that old ID.
3. We chose to make 4562 a dedicated Bloodhound API number. The user signed into the Seema account in WhatsApp Business and deleted the account. This was an account deletion, not merely uninstalling the app. Account deletion is destructive; do not repeat it on a working account as routine troubleshooting. If keeping the phone app is important in a future setup, investigate Meta’s supported coexistence onboarding instead.
4. Meta initially still said the number was already registered. We waited three minutes for the deletion to take effect, then retried. Meta then accepted the number and sent an SMS.
5. The user entered the SMS code. This verified ownership of the number and produced the new Phone Number ID `1406958615824110` under the new Bloodhound WhatsApp account.
6. SMS verification alone was not enough. The number was **VERIFIED** but still **PENDING / Not registered**. A separate Cloud API registration step was required.

## Why the PIN step failed in the dashboard

The dashboard’s Register button asked for a six-digit PIN, then repeatedly displayed only “Registration failed. Please try again.” It gave no useful error code. We did not establish the underlying cause, and there was no evidence that the chosen PIN was wrong.

Read-only API checks showed:

- Account review status: `APPROVED`
- SMS verification: `VERIFIED`
- Number status: `PENDING`
- PIN enabled: `false`
- Display name status: `AVAILABLE_WITHOUT_REVIEW`

We also found and fixed a separate permissions problem: the integration system user was assigned to the old Seema account, not the newly created Bloodhound account. Mehek already had full access. Fixing the system-user assignment did not resolve the dashboard error by itself.

The successful workaround was a direct call to Meta’s official registration endpoint. A small local Python script read the access token and Phone Number ID from `.env.local`, prompted for the PIN twice using hidden input, and submitted one request:

```text
POST https://graph.facebook.com/v23.0/<PHONE_NUMBER_ID>/register
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json

{"messaging_product":"whatsapp","pin":"<YOUR_SIX_DIGIT_PIN>"}
```

Meta returned `{"success": true}`. A subsequent check confirmed **CONNECTED / VERIFIED / CLOUD_API**. API version v23.0 was used successfully during this setup; check Meta’s supported versions before repeating this procedure in the future.

The PIN is a registration/two-step-verification credential, not the SMS code. Save it securely; do not put it into chat, screenshots, source code, or this note. The assistant handed PIN entry and submission to the user because its browser-control rules require the user to handle new authentication credentials.

The Python file was only a one-time setup tool. Bloodhound does not import or run it. It is safe to remove after successful registration; no background process or ongoing service depends on it. You only need an equivalent registration request when onboarding or re-registering a number, not on every deployment.

## System user and API access

In Meta Business Settings → Users → System users, we created an Employee-level user named `bloodhound` (Meta rejected the longer names we first tried).

- Assigned the Bloodhound app with Develop app access.
- Assigned the current Bloodhound WhatsApp account with Phone numbers (view only) and Messages access.
- Generated a token for the Bloodhound app with `whatsapp_business_management` and `whatsapp_business_messaging` scopes.
- Selected Meta’s recommended **60-day expiry**, not a non-expiring token.

The token was generated on 3 October 2026, so plan to replace it before approximately **2 December 2026**; verify the exact expiry in Meta. Replace it both locally and in Vercel, then redeploy. No reminder or automatic token rotation was configured.

## Webhooks: two separate settings

1. **App callback configuration:** Set the callback URL to the webhook above and copy `WHATSAPP_VERIFY_TOKEN` into Meta’s Verify token field. Click Verify and save. The deployed server must already have the matching value.
2. **WhatsApp account subscription:** Subscribe the actual WhatsApp Business Account to the Bloodhound app. A saved callback URL alone does not mean the account is subscribed. We subscribed account `1635280724646754` to app `2174635646425126` and verified the association through the API. Ensure the app’s webhook fields include `messages` for real messaging.

Meta’s setup screen warned that unpublished apps only receive dashboard test webhooks. If delivery fails in a future setup, inspect the app’s publishing requirements. We did not explicitly publish the app during this session; the final live-message test nevertheless worked. Do not infer the current publication state from this note.

## Final deployment and checks

After registration, we updated `WHATSAPP_PHONE_NUMBER_ID` to the **new** ID locally and in Vercel, then redeployed Production. Keeping the old Seema ID would leave the app pointing to the wrong registration.

Checks performed:

- Access token could read the new number and account.
- Number returned `CONNECTED`, `VERIFIED`, and `CLOUD_API`.
- WhatsApp account’s subscribed-app list contained Bloodhound.
- Production webhook returned the requested challenge with HTTP 200 using the correct verify token.
- A POST with an invalid webhook signature returned HTTP 401.
- Vercel deployment reached Ready.
- The user sent “Hi” from another WhatsApp number and confirmed the reply worked.

## Troubleshooting next time

| Symptom | Check first |
| --- | --- |
| Number already registered | Determine which WhatsApp account/app/provider owns it. If an account was just deleted, allow Meta’s release window before retrying. Do not repeatedly delete or recreate accounts. |
| SMS verified but Not registered | Complete the separate Cloud API registration step. |
| Generic PIN registration error | Obtain the detailed API response; do not assume the PIN is wrong or repeatedly change it. A direct registration request worked here. |
| API says object unavailable / missing permissions | Check the token’s scopes and the system user’s assignment to the current WhatsApp account. An ID can change during onboarding. |
| Webhook verification fails | Check the public callback path, matching verify token, production environment, and whether a redeploy occurred. |
| Number connected but no incoming events | Check account subscription, `messages` field subscription, app publishing status, and Vercel runtime logs. |
| Incoming events arrive but replies fail | Check the current Phone Number ID, token expiry, Messages permission, and Meta’s API error in server logs. |
| Works locally but not on the website | Update Vercel environment variables and redeploy. |

For a normal test, send “Hi” to the business number from another WhatsApp account and inspect Vercel → Bloodhound → Logs if there is no reply. A successful webhook handshake alone does not prove a full message-and-reply exchange works.
