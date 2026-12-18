/* pwa.js — لمه: tells the page which device it is on, registers the service worker,
   and offers the "install as an app" button when the browser allows it.
   Loaded on every page with a build stamp. */
(function () {
  "use strict";

  var root = document.documentElement;

  /* ---- 1. phone, tablet or desktop ---------------------------------------
     A phone is short and narrow, a tablet is big enough to hold two columns,
     a desktop has a mouse. Decided from the box the page is drawn in and from
     the kind of pointer, then re-decided on resize and on rotation. */
  function deviceKind() {
    var w = window.innerWidth || 0;
    var h = window.innerHeight || 0;
    var min = Math.min(w, h);
    var max = Math.max(w, h);
    var coarse = false;
    try { coarse = window.matchMedia("(pointer: coarse)").matches; } catch (e) {}
    var touch = (navigator.maxTouchPoints || 0) > 0;
    if (coarse || (touch && min <= 900)) {
      if (min <= 600 && max <= 1024) return "phone";
      if (min <= 1100 && max <= 1440) return "tablet";
    }
    return "desktop";
  }

  var pending = 0;
  function apply() {
    pending = 0;
    var h = window.innerHeight || 0;
    root.setAttribute("data-device", deviceKind());
    root.setAttribute("data-orient", h >= (window.innerWidth || 0) ? "portrait" : "landscape");
    root.style.setProperty("--app-height", h + "px");
    root.style.setProperty("--vh", (h * 0.01) + "px");
  }
  apply();
  function queue() {
    if (pending) return;
    pending = window.requestAnimationFrame(apply);
  }
  window.addEventListener("resize", queue, { passive: true });
  window.addEventListener("orientationchange", queue, { passive: true });

  /* ---- 2. service worker -------------------------------------------------- */
  if ("serviceWorker" in navigator) {
    var register = function () {
      try {
        navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" })["catch"](function () {});
      } catch (e) {}
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }

  /* ---- 3. install as an app ----------------------------------------------- */
  var deferred = null;
  var pill = null;

  function standalone() {
    var modes = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"];
    for (var i = 0; i < modes.length; i++) {
      try { if (window.matchMedia("(display-mode: " + modes[i] + ")").matches) return true; } catch (e) {}
    }
    return navigator.standalone === true;
  }

  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
  }

  function drop() {
    if (pill && pill.parentNode) pill.parentNode.removeChild(pill);
    pill = null;
  }

  function show() {
    if (pill || standalone()) return;
    if (document.body.classList.contains("zg-body") || document.body.classList.contains("ch-body")) return;
    pill = document.createElement("button");
    pill.type = "button";
    pill.id = "lamhInstall";
    pill.className = "lamh-install";
    pill.setAttribute("aria-label", "تثبيت لمه كتطبيق");
    pill.innerHTML = '<span class="lamh-install-ico" aria-hidden="true">\u2913</span><span class="lamh-install-txt">ثبّت لمه كتطبيق</span>';
    pill.addEventListener("click", function () {
      var label = pill.querySelector(".lamh-install-txt");
      if (deferred) {
        var ev = deferred;
        deferred = null;
        ev.prompt();
        if (ev.userChoice && ev.userChoice.then) {
          ev.userChoice.then(function (res) {
            if (res && res.outcome === "accepted") drop();
            else if (label) label.textContent = "تثبيت لمه كتطبيق";
          });
        }
        return;
      }
      if (label) {
        label.textContent = "من مشاركة ← إضافة إلى الشاشة الرئيسية";
        pill.classList.add("is-hint");
      }
    });
    document.body.appendChild(pill);
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (document.body) show();
    else document.addEventListener("DOMContentLoaded", show, { once: true });
  });
  window.addEventListener("appinstalled", drop);

  document.addEventListener("DOMContentLoaded", function () {
    if (deferred) { show(); return; }
    /* iOS never fires beforeinstallprompt, so the pill carries the manual steps there */
    if (isIOS() && !standalone()) {
      show();
      var label = pill && pill.querySelector(".lamh-install-txt");
      if (label) label.textContent = "ثبّت لمه على الشاشة الرئيسية";
    }
  }, { once: true });
})();
