// Uploaded files (R2 binding FILES, table files): lesson images, lesson downloads, course resources, course covers.
// Images and covers are public by unguessable URL so they work inside lesson text and catalogue cards.
// Downloads are "enrolled" (learners on the course and staff) or "public" (anyone with the link).
import { esc, redirect, jsonResponse } from "../shared/html.js";
import * as A from "../shared/auth.js";
import { csrf } from "./ui.js";
import { enrolled, audit } from "./student.js";

export const MAX_BYTES = 50 * 1024 * 1024; // 50 MB; Workers accept request bodies up to 100 MB on Free and Pro
const IMAGE = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const DOC = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv", txt: "text/plain", md: "text/markdown", zip: "application/zip", mp3: "audio/mpeg", ...IMAGE,
};
export const ACCEPT_IMAGES = Object.keys(IMAGE).map((e) => "." + e).join(",");
export const ACCEPT_DOCS = Object.keys(DOC).map((e) => "." + e).join(",");

export const storageReady = (env) => !!(env.FILES && typeof env.FILES.put === "function");
const int = (v, d = 0) => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : d; };
const ext = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1] || "";
const cleanName = (name) => String(name || "file").replace(/[\\/]/g, "_").replace(/[^\w .()+-]/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || "file";
const urlName = (name) => encodeURIComponent(cleanName(name).replace(/ /g, "-"));
export const fileUrl = (f) => `/files/${f.id}/${urlName(f.name)}`;
export const humanSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : b >= 1024 ? Math.round(b / 1024) + " KB" : b + " B");
const label = (f) => esc(f.title || f.name);
const typeTag = (f) => (ext(f.name) || "file").toUpperCase();
// Only same-site paths (re-checked after URL normalization), with flash query params stripped.
const safeBack = (v) => {
  const b = String(v || "");
  if (!/^\/(?![/\\])[^\s]*$/.test(b)) return "/admin/courses";
  try {
    const u = new URL(b, "https://x.invalid");
    if (u.origin !== "https://x.invalid" || !/^\/(?![/\\])/.test(u.pathname)) return "/admin/courses";
    u.searchParams.delete("ok"); u.searchParams.delete("err");
    return u.pathname + u.search + u.hash;
  } catch { return "/admin/courses"; }
};
// First bytes of each allowed image and PDF, so a renamed file of another type is refused.
// Text types (csv, txt, md) have no signature and are served as plain text with nosniff.
const ZIP = [[0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06]], OLE = [[0xd0, 0xcf, 0x11, 0xe0]];
const MAGIC = {
  png: [[0x89, 0x50, 0x4e, 0x47]], jpg: [[0xff, 0xd8, 0xff]], jpeg: [[0xff, 0xd8, 0xff]], gif: [[0x47, 0x49, 0x46, 0x38]], webp: [[0x52, 0x49, 0x46, 0x46]],
  pdf: [[0x25, 0x50, 0x44, 0x46, 0x2d]], zip: ZIP, docx: ZIP, xlsx: ZIP, pptx: ZIP, doc: OLE, xls: OLE, ppt: OLE,
  mp3: [[0x49, 0x44, 0x33], [0xff, 0xfb], [0xff, 0xf3], [0xff, 0xf2], [0xff, 0xfa], [0xff, 0xe3]],
};
async function magicOk(file, e) {
  const sigs = MAGIC[e];
  if (!sigs) return true;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (e === "webp" && String.fromCharCode(...head.slice(8, 12)) !== "WEBP") return false;
  return sigs.some((sig) => sig.every((b, i) => head[i] === b));
}

// "bytes=0-1023", "bytes=500-" or "bytes=-200" against a known size. Null = serve the whole file.
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
  if (!m || !size || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") { const n = Math.min(Number(m[2]), size); start = size - n; end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start > end || start >= size) return { bad: true };
  return { offset: start, length: end - start + 1 };
}

// Remove the R2 objects of every file under a course, module or lesson. Call before the D1 delete,
// because the cascade removes the files rows and with them the keys.
export async function purgeFiles(env, where, id) {
  if (!storageReady(env)) return;
  const sql = { course: "SELECT r2_key FROM files WHERE course_id = ?", lesson: "SELECT r2_key FROM files WHERE lesson_id = ?", module: "SELECT f.r2_key FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE l.module_id = ?" }[where];
  const { results } = await env.DB.prepare(sql).bind(id).all();
  for (let i = 0; i < results.length; i += 1000) await env.FILES.delete(results.slice(i, i + 1000).map((r) => r.r2_key));
}

// ---------- serving ----------
export async function serveFile(env, ctx, id, request = null) {
  if (!storageReady(env)) return new Response("Not found", { status: 404 });
  const f = await env.DB.prepare("SELECT f.*, c.status AS course_status, c.kind AS course_kind FROM files f LEFT JOIN courses c ON c.id = f.course_id WHERE f.id = ?").bind(id).first();
  if (!f) return new Response("Not found", { status: 404 });
  const staff = ctx.session && (ctx.session.user.role === "admin" || ctx.session.user.role === "instructor");
  // Files of a draft course are for staff only, whatever their kind, until the course is published.
  if (!staff && f.course_id && f.course_status !== "published") return new Response("Not found", { status: 404 });
  const open = f.kind !== "download" || f.visibility === "public";
  if (!open && !staff) {
    if (!ctx.session) return redirect(`/login?next=${encodeURIComponent(ctx.path)}`);
    if (!f.course_id || f.course_status !== "published" || !(await enrolled(env, ctx.session, f.course_id))) return new Response("You do not have access to this file yet.", { status: 403, headers: { "content-type": "text/plain" } });
  }
  // Range requests (audio seeking on iOS Safari, resumed downloads) get 206 with just the asked-for bytes.
  const size = Number(f.size) || 0;
  const range = request ? parseRange(request.headers.get("range"), size) : null;
  if (range && range.bad) return new Response("Range not satisfiable", { status: 416, headers: { "content-range": `bytes */${size}`, "x-content-type-options": "nosniff" } });
  const obj = await env.FILES.get(f.r2_key, range ? { range: { offset: range.offset, length: range.length } } : undefined);
  if (!obj) return new Response("Not found", { status: 404 });
  if (f.kind === "download" && !staff) ctx.wait(env.DB.prepare("UPDATE files SET downloads = downloads + 1 WHERE id = ?").bind(f.id).run().catch(() => {}));
  // Guides are not refunded once downloaded, so keep a record of who downloaded one and when.
  // A download split into ranges is recorded once per person, so a resumed one does not add a row for every part.
  if (f.course_kind === "guide" && !open && !staff && (!request || request.method === "GET")) {
    const uid = ctx.session.user.id, detail = `${f.name} guide ${f.course_id}`.slice(0, 300);
    ctx.wait((async () => {
      if (range && (await env.DB.prepare("SELECT 1 FROM audit WHERE user_id = ? AND action = 'guide_downloaded' AND detail = ?").bind(uid, detail).first())) return;
      await audit(env, uid, "guide_downloaded", detail);
    })().catch(() => {}));
  }
  const pdf = f.content_type === "application/pdf", audio = f.content_type.startsWith("audio/");
  // Serve downloadable PDFs as attachments rather than inline on the primary session origin, preserving origin isolation.
  const inline = f.kind !== "download" || audio || f.content_type.startsWith("image/");
  const h = new Headers({
    "content-type": f.content_type,
    "content-length": String(range ? range.length : size || obj.size),
    "accept-ranges": "bytes",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${urlName(f.name)}`,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "cache-control": open ? "public, max-age=31536000, immutable" : "private, no-store",
  });
  // PDFs download as attachments with strict framing lock (no CSP sandbox, which breaks Chrome/Edge PDF viewers when opened);
  // everything else keeps the locked-down sandbox policy.
  h.set("content-security-policy", pdf ? "default-src 'none'; frame-ancestors 'none'" : "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'");
  if (range) h.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`);
  return new Response(request && request.method === "HEAD" ? null : obj.body, { status: range ? 206 : 200, headers: h });
}

// ---------- uploads (staff) ----------
// form fields: file, kind (image|download|cover), course_id, lesson_id?, visibility?, title?, back?
export async function upload(request, env, ctx, f) {
  const wantsJson = (request.headers.get("accept") || "").includes("application/json");
  const back = safeBack(f.get("back"));
  const fail = (msg) => (wantsJson ? jsonResponse({ error: msg }, 400) : redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(msg)}`));
  if (!storageReady(env)) return fail("File storage is not connected yet. Create the R2 bucket zionstand-academy-files (see FILES.md).");
  const file = f.get("file");
  if (!file || typeof file === "string" || !file.size) return fail("Choose a file first.");
  if (file.size > MAX_BYTES) return fail(`That file is ${humanSize(file.size)}. The limit is 50 MB. Put videos on YouTube instead.`);
  const kind = ["image", "download", "cover"].includes(f.get("kind")) ? f.get("kind") : "download";
  const e = ext(file.name), allowed = kind === "download" ? DOC : IMAGE;
  if (!allowed[e]) return fail(kind === "download" ? "That file type is not allowed. Use PDF, Word, Excel, PowerPoint, CSV, text, ZIP, MP3 or an image." : "Images must be PNG, JPG, GIF or WebP.");
  if (!(await magicOk(file, e))) return fail(`That file does not look like a real .${e} file. Export it again and retry.`);
  const courseId = int(f.get("course_id")), lessonId = int(f.get("lesson_id")) || null;
  const course = await env.DB.prepare("SELECT id FROM courses WHERE id = ?").bind(courseId).first();
  if (!course) return fail("Course not found.");
  if (lessonId && !(await env.DB.prepare("SELECT 1 FROM lessons WHERE id = ? AND course_id = ?").bind(lessonId, courseId).first())) return fail("Lesson not found.");
  const name = cleanName(file.name), type = allowed[e];
  const key = `c${courseId}/${lessonId ? "l" + lessonId + "/" : ""}${A.randomToken(18)}.${e}`;
  await env.FILES.put(key, file.stream(), { httpMetadata: { contentType: type } });
  const vis = kind === "download" && f.get("visibility") === "public" ? "public" : kind === "download" ? "enrolled" : "public";
  const pos = await env.DB.prepare("SELECT COALESCE(MAX(position),0)+1 AS p FROM files WHERE course_id = ? AND lesson_id IS ?").bind(courseId, lessonId).first();
  const r = await env.DB.prepare("INSERT INTO files (r2_key, name, content_type, size, kind, course_id, lesson_id, visibility, title, position, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(key, name, type, file.size, kind, courseId, lessonId, vis, String(f.get("title") || "").trim().slice(0, 160), pos.p, ctx.session.user.id).run();
  const row = { id: r.meta.last_row_id, name };
  if (kind === "cover") await env.DB.prepare("UPDATE courses SET cover = ?, updated_at = datetime('now') WHERE id = ?").bind(fileUrl(row), courseId).run();
  await audit(env, ctx.session.user.id, "file_uploaded", `${kind} ${name} course ${courseId}${lessonId ? " lesson " + lessonId : ""}`);
  if (wantsJson) return jsonResponse({ id: row.id, url: fileUrl(row), name, markdown: kind === "image" ? `![${name.replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "")}](${fileUrl(row)})` : `[${name}](${fileUrl(row)})` });
  return redirect(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(kind === "cover" ? "Cover uploaded." : "File uploaded.")}`);
}

export async function update(env, ctx, f) {
  const id = int(f.get("id")), back = safeBack(f.get("back"));
  const row = await env.DB.prepare("SELECT * FROM files WHERE id = ?").bind(id).first();
  if (!row) return redirect(`${back}?err=${encodeURIComponent("File not found.")}`);
  if (f.get("action") === "delete") {
    if (storageReady(env)) await env.FILES.delete(row.r2_key);
    await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
    if (row.kind === "cover") await env.DB.prepare("UPDATE courses SET cover = '' WHERE id = ? AND cover = ?").bind(row.course_id, fileUrl(row)).run();
    await audit(env, ctx.session.user.id, "file_deleted", row.name);
    return redirect(`${back}?ok=${encodeURIComponent("File removed.")}`);
  }
  const vis = f.get("visibility") === "public" ? "public" : "enrolled";
  await env.DB.prepare("UPDATE files SET visibility = ?, title = ?, position = ? WHERE id = ?").bind(vis, String(f.get("title") || "").trim().slice(0, 160), int(f.get("position"), row.position), id).run();
  return redirect(`${back}?ok=${encodeURIComponent("File saved.")}`);
}

// ---------- admin panels ----------
const notReady = `<div class="flash err" role="status">File storage is not connected yet, so uploads are off. Everything else works as before. Setup: FILES.md.</div>`;

function fileRows(session, rows, back) {
  if (!rows.length) return `<p class="muted small">No files yet.</p>`;
  return `<table><tr><th>File</th><th>Who can download</th><th>Downloads</th><th></th></tr>${rows.map((x) => `<tr><td><a href="${fileUrl(x)}" target="_blank" rel="noopener"><b>${label(x)}</b></a><div class="small muted">${typeTag(x)} &middot; ${humanSize(x.size)}${x.title ? " &middot; " + esc(x.name) : ""}</div></td>
<td><form method="post" action="/admin/files/update" class="row">${csrf(session)}<input type="hidden" name="id" value="${x.id}"><input type="hidden" name="back" value="${esc(back)}"><input type="hidden" name="position" value="${x.position}"><input type="text" name="title" value="${esc(x.title)}" placeholder="Label (optional)" aria-label="Label" style="width:180px"><select name="visibility" aria-label="Who can download" style="width:auto"><option value="enrolled"${x.visibility === "enrolled" ? " selected" : ""}>Learners on the course</option><option value="public"${x.visibility === "public" ? " selected" : ""}>Anyone with the link</option></select><button class="btn sec sm" type="submit">Save</button></form></td>
<td>${x.downloads}</td><td><form method="post" action="/admin/files/update" data-confirm="Remove ${esc(x.name)}? Learners will no longer be able to download it.">${csrf(session)}<input type="hidden" name="id" value="${x.id}"><input type="hidden" name="back" value="${esc(back)}"><input type="hidden" name="action" value="delete"><button class="btn bad sm" type="submit">Remove</button></form></td></tr>`).join("")}</table>`;
}

const uploadForm = (session, { courseId, lessonId, back, what }) => `<form method="post" action="/admin/files/upload" enctype="multipart/form-data" class="card row" style="margin:12px 0;gap:12px">${csrf(session)}<input type="hidden" name="kind" value="download"><input type="hidden" name="course_id" value="${courseId}">${lessonId ? `<input type="hidden" name="lesson_id" value="${lessonId}">` : ""}<input type="hidden" name="back" value="${esc(back)}">
<label style="margin:0;flex:1;min-width:220px">Add ${what}<input type="file" name="file" accept="${ACCEPT_DOCS}" required style="display:block;margin-top:6px;font-weight:400"></label>
<label style="margin:0">Label<input type="text" name="title" placeholder="e.g. Day 3 worksheet" style="margin-top:6px;width:200px"></label>
<label style="margin:0">Who can download<select name="visibility" style="margin-top:6px;width:auto"><option value="enrolled">Learners on the course</option><option value="public">Anyone with the link</option></select></label>
<button class="btn" type="submit" style="align-self:flex-end">Upload</button></form><p class="small muted">PDF, Word, Excel, PowerPoint, CSV, text, ZIP, MP3 or images, up to 50 MB each. Keep videos on YouTube.</p>`;

export async function lessonFilesPanel(env, ctx, lesson) {
  const back = `/admin/lessons/${lesson.id}`;
  if (!storageReady(env)) return `<h2 style="margin:36px 0 12px">Downloads for this lesson</h2>${notReady}`;
  const { results } = await env.DB.prepare("SELECT * FROM files WHERE lesson_id = ? AND kind = 'download' ORDER BY position, id").bind(lesson.id).all();
  const { results: imgs } = await env.DB.prepare("SELECT * FROM files WHERE lesson_id = ? AND kind = 'image' ORDER BY id DESC LIMIT 24").bind(lesson.id).all();
  return `<h2 style="margin:36px 0 6px">Downloads for this lesson</h2><p class="muted small">Learners see these in a Downloads box under the lesson.</p>${uploadForm(ctx.session, { courseId: lesson.course_id, lessonId: lesson.id, back, what: "a download" })}${fileRows(ctx.session, results, back)}
${imgs.length ? `<h3 style="margin:28px 0 10px">Images uploaded to this lesson</h3><div class="row" style="gap:12px">${imgs.map((x) => `<div style="width:150px"><img src="${fileUrl(x)}" alt="" style="width:150px;height:90px;object-fit:cover;border-radius:0;border:1px solid #d8d3c8"><div class="small muted" style="word-break:break-all">${esc(x.name)}</div><form method="post" action="/admin/files/update" data-confirm="Delete this image? Remove it from the lesson text too.">${csrf(ctx.session)}<input type="hidden" name="id" value="${x.id}"><input type="hidden" name="back" value="${back}"><input type="hidden" name="action" value="delete"><button class="btn bad sm" type="submit" style="margin-top:4px">Delete</button></form></div>`).join("")}</div>` : ""}`;
}

export async function courseFilesPanel(env, ctx, course) {
  const back = `/admin/courses/${course.id}`;
  if (!storageReady(env)) return `<h2 style="margin:36px 0 12px">Course resources</h2>${notReady}`;
  const { results } = await env.DB.prepare("SELECT * FROM files WHERE course_id = ? AND lesson_id IS NULL AND kind = 'download' ORDER BY position, id").bind(course.id).all();
  const guide = course.kind === "guide";
  const none = guide && !results.some((x) => x.visibility === "enrolled") ? `<div class="flash err" role="status">No file for buyers yet. Until you upload one, the page says "Available soon" and nobody can pay.</div>` : "";
  return `<h2 style="margin:36px 0 6px">${guide ? "Guide files" : "Course resources"}</h2><p class="muted small">${guide ? "What people get when they buy. Choose Learners on the course for the paid file. Anyone with the link makes it a free sample." : "Guides, toolkits and templates for the whole course. Shown on the course page."}</p>${none}${uploadForm(ctx.session, { courseId: course.id, back, what: "a resource" })}${fileRows(ctx.session, results, back)}`;
}

export function coverUpload(env, ctx, course) {
  if (!course.id) return "";
  if (!storageReady(env)) return `<p class="small muted" style="margin-top:6px">Cover upload turns on once file storage is connected.</p>`;
  return `<form method="post" action="/admin/files/upload" enctype="multipart/form-data" class="row" style="margin-top:8px">${csrf(ctx.session)}<input type="hidden" name="kind" value="cover"><input type="hidden" name="course_id" value="${course.id}"><input type="hidden" name="back" value="/admin/courses/${course.id}"><input type="file" name="file" accept="${ACCEPT_IMAGES}" required aria-label="Cover image file" style="flex:1;min-width:180px"><button class="btn sec sm" type="submit">Upload cover</button></form><p class="small muted">16:9 works best, for example 1600 x 900.</p>`;
}

// Script for the lesson editor: "Insert image" uploads to R2 and drops the Markdown at the cursor.
export const IMAGE_INSERT_JS = `(function(){var b=document.getElementById('img-btn'),i=document.getElementById('img-file'),md=document.getElementById('md'),st=document.getElementById('img-status');if(!b||!i||!md)return;b.addEventListener('click',function(){i.click()});i.addEventListener('change',function(){var file=i.files[0];if(!file)return;var fd=new FormData();fd.append('_csrf',b.dataset.csrf);fd.append('kind','image');fd.append('course_id',b.dataset.course);fd.append('lesson_id',b.dataset.lesson);fd.append('file',file);st.textContent='Uploading '+file.name+'...';fetch('/admin/files/upload',{method:'POST',body:fd,headers:{accept:'application/json'}}).then(function(r){return r.json()}).then(function(d){if(d.error){st.textContent=d.error;return}var s=md.selectionStart||md.value.length,t='\\n'+d.markdown+'\\n';md.value=md.value.slice(0,s)+t+md.value.slice(s);md.dispatchEvent(new Event('input'));st.textContent='Image added. Save the lesson to keep it.';i.value=''}).catch(function(){st.textContent='Upload failed. Check your connection and try again.'})})})();`;

export function imageButton(env, ctx, lesson) {
  if (!storageReady(env)) return "";
  return `<button type="button" class="btn sec sm" id="img-btn" data-csrf="${esc(ctx.session.csrf)}" data-course="${lesson.course_id}" data-lesson="${lesson.id}">Insert image</button><input type="file" id="img-file" accept="${ACCEPT_IMAGES}" hidden><span class="small muted" id="img-status" role="status"></span>`;
}

// ---------- learner side ----------
function downloadList(rows, unlocked) {
  return `<ul class="dl">${rows.map((x) => {
    const ok = unlocked || x.visibility === "public";
    return `<li><span class="dl-tag">${typeTag(x)}</span><span class="dl-name">${label(x)}<small>${humanSize(x.size)}</small></span>${ok ? `<a class="btn sm" href="${fileUrl(x)}" download>Download</a>` : `<span class="small muted">Enrol to download</span>`}</li>`;
  }).join("")}</ul>`;
}

export async function lessonDownloads(env, lessonId, unlocked) {
  if (!storageReady(env)) return "";
  const { results } = await env.DB.prepare("SELECT * FROM files WHERE lesson_id = ? AND kind = 'download' ORDER BY position, id").bind(lessonId).all();
  if (!results.length) return "";
  return `<section class="dlbox" aria-label="Downloads"><h2>Downloads</h2>${downloadList(results, unlocked)}</section>`;
}

export async function courseResources(env, courseId, unlocked) {
  if (!storageReady(env)) return "";
  const { results } = await env.DB.prepare("SELECT * FROM files WHERE course_id = ? AND lesson_id IS NULL AND kind = 'download' ORDER BY position, id").bind(courseId).all();
  if (!results.length) return "";
  return `<section class="dlbox" aria-label="Course resources"><h2>Course resources</h2>${downloadList(results, unlocked)}</section>`;
}
