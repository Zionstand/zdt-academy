-- Paid guides (30 Dec 2026): a downloadable PDF sold on its own page, not a course. Additive only.
-- Apply remotely BEFORE merging the code that uses it. (0014 is taken by the AI helpers pull request.)
-- A guide is a row in courses, so orders, refunds, access and files work the same way. It has no modules or lessons.
ALTER TABLE courses ADD COLUMN kind TEXT NOT NULL DEFAULT 'course' CHECK (kind IN ('course','guide'));
