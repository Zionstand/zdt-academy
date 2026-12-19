// Zionstand Academy: interface behaviour. Progressive enhancement only: every page works without this file.
(function () {
  "use strict";
  var d = document;
  // Mobile drawer: close on Escape, on link tap, and lock page scroll while open.
  var dr = d.querySelector(".drawer");
  if (dr) {
    var sync = function () { d.documentElement.style.overflow = dr.open ? "hidden" : ""; };
    dr.addEventListener("toggle", sync);
    d.addEventListener("keydown", function (e) { if (e.key === "Escape" && dr.open) { dr.open = false; dr.querySelector("summary").focus(); } });
    dr.addEventListener("click", function (e) { if (e.target.closest("a")) dr.open = false; });
    matchMedia("(min-width: 961px)").addEventListener("change", function (m) { if (m.matches) dr.open = false; });
  }
  // Header hairline appears once the page scrolls.
  var hd = d.querySelector(".hdr");
  if (hd) { var on = function () { hd.classList.toggle("is-scrolled", window.scrollY > 8); }; addEventListener("scroll", on, { passive: true }); on(); }
  // Catalogue: filter Free / Paid in place (the links still work as plain ?price= links without JS).
  var cat = d.querySelector("[data-catalog]"), bar = d.querySelector("[data-filterbar]");
  if (cat && bar) {
    bar.addEventListener("click", function (e) {
      var a = e.target.closest("[data-filter]");
      if (!a || cat.hasAttribute("data-server-filtered")) return;
      e.preventDefault();
      var v = a.getAttribute("data-filter");
      if (v === "all") cat.removeAttribute("data-show"); else cat.setAttribute("data-show", v);
      bar.querySelectorAll("[data-filter]").forEach(function (x) { if (x === a) x.setAttribute("aria-current", "true"); else x.removeAttribute("aria-current"); });
      cat.querySelectorAll(".trk").forEach(function (t) {
        var any = Array.prototype.some.call(t.querySelectorAll("[data-price]"), function (i) { return v === "all" || i.getAttribute("data-price") === v; });
        var em = t.querySelector(".trk-empty"); if (em) { em.hidden = any; em.textContent = "Nothing " + v + " in this track yet."; }
      });
      history.replaceState(null, "", v === "all" ? "/courses" : "/courses?price=" + v);
    });
  }
  // Lessons: a Copy button on every prompt (blockquote) and code block, so learners can paste it into their AI tool.
  if (navigator.clipboard) d.querySelectorAll(".lesson-prose blockquote, .lesson-prose pre").forEach(function (b) {
    var btn = d.createElement("button");
    btn.type = "button"; btn.className = "copy-btn"; btn.textContent = "Copy";
    btn.setAttribute("aria-label", b.tagName === "PRE" ? "Copy code" : "Copy prompt");
    btn.addEventListener("click", function () {
      // Read from a copy without the button, so no control text ("Copy", "Copied", "Press Ctrl+C") is ever copied.
      var c = b.cloneNode(true);
      c.querySelectorAll(".copy-btn").forEach(function (x) { x.remove(); });
      var t = b.tagName === "PRE" ? (c.querySelector("code") || c).textContent
        : Array.prototype.filter.call(c.querySelectorAll("p,li"), function (n) { return !(n.tagName === "P" && n.closest("li")) && !(n.tagName === "LI" && n.parentNode.closest("li")); })
            .map(function (n) { return (n.tagName === "LI" ? "- " : "") + n.textContent.trim(); }).join("\n\n") || c.textContent;
      t = t.trim();
      navigator.clipboard.writeText(t).then(function () { btn.textContent = "Copied"; btn.classList.add("is-done"); }, function () { btn.textContent = "Press Ctrl+C"; });
      setTimeout(function () { btn.textContent = "Copy"; btn.classList.remove("is-done"); }, 2000);
    });
    b.classList.add("has-copy"); b.appendChild(btn);
  });
  // Certificate: gentle tilt and sheen toward the pointer, on screen only, never under reduced motion.
  var cx = d.querySelector(".certx[data-tilt]");
  if (cx && matchMedia("(hover: hover) and (pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    cx.addEventListener("pointermove", function (e) {
      var r = cx.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cx.classList.add("is-live");
      cx.style.setProperty("--ry", ((x - .5) * 6).toFixed(2) + "deg");
      cx.style.setProperty("--rx", ((.5 - y) * 5).toFixed(2) + "deg");
      cx.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
      cx.style.setProperty("--my", (y * 100).toFixed(1) + "%");
      cx.style.setProperty("--sx", (100 - x * 100).toFixed(1) + "%");
    });
    cx.addEventListener("pointerleave", function () { cx.classList.remove("is-live"); ["--rx", "--ry"].forEach(function (k) { cx.style.removeProperty(k); }); });
    addEventListener("beforeprint", function () { cx.classList.remove("is-live"); ["--rx", "--ry"].forEach(function (k) { cx.style.removeProperty(k); }); });
  }
})();
