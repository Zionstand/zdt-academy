// Zionstand Academy: motion choreography. Zero dependencies, GPU-only properties, respects reduced motion.
(function () {
  "use strict";
  var d = document, h = d.documentElement;
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  // Scroll reveals: once, with a 60ms stagger among siblings.
  var els = d.querySelectorAll("[data-reveal]");
  if (h.classList.contains("motion") && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });
    els.forEach(function (el) {
      var p = el.parentElement, i = 0;
      if (p) { var sib = p.children; for (var k = 0; k < sib.length && sib[k] !== el; k++) if (sib[k].hasAttribute("data-reveal")) i++; }
      el.style.setProperty("--d", Math.min(i, 8) * 60 + "ms");
      io.observe(el);
    });
  } else els.forEach(function (el) { el.classList.add("in"); });
  if (still || !fine) return;
  // Pointer-following border light on obsidian plates.
  d.querySelectorAll(".glow").forEach(function (el) {
    el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); el.style.setProperty("--mx", e.clientX - r.left + "px"); el.style.setProperty("--my", e.clientY - r.top + "px"); });
  });
  // Specular tilt on the certificate specimen.
  d.querySelectorAll(".tilt").forEach(function (el) {
    var raf = 0;
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () { el.style.setProperty("--ry", (x - 0.5) * 10 + "deg"); el.style.setProperty("--rx", (0.5 - y) * 8 + "deg"); el.style.setProperty("--mx", x * 100 + "%"); el.style.setProperty("--my", y * 100 + "%"); });
    });
    el.addEventListener("pointerleave", function () { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
  });
  // Magnetic primary calls to action: a few pixels toward the pointer.
  d.querySelectorAll(".mag").forEach(function (el) {
    el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); el.style.transform = "translate3d(" + ((e.clientX - r.left - r.width / 2) * 0.12).toFixed(1) + "px," + ((e.clientY - r.top - r.height / 2) * 0.2).toFixed(1) + "px,0)"; });
    el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  });
})();
