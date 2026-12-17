/* motion.js — fades a page in on load and out before a link opens another page.
   Follows the device's reduced-motion setting. */
(function () {
  "use strict";
  var html = document.documentElement;
  var reduce = false;
  try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

  html.classList.add("m-in");
  // once the entrance has played, take the class off so nothing keeps animating
  var clearIn = setTimeout(function () { html.classList.remove("m-in"); }, 700);
  window.addEventListener("pageshow", function (ev) {
    clearTimeout(clearIn);
    if (ev.persisted) html.classList.remove("m-in", "m-out");
    else setTimeout(function () { html.classList.remove("m-in"); }, 700);
  });

  if (reduce) return;

  function sameSitePage(href) {
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin) return false;
      if (!/\.html?$/.test(u.pathname) && !/\/$/.test(u.pathname)) return false;
      return u.href.split("#")[0] !== location.href.split("#")[0];
    } catch (e) { return false; }
  }

  document.addEventListener("click", function (ev) {
    if (ev.defaultPrevented) return;
    if (ev.button !== undefined && ev.button > 0) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var t = ev.target;
    if (!t || !t.closest) return;
    var el = t.closest("a[href], .arc-card.is-play, .arc-online-btn.is-live");
    if (!el) return;
    var href = el.getAttribute("href") || el.getAttribute("data-fx-href");
    if (!href || !sameSitePage(href)) return;
    if (el.getAttribute("target") && el.getAttribute("target") !== "_self") return;
    ev.preventDefault();
    ev.stopPropagation();
    html.classList.add("m-out");
    setTimeout(function () { location.href = href; }, 165);
  }, true);
})();
