// Legal pages for the academy: terms of use, privacy notice and refund policy.
// Plain Markdown so wording can be changed without touching layout. Update UPDATED when the text changes.
import { renderMarkdown } from "../shared/markdown.js";
import { render } from "./ui.js";

const UPDATED = "December 2026";
const OWNER = "Zionstand Digital Technologies (\"Zionstand\", \"we\", \"us\")";

const TERMS = `# Terms of use

Last updated: ${UPDATED}

These terms apply when you use Zionstand Academy at academy.zionstand.com (the "Academy"). The Academy is run by ${OWNER}, Lagos, Nigeria. By creating an account or enrolling in a course you agree to these terms, our [privacy notice](/privacy) and our [refund policy](/refunds).

## Your account

- You must give your real name and an email address you control. Your name appears on your certificates.
- Keep your password private. You are responsible for activity on your account.
- One account is for one person. Do not share your login or course access.
- You must be at least 13 years old. If you are under 18, a parent or guardian should agree to these terms with you.

## Courses and access

- Free courses are free to everyone with an account.
- Paid courses open as soon as Paystack confirms your payment. Unless a course page says otherwise, access does not expire.
- Cohort start dates and weekly study plans are a suggested pace. All lessons in a course open when you enrol.
- We may update, reorder or improve lessons. If we ever retire a paid course you paid for, we will give you at least 30 days notice to finish it or download your certificate.

## Prices and payment

- Prices are in Nigerian naira (NGN) and are shown on each course page. Founding or promotional prices apply only until the date shown.
- Payments are processed by Paystack. We never see or store your full card details.
- Refunds follow our [refund policy](/refunds).

## Certificates and badges

- A certificate shows that you completed the course requirements on the Academy. It is not a government or university qualification.
- Each certificate has a public check number. Anyone with the number can confirm it is genuine.
- We may cancel a certificate or badge that was earned by cheating, for example by sharing accounts or submitting someone else's work.

## Acceptable use

Do not copy, resell, record or share course videos, text, quizzes or activities outside your own learning. Do not try to break, overload or get around the security of the Academy. Be respectful in anything you submit. We may suspend an account that breaks these rules, and refund any unused paid course where the law requires it.

## Course content and AI tools

Our lessons teach you to use third-party AI tools such as ChatGPT, Claude, Gemini and Meta AI. Those tools are run by other companies under their own terms and privacy policies. Always check AI output before you rely on it, and follow your employer's rules on what you may share. Course content is general education, not legal, financial, medical or professional advice.

## Our responsibility

We work hard to keep the Academy available and the content accurate, but we provide it "as is". To the extent the law allows, we are not liable for indirect or consequential losses, and our total liability to you is limited to the amount you paid us for the course concerned in the 12 months before the claim. Nothing in these terms limits rights you have under Nigerian consumer protection law that cannot be excluded.

## Changes and contact

We may update these terms. We will show the new date at the top of this page and tell learners by email about important changes. These terms are governed by the laws of the Federal Republic of Nigeria.

Questions: [info@zionstand.com](mailto:info@zionstand.com).
`;

const PRIVACY = `# Privacy notice

Last updated: ${UPDATED}

This notice explains how ${OWNER} uses personal data in Zionstand Academy. We process personal data in line with the Nigeria Data Protection Act 2023 (NDPA). Our wider [Zionstand privacy policy](https://zionstand.com/privacy/) also applies.

## What we collect

- **Account details:** your name, email address, your WhatsApp number if you give it, when you agreed to our terms and privacy notice, and a scrambled (hashed) version of your password. We never store your password itself.
- **Learning records:** courses you enrol in, lessons completed, quiz answers and scores, assignments you submit, AI practice feedback and practice quizzes you ask for, badges and certificates.
- **Course feedback:** your star rating, what helped you most, any comment you write, and whether you let us show that comment with your name.
- **Payment records:** the course, amount, date, status and Paystack reference for each payment. Paystack handles your card or bank details; we do not receive them.
- **Event and workshop sign-ups:** your name, email address and, if you give them, your WhatsApp number, role, the task you want help with, where you heard about us, and when you agreed to be contacted.
- **Email records:** which emails we sent you and whether they were delivered, and your reminder preference.
- **Files staff upload:** lesson images, worksheets and other course resources. Learners do not upload files to us.
- **Technical data:** your IP address for security and rate limiting, a login cookie that keeps you signed in, and a cookie that remembers for 7 days the last course page you opened before signing up, so we can enrol you in it. We do not use advertising or tracking cookies in the Academy.

## Why we use it

- To run your account, give you access to courses and track your progress (performance of our contract with you).
- To issue certificates and let others check them (contract, and your choice to share the check number).
- To improve our courses using your feedback (legitimate interest). We show a comment on a course page with your name only if you tick the box to allow it (consent). You can untick it on your certificate page at any time, and the comment comes down straight away.
- To take payment and keep financial records (contract and legal obligation).
- To send account emails such as receipts and password resets (contract), and lesson reminders and course news (legitimate interest; you can switch these off at any time on your [account page](/account) or from any reminder).
- To keep the Academy secure and prevent abuse (legitimate interest).

## Who we share it with

We use trusted service providers who process data for us under contract:

- **Cloudflare** hosts the Academy, its database (D1) and course files (R2 storage), and may send our emails (Cloudflare Email Service).
- **Resend** sends our emails.
- **Anthropic** (the company that makes the Claude AI) powers our optional AI practice tools. If you ask for AI practice feedback, your written assignment answer is sent to Anthropic with the course and module titles, the assignment brief and the instructor's marking guide, only after you tick the box agreeing to it. Practice quizzes send only the course title and the lesson title and text. To add a personal line to lesson reminders, we send your progress numbers (for example lessons done and your latest quiz score) and the course and lesson titles, never your name or email address. Anthropic does not use this data to train its models. AI feedback is practice only: an instructor reviews every assignment.
- **Paystack** processes payments.
- **YouTube** (Google) plays lesson videos. Videos load in privacy-enhanced mode, and YouTube's own privacy policy applies when you play one.
- **Zoom** runs our live workshops and online events. When you join, Zoom's own privacy policy applies.
- **WhatsApp** (Meta): if you give us your WhatsApp number at sign-up, we may use it to send event and class reminders.
- **Automation tools** (for example Make or Google Sheets): we may copy workshop sign-up details into these to organise reminders and follow-up.

Some of these providers store data outside Nigeria. Where they do, we rely on the safeguards allowed under the NDPA, such as contractual protections. We do not sell your personal data.

If you choose to make a public learner profile, your name, badges and certificates are visible to anyone with the link. You can turn it off on your badges page. If you share a certificate number, anyone with it can see your name, the course and the completion date.

## How long we keep it

We keep your account and learning records while your account is open, so you can return to your courses and certificates. Payment records are kept for at least 6 years for tax and accounting. If you ask us to delete your account, we delete or anonymise your data within 30 days, except records we must keep by law. Certificates already issued will no longer be checkable after deletion.

## Your rights

You can ask to see, correct, download or delete your personal data, object to or restrict how we use it, and withdraw consent where we rely on it. Email [privacy@zionstand.com](mailto:privacy@zionstand.com) and we will reply within 30 days. If you are not satisfied, you can complain to the Nigeria Data Protection Commission (NDPC).

## Children

The Academy is for learners aged 13 and over. Learners under 18 should use it with a parent or guardian's agreement.

## Contact

Data protection questions: [privacy@zionstand.com](mailto:privacy@zionstand.com). Everything else: [info@zionstand.com](mailto:info@zionstand.com).
`;

const REFUNDS = `# Refund policy

Last updated: ${UPDATED}

We want you to be happy with every course you pay for. This policy applies to paid courses bought on Zionstand Academy.

## When you can get a full refund

You can ask for a full refund if both of these are true:

1. You ask within **7 days** of paying, or within 7 days of the course start date for a cohort course, whichever is later.
2. You have completed **less than 30%** of the course lessons and have not received the course certificate.

Example: you pay for a founding cohort course on 20 January and the cohort starts on 1 February. You can ask for a refund until 8 February, as long as you have completed less than 30% of the lessons.

## When we cannot refund

- After the refund window above has passed.
- After you have completed 30% or more of the course, or received its certificate.
- When an account was suspended for breaking our [terms of use](/terms), except where the law requires a refund.

## Problems on our side

If you paid twice, were charged but did not get access, or a course was cancelled, we refund the affected amount in full, whatever the dates above.

## How to ask

Email [info@zionstand.com](mailto:info@zionstand.com) from the email address on your account, with your payment reference (it is on your receipt and on your [My payments](/orders) page). We reply within 2 business days. Approved refunds go back to the original payment method through Paystack and usually arrive within 5 to 10 business days, depending on your bank. When a refund is made, access to that course ends.
`;

const PAGES = {
  "/terms": ["Terms of use", TERMS, "The terms that apply when you use Zionstand Academy."],
  "/privacy": ["Privacy notice", PRIVACY, "How Zionstand Academy collects and uses personal data."],
  "/refunds": ["Refund policy", REFUNDS, "When and how you can get a refund for a paid course on Zionstand Academy."],
};

export const isLegal = (path) => Object.hasOwn(PAGES, path) || path === "/refund";

export function legalPage(ctx, path) {
  const [title, md, desc] = PAGES[path === "/refund" ? "/refunds" : path];
  const body = `<section class="section"><div class="wrap"><article class="prose legal">${renderMarkdown(md)}</article></div></section>`;
  return render({ ...ctx, title: `${title} | Zionstand Academy`, desc, body });
}
