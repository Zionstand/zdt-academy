# AI helpers

Three optional features, all through one module (`src/ai.js`, the only file that imports the Anthropic SDK):

| Feature | Where | Model (var) | Sends to the AI |
|---|---|---|---|
| Practice feedback on assignments | Checkpoint page, after submitting | `AI_MODEL_FEEDBACK` (claude-opus-5-5) | Assignment brief, module rubric, the learner's written answer. Only after the learner ticks the consent box once (`users.ai_consent_at`). |
| Practice quiz per lesson | "Practice quiz" button on each lesson | `AI_MODEL_QUIZ` (claude-haiku-5-5) | The lesson title and text only. |
| Personal line in reminder emails | Morning cron (`next_lesson`, `comeback`, `ai7_reminder`) | `AI_MODEL_NUDGE` (claude-haiku-5-5) | Progress numbers, course and lesson titles. Never name or email. |

Feedback is advisory: it never changes `submissions.status`. Instructors see the notes the learner got on /admin/reviews. Practice quizzes never count toward quizzes passed or certificates.

## Guardrails
- Off until the secret is set: `npx wrangler secret put ANTHROPIC_API_KEY`. `AI_ENABLED: "0"` turns everything off; admins can pause on /admin/ai.
- Per learner per UTC day: `AI_USER_DAILY_FEEDBACK` (3), `AI_USER_DAILY_QUIZ` (5). Nudge lines: `AI_NUDGES_PER_RUN` (60) a morning, `AI_NUDGES: "0"` to stop them.
- Global cap: `AI_DAILY_USD` (3) and `AI_MONTHLY_USD` (40), counted from `ai_usage`. Each call books its worst-case cost first, so parallel calls cannot overshoot. Also set a spend limit in the Anthropic Console.
- Any failure, limit or cap: the learner sees a short message and the normal page; reminder emails go out without the line.
- Opus calls use server-side refusal fallbacks (`fallbacks: "default"`).
- Learner text is fenced in tags and the prompts tell the model to treat it as data.

## Before deploy
Apply migration `0011_ai.sql` (additive: `modules.rubric_md`, `users.ai_consent_at`, tables `ai_usage`, `ai_feedback`, `ai_practice`, `app_settings`) to the live D1 before the merge, as with earlier migrations.
