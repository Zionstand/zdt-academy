// Website photos: every registered image has AVIF + WebP at each width, sizes match the registry (so width/height
// attributes are true and nothing shifts), files stay small, and every image has alt text. No worker needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync } from "node:fs";
import { IMAGES, picture } from "../src/design/images.js";

const ROOT = new URL("..", import.meta.url).pathname;
const spec = JSON.parse(readFileSync(ROOT + "scripts/images.json", "utf8"));
const MAX_KB = 120;

// Width and height from a WebP header (VP8, VP8L or VP8X), enough to check the files without extra packages.
function webpSize(buf) {
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8X") return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (kind === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") { const b = buf.readUInt32LE(21); return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]; }
  throw new Error("not a webp");
}

test("images.json and IMAGES list the same photos, widths and ratios", () => {
  const names = Object.keys(spec).filter((k) => !k.startsWith("_"));
  assert.deepEqual(names.sort(), Object.keys(IMAGES).sort());
  for (const n of names) { assert.deepEqual(spec[n].w, IMAGES[n].w, n); assert.deepEqual(spec[n].ratio, IMAGES[n].ratio, n); }
});

test("every photo exists as AVIF and WebP, matches its ratio and stays small", () => {
  for (const [name, im] of Object.entries(IMAGES)) {
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab-case name");
    assert.ok(im.alt && im.alt.length > 20, `${name} has alt text`);
    for (const w of im.w) {
      for (const ext of ["avif", "webp"]) {
        const f = `${ROOT}public/assets/img/${name}-${w}.${ext}`;
        assert.ok(existsSync(f), f);
        assert.ok(statSync(f).size <= MAX_KB * 1024, `${f} is ${Math.round(statSync(f).size / 1024)} KB`);
      }
      const [fw, fh] = webpSize(readFileSync(`${ROOT}public/assets/img/${name}-${w}.webp`));
      assert.equal(fw, w, `${name}-${w} width`);
      assert.ok(Math.abs(fh - Math.round((w * im.ratio[1]) / im.ratio[0])) <= 1, `${name}-${w} height ${fh}`);
    }
  }
  assert.ok(existsSync(`${ROOT}public/assets/img/og-default.jpg`));
});

test("picture() sets dimensions, lazy loading and alt", () => {
  const lazy = picture("community-training-room");
  assert.match(lazy, /type="image\/avif"/);
  assert.match(lazy, /width="1200" height="896"/);
  assert.match(lazy, /loading="lazy"/);
  assert.match(lazy, /alt="Adults with laptops/);
  const hero = picture("academy-hero-evening-workspace", { eager: true, alt: "" });
  assert.match(hero, /fetchpriority="high"/);
  assert.doesNotMatch(hero, /loading=/);
  assert.match(hero, /alt=""/);
  assert.equal(picture("no-such-image"), "");
  for (const n of ["toString", "constructor", "__proto__", "", undefined]) assert.equal(picture(n), "");
});
