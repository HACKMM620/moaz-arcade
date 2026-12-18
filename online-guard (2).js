/* online-guard.js — kept for pages that still load it.
   The real retry path and the plain failure messages now live in online.js:
   it watches each connection attempt, retries it, and says what failed. This
   file used to put a message on screen after 12 seconds whether or not the
   attempt was still going, which made a slow-but-working connection look dead.
   It now does nothing unless online.js never loaded at all. */
(function () {
  "use strict";
  setInterval(function () {
    if (window.__online) return;
    var b = document.getElementById("banner");
    if (!b || !b.hidden) return;
    b.textContent = "الصفحة ما اشتغلتش صح. اعمل refresh، ولو المشكلة فضلت قوللي.";
    b.hidden = false;
  }, 5000);
})();
