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
})();
