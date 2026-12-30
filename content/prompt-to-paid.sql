-- The Prompt to Paid guide page. Run once, after migration 0015. It is added as a DRAFT: only staff can see it.
-- Then in Admin > Courses > Prompt to Paid: upload the PDF under "Guide files", and set the status to Published.
-- Running it again changes nothing, so edits made in Admin are safe.
INSERT OR IGNORE INTO courses (slug, title, summary, description_md, cover, level, price_ngn, status, position, kind) VALUES (
'prompt-to-paid',
'Prompt to Paid: Your First AI Service in 14 Days',
'A 14-day plan to pick one AI-assisted service, make three samples, price it in naira and offer it to 20 people.',
'You keep hearing that people are making money with AI. But where do you actually start?

Prompt to Paid is a practical toolkit for Nigerian beginners who want to sell one small, useful service made with the help of AI. No coding. No expensive tools. A smartphone is enough for most of it.

## What you will do in 14 days

- **Choose one service** people around you already pay for: social media posts, flyers and graphics, CV makeovers, or product descriptions
- **Make three real samples** with free AI tools, step by step
- **Package your service** into Starter, Standard and Plus, with clear turnaround and revisions
- **Set fair prices in naira** with a simple three-check method
- **Put your offer in front of at least 20 real people** through WhatsApp, groups, Instagram and local businesses
- **Deliver well**, then ask for a testimonial and a referral

## What is inside

- A 63-page PDF
- 60 copy-and-paste prompts built on the STAND method
- 15 message templates
- 6 worksheets
- 14 daily mission cards
- A companion Google Doc for copying the prompts, filling in the worksheets and tracking your 14 days

## Our honest promise

Finish the 14 days and you will be properly open for business. We do not promise any income, or a client by a set date, because that depends on you and the people you reach. We do promise a clear plan, real tools and no hype.',
'https://academy.zionstand.com/assets/guide-prompt-to-paid.jpg', 'Beginner', 5000, 'draft', 0, 'guide');
