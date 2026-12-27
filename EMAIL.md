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
| AI Literacy: welcome and 7-day plan | Enrolment in AI Literacy in 7 Days (replaces "Enrolled" for that course) | No |
| AI Literacy: reminder after a day away | 08:00 Lagos, about a day without study (replaces "Next lesson reminder" for that course, same limits) | Yes |
| AI Literacy: midway | Right after the learner completes their 3rd lesson, once | Yes |
| AI Literacy: finish-by reminder | 08:00 Lagos, once per unfinished learner, from 20 to 24 Jan 2027 | Yes |
| AI Literacy: completed | Certificate issued (replaces "Course completed" for that course): LinkedIn, free guide if finished by 24 Jan, next course | No |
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

## If emails land in spam

1. Open one of the emails in Gmail > three dots > **Show original**. SPF, DKIM and DMARC should all say PASS. If one does not, fix that first.
2. With Resend: resend.com > Domains > zionstand.com must show every record as verified. By default these are MX and TXT on `send`, and TXT on `resend._domainkey` (copy the values Resend shows).
3. There must be exactly one TXT record on `_dmarc`. Resend does not add it. Cloudflare Email Service adds `v=DMARC1; p=reject;` when there is none, which tells mail providers to refuse any zionstand.com email that is not correctly signed, including Zoho mail. While fixing records use `v=DMARC1; p=none; rua=mailto:<an inbox you read>`, and tighten it once everything passes.
4. Leave open and click tracking off in Resend for this domain.
5. Keep links in templates on zionstand.com, and avoid link shorteners.

Records in order do not guarantee the inbox: a new sender also needs steady volume and few spam reports. Google Postmaster Tools shows the domain's standing with Gmail.

## AI Literacy in 7 Days nudges (src/nudges.js)

The five "AI Literacy" emails above. Dates and the course live in `plan()` in `src/nudges.js` and can be changed from `wrangler.jsonc` vars without code: `NUDGE_COURSE_SLUG`, `NUDGE_FINISH_BY` (Lagos date, default 2027-01-24), `NUDGE_REMIND_FROM` (default 2027-01-20), `NUDGE_FREE_UNTIL` (copy only), `NUDGE_NEXT_SLUG` (default ai-for-everyday-work; until it is published the completion email links to /courses).

Learners who finish by the finish-by date get `/rewards/starter-guide`, which serves `rewards/ai-starter-guide.pdf` from the R2 bucket to them and to staff only. Upload the PDF on **Admin > Progress > Completion funnel**. That page also shows start rate, day 3 survival, finish rate, lesson-by-lesson drop-off, weekly cohorts and how many learners came back within 48 hours of each nudge.

## Daily limit (Resend free plan)

`MAIL_DAILY_CAP` (default "100" in wrangler.jsonc) is the provider's daily limit per UTC day. Cron reminders and Admin > Emails messages only use what is left after `MAIL_DAILY_RESERVE` (default "30"), which stays free for sign-ups, receipts, password resets and workshop registrations. Cron sends the finish-by email first, to learners closest to finishing; anything that does not fit waits for the next morning. Admin > Emails shows today's count. On a paid plan with no daily limit, set `MAIL_DAILY_CAP` to "0".
