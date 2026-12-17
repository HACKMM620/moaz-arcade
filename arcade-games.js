/* arcade-games.js — wires the لمه games into the built landing page and adds celebrations. */
(function () {
  "use strict";
  var onlineReady = false;
  var canvas = null, ctx = null, particles = [], raf = 0;

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.id = "fx-confetti";
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
  }

  function sizeCanvas() {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function celebrate() {
    ensureCanvas();
    sizeCanvas();
    canvas.classList.add("is-on");
    var w = window.innerWidth, h = window.innerHeight;
    var colors = ["#37d0a0", "#8ef0c4", "#ffe08a", "#ffffff", "#4a9cff"];
    particles = [];
    for (var i = 0; i < 110; i++) {
      particles.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.5,
        y: h * 0.42 + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 9,
        vy: -Math.random() * 11 - 3,
        g: 0.32 + Math.random() * 0.2,
        size: 3 + Math.random() * 5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: colors[(Math.random() * colors.length) | 0],
        life: 1
      });
    }
    var ring = document.createElement("div");
    ring.className = "fx-ring";
    document.body.appendChild(ring);
    setTimeout(function () { ring.remove(); }, 800);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick() {
    var w = window.innerWidth, h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    var alive = 0;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (p.life <= 0) continue;
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.995;
      p.rot += p.vr;
      p.life -= 0.008;
      if (p.y > h + 40 || p.life <= 0) { p.life = 0; continue; }
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.6);
      ctx.restore();
    }
    if (alive > 0) {
      raf = requestAnimationFrame(tick);
    } else {
      raf = 0;
      ctx.clearRect(0, 0, w, h);
      if (canvas) canvas.classList.remove("is-on");
    }
  }

  window.addEventListener("resize", function () { if (canvas && canvas.classList.contains("is-on")) sizeCanvas(); });

  function unlockCard(card, href) {
    if (!card || card.dataset.fxHref === href) return;
    card.dataset.fxHref = href;
    card.disabled = false;
    card.removeAttribute("disabled");
    card.classList.remove("is-soon");
    card.classList.add("is-play");
    var badge = card.querySelector(".arc-badge");
    if (badge) {
      badge.textContent = "العب";
      badge.classList.add("is-live");
    }
    card.addEventListener("click", function (ev) {
      ev.preventDefault();
      location.href = href;
    });
  }

  function linkOnlineButton(btn) {
    if (!btn || btn.dataset.fxHref) return;
    btn.dataset.fxHref = "online.html";
    btn.classList.add("is-live");
    var badge = btn.querySelector(".arc-badge");
    if (badge) {
      badge.textContent = "افتح";
      badge.classList.remove("is-soon");
    }
    btn.addEventListener("click", function () { location.href = "online.html"; });
  }

  var NOTE_OFFLINE = "التلات ألعاب شغالة. اختار واحدة وابدأ، والشغل كله من غير نت.";
  var NOTE_HOME = "التلات ألعاب شغالة دلوقتي: ضربات الجزاء، شطرنج 3D، وشوتر الزومبي. والأونلاين كمان.";

  function apply() {
    var cards = document.querySelectorAll(".arc-card");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var name = card.querySelector("strong");
      var label = name ? name.textContent : "";
      if (label.indexOf("شطرنج") >= 0) unlockCard(card, "chess.html");
      else if (label.indexOf("شوتر") >= 0 || label.indexOf("زومبي") >= 0) unlockCard(card, "zombie.html");
    }
    var notes = document.querySelectorAll(".arc-note");
    for (var j = 0; j < notes.length; j++) {
      var t = notes[j].textContent || "";
      if (t.indexOf("لسه بيتبنوا") >= 0) notes[j].textContent = NOTE_OFFLINE;
      else if (t.indexOf("المرحلة الأولى شغالة") >= 0) notes[j].textContent = NOTE_HOME;
    }
    if (onlineReady) {
      var onlineBtns = document.querySelectorAll(".arc-online-btn");
      for (var k = 0; k < onlineBtns.length; k++) linkOnlineButton(onlineBtns[k]);
    }
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      apply();
    });
  }

  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (node.nodeType !== 1) continue;
        if (node.classList && node.classList.contains("pk-flash")) {
          var outcome = "";
          for (var c = 0; c < node.classList.length; c++) {
            if (node.classList[c].indexOf("pk-flash-") === 0) outcome = node.classList[c].slice(9);
          }
          if (outcome === "goal") {
            var label = node.querySelector(".pk-flash-text");
            var text = label ? label.textContent : "";
            if (text.indexOf("عليك") < 0) celebrate();
          }
        }
      }
    }
    schedule();
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("DOMContentLoaded", schedule);
  if (document.readyState !== "loading") schedule();

  fetch("online.html", { method: "HEAD" }).then(function (r) {
    onlineReady = !!r.ok;
    if (onlineReady) schedule();
  }).catch(function () {});
})();
