# Zionstand Academy (zdt-academy)

The academy LMS at https://academy.zionstand.com. One Cloudflare Worker.

| | |
|---|---|
| Worker | `zionstand-academy` |
| Database | D1 `zionstand-academy` (migrations in `migrations/`) |
| Entry | `src/worker.js` |
| Shared helpers | `shared/` (login, passwords, sessions, markdown, HTML escaping) |

This repo was split out of `Zionstand/zionstand-website` (where it lived in ``) on 12 Dec 2026, with its git history. The main site stays in that repo. `shared/` is a copy: a fix to login or markdown code there must be copied here too, and the reverse.

## What it does

Learners: sign up free, enrol in free courses, watch video and read text lessons, mark lessons complete, see progress. Staff at `/admin/`: create courses, modules and lessons, set price (0 is free), mark lessons as free previews, grant access to paid courses by email, create invite and password-reset links.

Checkpoints and progress (migration `0003_learning.sql`):
- **Quizzes and assignments.** Each module can have a checkpoint, edited from the course page (Checkpoint button on each module). Quizzes use a plain text format: `?` question, `-` wrong option, `*` correct option, `>` explanation. Learners can retake a quiz; the best score counts against the pass mark (default 70%). Assignments take a written answer and an optional https link.
- **Completion and certificates.** A course is complete when every lesson is marked done, every quiz is passed and every assignment is submitted. The certificate is issued automatically and has a public verification page at `/certificates/ZA-XXXXXXXXXX`, printable to PDF.
- **Admin.** **Progress** lists each course's learners, started and completed counts; open a course to see every learner's lessons, quiz scores, assignments, last activity and certificate, or download it as CSV. **Reviews** lists submitted assignments: mark passed, or send back with feedback (that holds the certificate until they resubmit).

Password resets are emailed (Forgot password) once email is set up (EMAIL.md). Admins can also create a one-time reset link for a learner. Email address verification is not built yet.

### Payments (Paystack)
Paid courses use Paystack's hosted checkout (card, bank transfer, USSD) in naira. Until the key below is added, paid courses show "Request access" and admins grant access by hand.

1. In Paystack, copy the **secret key** (start with the test key, `sk_test_...`).
2. In Cloudflare: Workers & Pages, `zionstand-academy`, Settings, Variables and Secrets, add a **Secret** named `PAYSTACK_SECRET_KEY`. Never put it in the repo or in chat.
3. In Paystack: Settings, API Keys & Webhooks, set the **Webhook URL** to `https://academy.zionstand.com/webhooks/paystack`.
4. Make a test purchase with a Paystack test card. The admin Overview shows **TEST mode** or **LIVE**; swap in the `sk_live_...` key to go live.

How it works: checkout creates an order (price taken from the database, in kobo), sends the buyer to Paystack, and access is granted only after the payment is verified with Paystack (on the return page) or by a signed webhook (HMAC-SHA512). The amount and currency must match the order. Granting access is atomic and safe to repeat. Orders are kept even if a course or student is deleted. Refunds are made in the Paystack dashboard; then use Remove access on the course page. The admin **Orders** tab lists every payment.

Local testing without Paystack: put `PAYSTACK_SECRET_KEY=sk_test_x` and `PAYSTACK_API=http://localhost:9999` in `.dev.vars` (git-ignored) and run a mock server on that port.

Video links: YouTube, Vimeo, Cloudflare Stream, or a direct `.mp4` link.

## Run locally
```bash
npm install
npx wrangler d1 migrations apply zionstand-academy --local
npx wrangler dev
```

## Deploy
Cloudflare Workers Builds deploys on every push to `main` (root directory empty, build command empty, deploy command `npx wrangler deploy`). By hand:
```bash
npm run migrate   # only when there is a new file in migrations/
npx wrangler deploy
```
Secrets (`PAYSTACK_SECRET_KEY`, `RESEND_API_KEY`) live in Cloudflare and are not touched by a deploy. Email setup is in `EMAIL.md`.

## Tests

`npm test` starts the worker locally (`wrangler dev --local` with a throwaway D1/R2 folder and a fake email API), seeds a few courses and runs `test/academy.test.mjs`: login cookie and CSRF, per-key rate limits, email opt-out and retries, certificate timing and quiz rounding, Paystack double delivery, admin roles, file rules (redirects, drafts, signatures, Range, R2 cleanup), public sign-up limits and leaks, flash messages, and bulk learner progress. It never touches Cloudflare. Takes about a minute.

## Design system (redesign v2)

- Styles and client scripts are static files in `public/assets/` (`tokens.css`, `base.css`, `editorial.css`, `motion.css`, `app.js`, `motion.js`), served by Workers Static Assets straight from the edge (`assets` in `wrangler.jsonc`, `run_worker_first` keeps every other path on the Worker). `public/_headers` caches `/assets/*` for a year.
- URLs carry `?v=<hash>`. After editing any asset run `npm run assets`; `npm run check` and `npm test` fail if the hash is stale.
- Server side: `src/design/layout.js` (head, header, drawer, footer), `src/design/components.js` (section heads, workbench, covers), `src/design/art.js` (procedural course covers per track, guilloche certificate, seal, diagrams). Launch dates and tracks live in `src/catalog.js`.
- Scripts stay nonce-only: every `<script>` (inline or external) carries the per-request nonce. Styles allow `'self'` plus the existing `'unsafe-inline'` (style attributes on admin pages).
- Every page works without JavaScript; `prefers-reduced-motion` turns all motion off.
- Look (16 Dec 2026, offsite concept): Manrope headlines, DM Sans text, warm paper `#f4f1ea`, ink `#151512`, red `#cf2634`, square corners. Home has six sections (photo hero, featured course, four directions, three step path, audience, red closing band).
- Photos: registered in `src/design/images.js` (name, widths, ratio, alt) and `scripts/images.json`. To add or replace one: add or replace `<name>.png` in the complete masters folder (every registered photo must have a master there; the current set is in the project files under `academy/website-images/source`), run `python3 scripts/build-images.py <folder>` (AVIF + WebP at every width, cropped to the ratio; stops if the master is too small), then `npm run assets`. Home slots are `PHOTOS` in `src/landing.js` (registry names; empty or unknown shows placeholder art). Current photos are AI-generated illustrative scenes: never present them as real learners, staff or events.

Preview locally:
```bash
npm install
npx wrangler d1 migrations apply zionstand-academy --local
npx wrangler dev        # http://localhost:8787
```
An empty local database shows the pages with no courses. To see them filled, load course content into the local DB (`npx wrangler d1 execute zionstand-academy --local --file <content.sql>`) and publish it in /admin.
