/* fs.js — لمه: ملء الشاشة في كل صفحة.
   A small button that puts the page on the whole screen (browser bars gone) and
   brings it back. It sits inside each page's own header where there is one, and
   floats in the corner on pages without a header. Esc always leaves fullscreen. */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var btn = null;
  var toastEl = null;
  var toastTimer = 0;
  var dimTimer = 0;
  var entering = false;

  var ICON_IN =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_OUT =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function fsElement() {
    return (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement ||
      null
    );
  }

  function supported() {
    return !!(
      root.requestFullscreen ||
      root.webkitRequestFullscreen ||
      root.mozRequestFullScreen ||
      root.msRequestFullscreen
    );
  }

  function enter() {
    if (entering) return;
    entering = true;
    var p = null;
    try {
      if (root.requestFullscreen) p = root.requestFullscreen({ navigationUI: "hide" });
      else if (root.webkitRequestFullscreen) p = root.webkitRequestFullscreen();
      else if (root.mozRequestFullScreen) p = root.mozRequestFullScreen();
      else if (root.msRequestFullscreen) p = root.msRequestFullscreen();
    } catch (e) {
      p = null;
    }
    if (p && typeof p.then === "function") {
      p.then(function () { entering = false; }, function () { entering = false; hint(); });
    } else {
      entering = false;
      if (!fsElement()) hint();
    }
  }

  function leave() {
    try {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
      else if (doc.msExitFullscreen) doc.msExitFullscreen();
    } catch (e) {}
  }

  function standalone() {
    var modes = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"];
    for (var i = 0; i < modes.length; i++) {
      try {
        if (window.matchMedia("(display-mode: " + modes[i] + ")").matches) return true;
      } catch (e) {}
    }
    return navigator.standalone === true;
  }

  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
  }

  /* a short line at the bottom of the screen, gone in a couple of seconds */
  function toast(text, ms) {
    if (!toastEl) {
      toastEl = doc.createElement("div");
      toastEl.className = "fs-toast";
      toastEl.setAttribute("role", "status");
      doc.body.appendChild(toastEl);
    }
    toastEl.classList.toggle("is-lifted", !!doc.querySelector(".lamh-install") && !root.classList.contains("fs-on"));
    toastEl.textContent = text;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl) toastEl.classList.remove("is-on");
    }, ms || 2600);
  }

  /* the browser cannot do it (iPhone Safari): point at the app instead */
  function hint() {
    if (isIOS() && !standalone()) {
      toast("سفاري مش بيدعم ملء الشاشة — من مشاركة ← إضافة إلى الشاشة الرئيسية، وافتح لمه من هناك", 5200);
    } else {
      toast("المتصفح ده مش راضي يدخل ملء الشاشة. جرّب تاني، أو اقفل الصفحة وافتحها من جديد.", 4200);
    }
  }

  /* explain how to get out once, then never again */
  function firstTime() {
    try {
      if (window.localStorage.getItem("lamh-fs-hint")) return false;
      window.localStorage.setItem("lamh-fs-hint", "1");
      return true;
    } catch (e) {
      return false;
    }
  }

  function paint() {
    if (!btn) return;
    var on = !!fsElement();
    btn.innerHTML = (on ? ICON_OUT : ICON_IN) + '<span class="fs-btn-txt">' + (on ? "عرض عادي" : "ملء الشاشة") + "</span>";
    btn.setAttribute("aria-label", on ? "رجوع للعرض العادي" : "ملء الشاشة");
    btn.setAttribute("title", on ? "رجوع للعرض العادي" : "ملء الشاشة");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("is-on", on);
    root.classList.toggle("fs-on", on);
  }

  function toggle() {
    if (fsElement()) {
      leave();
      return;
    }
    if (!supported()) {
      hint();
      return;
    }
    enter();
  }

  /* the button fades back so it is out of the way, and wakes on any touch */
  function wake() {
    if (!btn) return;
    btn.classList.add("is-live");
    clearTimeout(dimTimer);
    dimTimer = setTimeout(function () {
      if (btn) btn.classList.remove("is-live");
    }, 2600);
  }

  function build() {
    if (btn || !doc.body) return;

    var host = doc.querySelector(".zg-hud-right") || doc.querySelector(".on-top") || doc.querySelector(".ch-top");
    btn = doc.createElement("button");
    btn.type = "button";
    btn.id = "fsToggle";
    btn.className = "fs-btn " + (host ? "is-inline" : "is-float");
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      wake();
      toggle();
    });
    if (host) host.appendChild(btn);
    else doc.body.appendChild(btn);

    paint();

    ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange", "MSFullscreenChange"].forEach(function (name) {
      doc.addEventListener(name, function () {
        paint();
        if (fsElement() && firstTime()) {
          toast("ملء الشاشة. تقدر تخرج بالزر ده أو بزرار Esc", 2800);
        }
      });
    });

    doc.addEventListener("pointerdown", wake, { passive: true, capture: true });
    doc.addEventListener("touchstart", wake, { passive: true, capture: true });
    doc.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && fsElement()) {
        /* the browser handles Esc itself; this only keeps the label in step */
        setTimeout(paint, 60);
      }
    });

    /* a page that opens already fullscreen (installed app) shows the right label */
    paint();
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", build, { once: true });
  else build();
})();
