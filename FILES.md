# Files and images (R2)

Lesson images, lesson downloads, course resources and course covers are stored in the R2 bucket
`zionstand-academy-files` (binding `FILES`) and listed in the D1 table `files` (migration 0006).

## One-time setup (before merging the PR that adds this)

1. Cloudflare dashboard > R2 Object Storage > Create bucket. Name: `zionstand-academy-files`. Location: Automatic. Leave public access OFF (the academy serves files itself and checks who may download them).
2. Apply migration 0006 to the live database: dashboard > D1 > zionstand-academy > Console, paste `migrations/0006_files.sql`, run. It only adds the `files` table.
3. Merge. The academy redeploys with the bucket attached.

If the bucket is missing the deploy fails and the previous version keeps running, so nothing breaks for learners.
If the binding is ever removed, upload buttons show a notice and every other page works as before.

## How it works

- Admin > Courses > a lesson: "Insert image" uploads a picture and adds it to the lesson text. "Downloads for this lesson" attaches files.
- Admin > Courses > a course: cover upload and "Course resources" (files for the whole course).
- Who can download: "Learners on the course" (enrolled learners and staff) or "Anyone with the link". Images and covers are always viewable by link, because they appear inside lessons and on the catalogue.
- Files are served from `/files/<id>/<name>`. Limit 50 MB per file. Allowed: PDF, Word, Excel, PowerPoint, CSV, text, Markdown, ZIP, MP3, PNG, JPG, GIF, WebP. SVG and HTML are refused because they can carry scripts.
- Download counts show in the admin file lists.
