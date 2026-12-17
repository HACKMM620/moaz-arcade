/* online-guard.js — honest status messages for لمه أونلاين when the peer link cannot open. */
(function () {
  "use strict";
  var started = Date.now();
  var warned = false;
  var MSG = "مش قادر يتم الاتصال بين الجهازين. سيرفر الغرف المجاني شغال، بس الاتصال المباشر بين المتصفحين ما نجحش — ده بيحصل على بعض شبكات الموبايل والواي فاي المقيّدة. جرّب شبكة تانية (واي فاي) أو خلي صاحبك يعمل الغرفة.";
  function banner(text) {
    var b = document.getElementById("banner");
    if (!b) return;
    b.textContent = text;
    b.hidden = false;
  }
  setInterval(function () {
    var a = window.__online && window.__online.app;
    if (!a || warned) return;
    if (a.conn && a.conn.open) return;
    if (!a.conn) return;
    if (Date.now() - started < 12000) return;
    warned = true;
    banner(MSG);
    var pill = document.getElementById("netPill");
    if (pill) { pill.textContent = "الاتصال ما تمّش"; pill.className = "on-pill is-bad"; }
  }, 1500);
})();
