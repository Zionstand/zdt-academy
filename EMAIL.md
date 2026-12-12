# Academy emails

The academy sends these emails. Admins can change the wording, turn any of them off, preview and send a test from **Admin > Emails**.

| Email | When | Learner can opt out |
|---|---|---|
| Welcome | Account created | No |
| Enrolled | Free enrolment or access granted | No |
| Payment received | Paystack payment confirmed | No |
| Next lesson reminder | 08:00 Lagos, after about a day without study. Max one a day, never twice for the same lesson | Yes |
| Come back reminder | 08:00 Lagos, once, after 7 days without study | Yes |
| Assignment reviewed | Instructor passes or sends back an assignment | No |
| Course completed | Certificate issued | No |
| Password reset | Learner uses "Forgot your password?" | No |
| Workshop registration | Someone registers on /workshop (confirmation with calendar button) | No |
| New workshop sign-up | Same moment, to the team inbox: `WORKSHOP_NOTIFY_TO` (comma list) or else `MAIL_REPLY_TO` | No |
| Message to learners | Admin sends it from Admin > Emails (max 500 per send) | Yes |

Every email is written to `email_log`. A dedupe key stops the same event sending twice.
Reminders carry a one-click unsubscribe link and `List-Unsubscribe` headers; learners can also switch them off on their account page.

## Turning email on (recommended: Cloudflare Email Service)

Cost: needs the Workers Paid plan (USD 5 a month). It includes 3,000 emails a month, then USD 0.35 per 1,000.

1. Cloudflare dashboard > Compute > Email Service > Email Sending > **Onboard Domain** > zionstand.com.
   It adds bounce MX, SPF and DKIM records on `cf-bounce.zionstand.com` and a DMARC record if there is none. Wait for them to verify.
2. In `wrangler.jsonc`, uncomment the `send_email` line.
3. Check `MAIL_FROM` in `wrangler.jsonc` (default `academy@zionstand.com`). Optional: `npx wrangler secret put MAIL_REPLY_TO` is not needed; add `"MAIL_REPLY_TO": "hello@zionstand.com"` to vars if replies should go to a real inbox.
4. Apply the migration and deploy:
   `npx wrangler d1 migrations apply zionstand-academy --remote` then `npx wrangler deploy`.
5. Admin > Emails should say "Sending through Cloudflare Email Service". Open any email and press **Send me a test**.

New Cloudflare sending accounts start with a low daily limit that rises with good sending history. If you hit it, emails fail with `E_DAILY_LIMIT_EXCEEDED` (shown in Recent emails); request an increase from Cloudflare.

## Alternative: Resend

Free plan: 3,000 a month but only 100 a day, which is too low once reminders run for more than about 100 learners. Pro is USD 20 a month for 50,000.

1. Add and verify zionstand.com at resend.com (it gives DNS records to add in Cloudflare).
2. `npx wrangler secret put RESEND_API_KEY`. Never paste the key in chat or commit it.
3. Leave `send_email` commented out. Deploy.

If both are set, Cloudflare Email Service is used.
