/* zombie.js — 3D raycasting zombie shooter for لمه */
(function () {
  "use strict";
  var BUILD = "2026.12.18-2145";
  // If this file was loaded by a stale copy of the page (no ?v= on the script
  // tag), the phone is holding an old build. Reload once onto a versioned URL
  // so the browser has to fetch the current files.
  (function guardStale() {
    try {
      var el = document.currentScript;
      var src = (el && el.getAttribute("src")) || "";
      var want = el && el.getAttribute("data-build");
      var stale = src.indexOf("?v=") === -1 || (!!want && want !== BUILD);
      if (!stale) return;
      var key = "zg-fresh-" + BUILD;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
      location.replace(location.pathname + "?v=" + BUILD + location.hash);
    } catch (e) {}
  })();

  var view = document.getElementById("view");
  var vctx = view.getContext("2d");
  var mini = document.getElementById("minimap");
  var mctx = mini.getContext("2d");
  var msgEl = document.getElementById("msg");
  var hpFill = document.getElementById("hpFill");
  var hpText = document.getElementById("hpText");
  var ammoText = document.getElementById("ammoText");
  var reserveText = document.getElementById("reserveText");
  var waveText = document.getElementById("waveText");
  var scoreText = document.getElementById("scoreText");
  var menu = document.getElementById("menu");
  var overMenu = document.getElementById("over");
  var overLine = document.getElementById("overLine");
  var cross = document.getElementById("cross");
  var useBtn = document.getElementById("useBtn");
  var rotateEl = document.getElementById("rotate");
  var rotateSkip = document.getElementById("rotateSkip");
  var reloadBtnEl = document.getElementById("reloadBtn");
  var reloadBusy = false;
  var aimHint = document.getElementById("aimHint");
  var hintShown = false;
  var zgEl = document.querySelector(".zg");

  var MAP_W = 64, MAP_H = 64;
  var map = new Uint8Array(MAP_W * MAP_H);
  var flow = new Int16Array(MAP_W * MAP_H);

  var AR = "٠١٢٣٤٥٦٧٨٩";
  function ar(n) { return String(Math.round(n)).replace(/[0-9]/g, function (d) { return AR[+d]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- sound: synthesised in the browser, no audio files ----------
  var SFX = (function () {
    var ctx = null, master = null, noiseBuf = null, on = true, lastAt = {};

    function init() {
      if (ctx) {
        if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} }
        return ctx;
      }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = on ? 0.62 : 0;
      master.connect(ctx.destination);
      var len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (ctx.state === "suspended" || ctx.state === "interrupted") { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }

    // iOS only starts audio from inside a real gesture, and only after a buffer
    // has actually been played. Everything that can be a first touch calls this.
    var primed = false;
    function unlock() {
      var c = init();
      if (!c) return null;
      if (c.state === "suspended" || c.state === "interrupted") {
        try { c.resume(); } catch (e) {}
      }
      if (!primed) {
        primed = true;
        try {
          var b = c.createBuffer(1, 1, c.sampleRate || 44100);
          var src = c.createBufferSource();
          src.buffer = b;
          src.connect(c.destination);
          src.start(0);
        } catch (e) {}
      }
      return c;
    }

    function ready() {
      if (!on || !ctx) return false;
      if (ctx.state !== "running") { try { ctx.resume(); } catch (e) {} return false; }
      return true;
    }

    function gate(key, ms) {
      if (!ctx) return false;
      var now = ctx.currentTime * 1000;
      if (lastAt[key] && now - lastAt[key] < ms) return false;
      lastAt[key] = now;
      return true;
    }

    function env(g, t0, a, d, peak) {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0004, peak), t0 + Math.max(0.004, a));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.02, a + d));
    }

    function nz(t0, dur, type, f0, f1, q, peak) {
      if (!ctx || !noiseBuf) return;
      if (!isFinite(t0) || !isFinite(dur) || !isFinite(f0)) return;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.playbackRate.value = 0.85 + Math.random() * 0.3;
      var bq = ctx.createBiquadFilter();
      bq.type = type;
      bq.Q.value = q;
      bq.frequency.setValueAtTime(Math.max(40, f0), t0);
      if (f1 && f1 !== f0) bq.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
      var g = ctx.createGain();
      env(g, t0, Math.min(0.01, dur * 0.25), dur, peak);
      src.connect(bq); bq.connect(g); g.connect(master);
      try { src.start(t0, Math.random() * 0.3, dur + 0.08); } catch (e) {}
    }

    function tn(t0, type, f0, f1, dur, peak) {
      if (!ctx) return;
      if (!isFinite(t0) || !isFinite(dur) || !isFinite(f0) || !isFinite(peak)) return;
      var o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, f0), t0);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      var g = ctx.createGain();
      env(g, t0, 0.006, dur, peak);
      o.connect(g); g.connect(master);
      try { o.start(t0); o.stop(t0 + dur + 0.08); } catch (e) {}
    }

    return {
      init: init,
      unlock: unlock,
      ready: ready,
      ctx: function () { return ctx; },
      master: function () { return master; },
      isOn: function () { return on; },
      toggle: function () {
        on = !on;
        if (on) init();
        if (master) master.gain.value = on ? 0.62 : 0;
        if (on) tn(ctx ? ctx.currentTime : 0, "triangle", 720, 720, 0.08, 0.1);
        return on;
      },
      resume: function () { if (ctx && ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} } },
      shot: function (kind) {
        if (!ready()) return;
        var t = ctx.currentTime;
        if (kind === "shotgun") {
          nz(t, 0.2, "lowpass", 2400, 220, 0.9, 0.6);
          nz(t, 0.34, "bandpass", 700, 160, 0.7, 0.28);
          tn(t, "sine", 150, 42, 0.26, 0.48);
          tn(t + 0.01, "square", 92, 40, 0.16, 0.14);
        } else if (kind === "rifle") {
          nz(t, 0.075, "bandpass", 3000, 900, 1.1, 0.48);
          nz(t, 0.16, "lowpass", 1500, 300, 0.7, 0.15);
          tn(t, "sine", 230, 80, 0.1, 0.28);
        } else {
          nz(t, 0.07, "bandpass", 2100, 620, 1.2, 0.42);
          nz(t, 0.19, "lowpass", 1100, 260, 0.7, 0.13);
          tn(t, "sine", 200, 68, 0.13, 0.32);
        }
      },
      dry: function () {
        if (!ready() || !gate("dry", 90)) return;
        var t = ctx.currentTime;
        tn(t, "square", 1200, 260, 0.045, 0.1);
        nz(t, 0.035, "highpass", 2600, 2600, 1, 0.1);
      },
      reloadOut: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.05, "bandpass", 1800, 900, 2.4, 0.22);
        tn(t, "triangle", 420, 240, 0.06, 0.11);
      },
      reloadIn: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.055, "bandpass", 2400, 1300, 2.2, 0.24);
        tn(t, "triangle", 560, 320, 0.07, 0.12);
        nz(t + 0.09, 0.05, "bandpass", 3200, 2000, 3, 0.18);
      },
      rack: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.07, "bandpass", 1500, 700, 2, 0.24);
        nz(t + 0.11, 0.06, "bandpass", 2600, 1400, 2.6, 0.26);
        tn(t + 0.11, "triangle", 700, 380, 0.07, 0.1);
      },
      hit: function () {
        if (!ready() || !gate("hit", 45)) return;
        var t = ctx.currentTime;
        nz(t, 0.08, "lowpass", 1400, 340, 0.8, 0.28);
        tn(t, "sine", 150, 62, 0.09, 0.15);
      },
      kill: function () {
        if (!ready() || !gate("kill", 70)) return;
        var t = ctx.currentTime;
        nz(t, 0.2, "lowpass", 700, 180, 0.7, 0.38);
        tn(t, "sine", 110, 38, 0.22, 0.28);
        nz(t + 0.05, 0.14, "bandpass", 900, 380, 1.2, 0.15);
      },
      hurt: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.22, "lowpass", 520, 160, 0.7, 0.4);
        tn(t, "sine", 90, 42, 0.26, 0.3);
      },
      bite: function () {
        if (!ready() || !gate("bite", 120)) return;
        var t = ctx.currentTime;
        nz(t, 0.1, "bandpass", 820, 300, 1.6, 0.26);
        tn(t, "sawtooth", 180, 90, 0.12, 0.12);
      },
      groan: function (vol) {
        if (!ready() || !gate("groan", 430)) return;
        var t = ctx.currentTime;
        var o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(72 + Math.random() * 26, t);
        o.frequency.linearRampToValueAtTime(52 + Math.random() * 18, t + 0.55);
        var lfo = ctx.createOscillator();
        lfo.frequency.value = 5 + Math.random() * 3;
        var lg = ctx.createGain();
        lg.gain.value = 8;
        lfo.connect(lg); lg.connect(o.frequency);
        var bq = ctx.createBiquadFilter();
        bq.type = "lowpass";
        bq.Q.value = 6;
        bq.frequency.setValueAtTime(420, t);
        bq.frequency.linearRampToValueAtTime(240, t + 0.6);
        var g = ctx.createGain();
        env(g, t, 0.09, 0.55, clamp(vol, 0.02, 0.3));
        o.connect(bq); bq.connect(g); g.connect(master);
        try { o.start(t); lfo.start(t); o.stop(t + 0.72); lfo.stop(t + 0.72); } catch (e) {}
      },
      step: function () {
        if (!ready() || !gate("step", 210)) return;
        var t = ctx.currentTime;
        nz(t, 0.07, "lowpass", 420, 200, 0.6, 0.08);
      },
      shell: function () {
        if (!ready() || !gate("shell", 40)) return;
        var t = ctx.currentTime;
        tn(t, "triangle", 2300 + Math.random() * 900, 1500, 0.07, 0.05);
      },
      heart: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        tn(t, "sine", 62, 44, 0.16, 0.15);
        tn(t + 0.19, "sine", 56, 40, 0.2, 0.1);
      },
      pickup: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        tn(t, "triangle", 660, 660, 0.09, 0.13);
        tn(t + 0.09, "triangle", 990, 990, 0.12, 0.12);
      },
      crate: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.12, "bandpass", 900, 400, 1.4, 0.24);
        tn(t + 0.06, "triangle", 300, 180, 0.12, 0.11);
      },
      wave: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        tn(t, "sawtooth", 110, 118, 0.9, 0.12);
        tn(t, "sawtooth", 164, 176, 0.9, 0.08);
        tn(t, "sine", 55, 50, 1.1, 0.18);
      },
      over: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        tn(t, "sawtooth", 240, 48, 1.3, 0.18);
        tn(t + 0.1, "sine", 120, 34, 1.2, 0.22);
      },
      click: function () {
        if (!ready()) return;
        var t = ctx.currentTime;
        nz(t, 0.04, "bandpass", 2200, 1200, 2, 0.14);
      }
    };
  })();


  // ---------- textures ----------
  function makeTexture(kind) {
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var g = c.getContext("2d");
    var i, j;
    if (kind === 1) { // brick
      g.fillStyle = "#6d4a3c"; g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#7f5946";
      for (j = 0; j < 8; j++) {
        for (i = 0; i < 4; i++) {
          var off = (j % 2) * 8;
          g.fillRect(i * 16 + off, j * 8, 15, 7);
        }
      }
      g.fillStyle = "rgba(0,0,0,.18)";
      for (j = 0; j < 8; j++) g.fillRect(0, j * 8 + 7, 64, 1);
    } else if (kind === 2) { // concrete
      g.fillStyle = "#4b5666"; g.fillRect(0, 0, 64, 64);
      for (i = 0; i < 260; i++) {
        g.fillStyle = i % 3 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.12)";
        g.fillRect(Math.random() * 64 | 0, Math.random() * 64 | 0, 2, 2);
      }
      g.strokeStyle = "rgba(0,0,0,.22)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, 32); g.lineTo(64, 32); g.moveTo(32, 0); g.lineTo(32, 64); g.stroke();
    } else if (kind === 3) { // wood crate
      g.fillStyle = "#7a5a34"; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "#5a3f22"; g.lineWidth = 3;
      for (j = 0; j < 4; j++) { g.beginPath(); g.moveTo(0, j * 16 + 8); g.lineTo(64, j * 16 + 8); g.stroke(); }
      g.strokeStyle = "#8e6a3f"; g.lineWidth = 2;
      g.strokeRect(2, 2, 60, 60);
    } else { // metal fence / panel
      g.fillStyle = "#39424f"; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 2;
      for (i = 0; i < 64; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); }
      g.fillStyle = "rgba(0,0,0,.25)";
      g.fillRect(0, 0, 64, 4); g.fillRect(0, 60, 64, 4);
    }
    return c;
  }
  var TEX = { 1: makeTexture(1), 2: makeTexture(2), 3: makeTexture(3), 4: makeTexture(4) };

  var GRASS_SIZE = 128;
  function makeGrass() {
    var c = document.createElement("canvas");
    c.width = GRASS_SIZE; c.height = GRASS_SIZE;
    var g = c.getContext("2d");
    g.fillStyle = "#416f34"; g.fillRect(0, 0, GRASS_SIZE, GRASS_SIZE);
    var rnd = mulberry32(4242);
    var i, x, y, v;
    for (i = 0; i < 4200; i++) {
      x = rnd() * GRASS_SIZE; y = rnd() * GRASS_SIZE; v = rnd();
      g.strokeStyle = v < 0.3 ? "rgba(116,172,78,.85)" : v < 0.62 ? "rgba(52,99,44,.85)" : "rgba(150,196,104,.5)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 3, y - 2 - rnd() * 3.4);
      g.stroke();
    }
    for (i = 0; i < 500; i++) {
      g.fillStyle = i % 3 ? "rgba(24,46,20,.3)" : "rgba(168,198,116,.22)";
      g.fillRect(rnd() * GRASS_SIZE, rnd() * GRASS_SIZE, 1.6, 1.6);
    }
    return c;
  }
  var GRASS = makeGrass();
  var GRASS_PX = (function () {
    return GRASS.getContext("2d").getImageData(0, 0, GRASS_SIZE, GRASS_SIZE).data;
  })();

  function makeCrate(open) {
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var g = c.getContext("2d");
    if (!open) {
      g.fillStyle = "#7d5b33"; g.fillRect(7, 18, 50, 42);
      g.fillStyle = "#926c3d"; g.fillRect(7, 18, 50, 7);
      g.strokeStyle = "#523719"; g.lineWidth = 3;
      g.strokeRect(7.5, 18.5, 49, 41);
      g.beginPath(); g.moveTo(7, 31); g.lineTo(57, 31); g.moveTo(7, 47); g.lineTo(57, 47); g.stroke();
      g.strokeStyle = "#a8824d"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(15, 20); g.lineTo(15, 58); g.moveTo(49, 20); g.lineTo(49, 58); g.stroke();
      g.fillStyle = "#d8b03a"; g.fillRect(29, 27, 7, 6);
    } else {
      g.fillStyle = "#6b4c2a"; g.fillRect(7, 28, 50, 32);
      g.fillStyle = "#241a10"; g.fillRect(11, 28, 42, 9);
      var gr = g.createRadialGradient(32, 31, 2, 32, 31, 26);
      gr.addColorStop(0, "rgba(255,236,160,.95)");
      gr.addColorStop(1, "rgba(255,200,90,0)");
      g.fillStyle = gr; g.fillRect(6, 14, 52, 26);
      g.strokeStyle = "#523719"; g.lineWidth = 3; g.strokeRect(7.5, 28.5, 49, 31);
      g.fillStyle = "#8f6a3c";
      g.beginPath(); g.moveTo(6, 28); g.lineTo(58, 28); g.lineTo(51, 10); g.lineTo(13, 10); g.closePath(); g.fill();
      g.strokeStyle = "#523719"; g.lineWidth = 2; g.stroke();
    }
    return c;
  }
  var CRATE_SPR = { closed: makeCrate(0), open: makeCrate(1) };

  // ---------- sprites ----------
  function makeZombie(kind, frame) {
    var c = document.createElement("canvas");
    c.width = 56; c.height = 80;
    var g = c.getContext("2d");
    var atk = frame === 4;
    var sw = frame === 0 ? 4 : frame === 1 ? 0 : frame === 2 ? -4 : 0;
    var bob = frame === 0 || frame === 2 ? 0 : 1.6;
    var skin = kind === "brute" ? "#6e8f55" : kind === "runner" ? "#a3c67c" : "#82a869";
    var skinDark = kind === "brute" ? "#4e6a3c" : kind === "runner" ? "#7a9a58" : "#5d7c48";
    var cloth = kind === "brute" ? "#2a2230" : kind === "runner" ? "#3c2b20" : "#242c36";
    var wide = kind === "brute" ? 1.22 : 1;
    var y = bob;

    // legs
    g.fillStyle = "#1b2028";
    g.fillRect(20 - sw, 52 + y, 7, 26 - bob);
    g.fillRect(29 + sw, 52 + y, 7, 26 - bob);
    g.fillStyle = "#2a3340";
    g.fillRect(20 - sw, 52 + y, 7, 5);
    g.fillRect(29 + sw, 52 + y, 7, 5);
    // shoes
    g.fillStyle = "#12171d";
    g.fillRect(18 - sw, 74, 11, 5);
    g.fillRect(28 + sw, 74, 11, 5);

    // torso
    g.fillStyle = cloth;
    g.beginPath();
    g.moveTo(14, 26 + y);
    g.lineTo(42, 26 + y);
    g.lineTo(40, 56 + y); g.lineTo(16, 56 + y);
    g.closePath();
    g.fill();
    // torn shirt detail
    g.fillStyle = "rgba(255,255,255,.05)";
    g.fillRect(18, 30 + y, 20, 4);
    g.fillStyle = skinDark;
    g.beginPath();
    g.moveTo(30, 34 + y); g.lineTo(40, 38 + y); g.lineTo(38, 50 + y); g.lineTo(31, 44 + y);
    g.closePath();
    g.fill();

    // arms reaching out (attack: lifted and closer together)
    var armY = atk ? 20 + y : 30 + y;
    var spread = atk ? 2 : 0;
    g.fillStyle = skin;
    g.fillRect(2 - spread, armY + sw, 16, 8);
    g.fillRect(38 + spread, armY - sw, 16, 8);
    g.fillStyle = skinDark;
    g.fillRect(2 - spread, armY + sw + 5, 16, 3);
    g.fillRect(38 + spread, armY - sw + 5, 16, 3);
    // hands
    g.fillStyle = skin;
    g.beginPath(); g.arc(3 - spread, armY + 4 + sw, 6.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(53 + spread, armY + 4 - sw, 6.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = skinDark;
    g.beginPath(); g.arc(2 - spread, armY + 6 + sw, 3.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(54 + spread, armY + 6 - sw, 3.4, 0, Math.PI * 2); g.fill();

    // head
    g.fillStyle = skin;
    g.beginPath(); g.arc(28, 18 + y, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = skinDark;
    g.beginPath(); g.arc(28, 22 + y, 11, 0.2, Math.PI - 0.2); g.fill();
    // sunken eyes with glow
    g.fillStyle = "rgba(0,0,0,.45)";
    g.beginPath(); g.arc(23, 16 + y, 3.8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(33, 16 + y, 3.8, 0, Math.PI * 2); g.fill();
    g.fillStyle = atk ? "#ff7a4a" : "#ff4b3a";
    g.beginPath(); g.arc(23, 16 + y, 1.7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(33, 16 + y, 1.7, 0, Math.PI * 2); g.fill();
    // mouth: open wide when attacking
    if (atk) {
      g.fillStyle = "#3a1414";
      g.beginPath();
      g.ellipse(28, 26 + y, 5.5, 4.2, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#e8e2cf";
      g.fillRect(24, 22 + y, 2.4, 3);
      g.fillRect(28, 22 + y, 2.4, 3);
      g.fillRect(31.4, 22 + y, 2.4, 3);
    } else {
      g.fillStyle = "#3a1414";
      g.fillRect(23, 24 + y, 10, 3);
    }
    // blood stains
    g.fillStyle = "rgba(150,25,25,.55)";
    g.fillRect(20, 36 + y, 9, 6);
    g.fillRect(31, 44 + y, 6, 5);
    g.fillStyle = "rgba(120,18,18,.4)";
    g.fillRect(16, 48 + y, 5, 4);
    return c;
  }
  var ZSPR = {
    walker: [makeZombie("walker", 0), makeZombie("walker", 1), makeZombie("walker", 2), makeZombie("walker", 3)],
    runner: [makeZombie("runner", 0), makeZombie("runner", 1), makeZombie("runner", 2), makeZombie("runner", 3)],
    brute: [makeZombie("brute", 0), makeZombie("brute", 1), makeZombie("brute", 2), makeZombie("brute", 3)]
  };
  var ZATK = {
    walker: makeZombie("walker", 4),
    runner: makeZombie("runner", 4),
    brute: makeZombie("brute", 4)
  };

  function makeLoot(type) {
    var c = document.createElement("canvas");
    c.width = 40; c.height = 40;
    var g = c.getContext("2d");
    if (type === "ammo") {
      g.fillStyle = "#c9a227"; g.fillRect(6, 14, 28, 18);
      g.fillStyle = "#8a6c12"; g.fillRect(6, 14, 28, 4);
      g.fillStyle = "#2b2410"; g.fillRect(11, 22, 18, 3);
    } else if (type === "health") {
      g.fillStyle = "#f2f5f8"; g.fillRect(7, 13, 26, 19);
      g.fillStyle = "#d33"; g.fillRect(17, 16, 6, 13); g.fillRect(13, 21, 14, 4);
    } else if (type === "shotgun") {
      g.fillStyle = "#2f3a46"; g.fillRect(6, 20, 26, 6);
      g.fillStyle = "#7a5a34"; g.fillRect(24, 24, 10, 6);
    } else {
      g.fillStyle = "#39424f"; g.fillRect(6, 19, 28, 7);
      g.fillStyle = "#8a6c12"; g.fillRect(14, 24, 8, 8);
    }
    return c;
  }
  var LSPR = { ammo: makeLoot("ammo"), health: makeLoot("health"), shotgun: makeLoot("shotgun"), rifle: makeLoot("rifle") };

  // ---------- map ----------
  var interiors = [];

  function generateMap(seed) {
    var rnd = mulberry32(seed);
    var x, y, i;
    map.fill(0);
    interiors.length = 0;
    for (x = 0; x < MAP_W; x++) { map[x] = 2; map[(MAP_H - 1) * MAP_W + x] = 2; }
    for (y = 0; y < MAP_H; y++) { map[y * MAP_W] = 2; map[y * MAP_W + MAP_W - 1] = 2; }
    for (var by = 0; by + 16 <= MAP_H - 2; by += 16) {
      for (var bx = 0; bx + 16 <= MAP_W - 2; bx += 16) {
        var kind = rnd();
        if (kind < 0.16) {
          for (i = 0; i < 4; i++) {
            var cx = bx + 3 + Math.floor(rnd() * 10), cy = by + 3 + Math.floor(rnd() * 10);
            map[cy * MAP_W + cx] = 3;
          }
          continue;
        }
        var ox = bx + 4, oy = by + 4, w = 10, h = 10;
        interiors.push({ x0: ox + 1, y0: oy + 1, x1: ox + w - 2, y1: oy + h - 2 });
        var wt = kind < 0.62 ? 1 : (kind < 0.86 ? 2 : 4);
        for (x = ox; x < ox + w; x++) { map[oy * MAP_W + x] = wt; map[(oy + h - 1) * MAP_W + x] = wt; }
        for (y = oy; y < oy + h; y++) { map[y * MAP_W + ox] = wt; map[y * MAP_W + ox + w - 1] = wt; }
        for (var d = 0; d < 3; d++) {
          var side = Math.floor(rnd() * 4), pos = 2 + Math.floor(rnd() * (w - 4));
          if (side === 0) map[oy * MAP_W + ox + pos] = 0;
          else if (side === 1) map[(oy + h - 1) * MAP_W + ox + pos] = 0;
          else if (side === 2) map[(oy + pos) * MAP_W + ox] = 0;
          else map[(oy + pos) * MAP_W + ox + w - 1] = 0;
        }
        // street clutter around the block
        for (var sc = 0; sc < 4; sc++) {
          var sx2 = bx + 1 + Math.floor(rnd() * 14), sy2 = by + 1 + Math.floor(rnd() * 14);
          if (map[sy2 * MAP_W + sx2] === 0 && rnd() < 0.45) map[sy2 * MAP_W + sx2] = 3;
        }
        if (rnd() < 0.7) map[(oy + 3) * MAP_W + ox + 3] = 3;
        if (rnd() < 0.5) map[(oy + 6) * MAP_W + ox + 6] = 3;
        if (rnd() < 0.5) map[(oy + 6) * MAP_W + ox + 2] = 3;
      }
    }
  }

  function placeCrates(rnd) {
    G.crates = [];
    var i, k, t, r, cx, cy, wx, wy, clash, c;
    for (i = 0; i < interiors.length; i++) {
      r = interiors[i];
      var n = 1 + Math.floor(rnd() * 2);
      for (k = 0; k < n; k++) {
        for (t = 0; t < 40; t++) {
          cx = r.x0 + Math.floor(rnd() * Math.max(1, r.x1 - r.x0 + 1));
          cy = r.y0 + Math.floor(rnd() * Math.max(1, r.y1 - r.y0 + 1));
          if (solid(cx, cy)) continue;
          wx = cx + 0.5; wy = cy + 0.5;
          clash = false;
          for (c = 0; c < G.crates.length; c++) {
            if (Math.hypot(G.crates[c].x - wx, G.crates[c].y - wy) < 1.3) { clash = true; break; }
          }
          if (clash) continue;
          if (Math.hypot(wx - G.player.x, wy - G.player.y) < 2.2) continue;
          G.crates.push({ x: wx, y: wy, open: 0, loot: 1 + Math.floor(rnd() * 3) });
          break;
        }
      }
    }
    for (k = 0; k < 4; k++) {
      var sp = findOpenSpot(rnd, 7, G.player.x, G.player.y, 300);
      if (sp) G.crates.push({ x: sp.x, y: sp.y, open: 0, loot: 1 + Math.floor(rnd() * 2) });
    }
  }

  function nearestCrate() {
    var p = G.player, best = null, bestD = 1.7, i;
    for (i = 0; i < G.crates.length; i++) {
      var c = G.crates[i];
      if (c.open) continue;
      var d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  function crateLabel(kinds) {
    var counts = {};
    kinds.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
    var names = { ammo: "ذخيرة", health: "إسعاف", shotgun: "شوزن", rifle: "رشاش" };
    var out = [];
    Object.keys(counts).forEach(function (k) { out.push(names[k] + " ×" + ar(counts[k])); });
    return out.join("، ");
  }

  function openCrate(c) {
    c.open = 1;
    SFX.crate();
    var kinds = [], i, type, r;
    for (i = 0; i < c.loot; i++) {
      r = Math.random();
      type = r < 0.44 ? "ammo" : r < 0.72 ? "health" : r < 0.88 ? "shotgun" : "rifle";
      var ang = Math.random() * Math.PI * 2, rad = 0.3 + Math.random() * 0.55;
      G.loot.push({ x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad, type: type });
      kinds.push(type);
    }
    spawnParticles(c.x, c.y, 0.5, 16, "#ffe08a", 1.6, 2.2);
    spawnParticles(c.x, c.y, 0.3, 6, "#c9a227", 1.2, 1.4);
    msg("فتحت الصندوق: " + crateLabel(kinds), 1900);
    G.player.score += 5;
    hud();
  }

  function solid(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= MAP_W || cy >= MAP_H) return true;
    return map[cy * MAP_W + cx] !== 0;
  }

  function computeFlow(px, py) {
    flow.fill(-1);
    var start = (py | 0) * MAP_W + (px | 0);
    if (flow[start] === 0) return;
    var queue = new Int32Array(MAP_W * MAP_H);
    var head = 0, tail = 0;
    flow[start] = 0; queue[tail++] = start;
    while (head < tail) {
      var cur = queue[head++], cx = cur % MAP_W, cy = (cur / MAP_W) | 0, dv = flow[cur];
      for (var k = 0; k < 4; k++) {
        var nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        var ni = ny * MAP_W + nx;
        if (map[ni] !== 0 || flow[ni] >= 0) continue;
        flow[ni] = dv + 1; queue[tail++] = ni;
      }
    }
  }

  function findOpenSpot(rnd, minDist, px, py, maxTries) {
    for (var t = 0; t < (maxTries || 400); t++) {
      var x = 1 + Math.floor(rnd() * (MAP_W - 2)), y = 1 + Math.floor(rnd() * (MAP_H - 2));
      if (solid(x, y)) continue;
      if (minDist && Math.hypot(x + 0.5 - px, y + 0.5 - py) < minDist) continue;
      return { x: x + 0.5, y: y + 0.5 };
    }
    return null;
  }

  // ---------- game state ----------
  var WEAPONS = {
    pistol: { name: "مسدس", dmg: 40, spread: 0.022, pellets: 1, mag: 14, rate: 0.23, range: 22 },
    shotgun: { name: "شوزن", dmg: 24, spread: 0.19, pellets: 7, mag: 7, rate: 0.72, range: 13 },
    rifle: { name: "رشاش", dmg: 26, spread: 0.045, pellets: 1, mag: 32, rate: 0.09, range: 26 }
  };

  var G = {
    player: { x: 32.5, y: 32.5, ang: 0, pitch: 0, hp: 100, ammo: 12, reserve: 60, weapon: "pistol", score: 0, kills: 0,
      owned: ["pistol"], mags: { pistol: 12 } },
    zombies: [], loot: [], crates: [], particles: [], nums: [], wave: 0, nextWaveIn: 0, running: false, over: false,
    lastShot: 0, reloading: 0, bob: 0, shake: 0, flash: 0, damage: 0, recoil: 0, reloadT: 0, nearCrate: null,
    flowTimer: 0, rnd: mulberry32(1337), elapsed: 0, emptyT: 0
  };

  // ---------- world helpers, particles and effects ----------
  var camView = { px: 0, py: 0, dirX: 1, dirY: 0, planeX: 0, planeY: 0.72, horizon: 0 };

  function projectWorld(wx, wy, h) {
    var sx = wx - camView.px, sy = wy - camView.py;
    var invDet = 1 / (camView.planeX * camView.dirY - camView.dirX * camView.planeY);
    var tX = invDet * (camView.dirY * sx - camView.dirX * sy);
    var tY = invDet * (-camView.planeY * sx + camView.planeX * sy);
    if (tY < 0.22) return null;
    var bottom = camView.horizon + (H / tY) / 2;
    return { x: (W / 2) * (1 + tX / tY), y: bottom - (h || 0) * (H / tY), d: tY, s: H / tY };
  }

  // ---------- screen-space effects: tracers, shells, smoke, hit rings ----------
  var FX = { shells: [], smoke: [], tracers: [], rings: [], decals: [] };

  function fxClear() {
    FX.shells.length = 0; FX.smoke.length = 0; FX.tracers.length = 0; FX.rings.length = 0; FX.decals.length = 0;
  }
  function fxShell(x, y) {
    if (FX.shells.length > 14) FX.shells.shift();
    FX.shells.push({ x: x, y: y, vx: 80 + Math.random() * 140, vy: -180 - Math.random() * 110,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 24, life: 1, size: 3.2 + Math.random() * 2.2 });
  }
  function fxSmoke(x, y, n, spread) {
    for (var i = 0; i < (n || 3); i++) {
      if (FX.smoke.length > 40) FX.smoke.shift();
      FX.smoke.push({ x: x + (Math.random() - 0.5) * (spread || 8), y: y + (Math.random() - 0.5) * (spread || 8),
        vx: (Math.random() - 0.5) * 30, vy: -18 - Math.random() * 26, r: 5 + Math.random() * 9,
        life: 1, grow: 26 + Math.random() * 34 });
    }
  }
  function fxTracer(x0, y0, x1, y1, wide) {
    if (FX.tracers.length > 8) FX.tracers.shift();
    FX.tracers.push({ x0: x0, y0: y0, x1: x1, y1: y1, life: 1, wide: wide || 1 });
  }
  function fxRing(x, y, size) {
    if (FX.rings.length > 10) FX.rings.shift();
    FX.rings.push({ x: x, y: y, r: 4, max: size || 22, life: 1 });
  }
  function fxDecal(wx, wy, h, size, col) {
    if (FX.decals.length > 26) FX.decals.shift();
    FX.decals.push({ x: wx, y: wy, z: h, size: size || 0.5, col: col || "rgba(96,14,14,.6)", life: 1 });
  }

  function updateFX(dt) {
    var i, q;
    for (i = FX.shells.length - 1; i >= 0; i--) {
      q = FX.shells[i];
      q.vy += 620 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.rot += q.vr * dt;
      q.life -= dt * 0.5;
      if (q.life <= 0 || q.y > H + 40) FX.shells.splice(i, 1);
    }
    for (i = FX.smoke.length - 1; i >= 0; i--) {
      q = FX.smoke[i];
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.vx *= 0.97; q.vy *= 0.98;
      q.r += q.grow * dt;
      q.life -= dt * 0.8;
      if (q.life <= 0) FX.smoke.splice(i, 1);
    }
    for (i = FX.tracers.length - 1; i >= 0; i--) {
      FX.tracers[i].life -= dt * 8;
      if (FX.tracers[i].life <= 0) FX.tracers.splice(i, 1);
    }
    for (i = FX.rings.length - 1; i >= 0; i--) {
      q = FX.rings[i];
      q.r += (q.max - q.r) * Math.min(1, dt * 14);
      q.life -= dt * 4.2;
      if (q.life <= 0) FX.rings.splice(i, 1);
    }
    for (i = FX.decals.length - 1; i >= 0; i--) {
      FX.decals[i].life -= dt * 0.1;
      if (FX.decals[i].life <= 0) FX.decals.splice(i, 1);
    }
  }

  function drawDecals() {
    for (var i = 0; i < FX.decals.length; i++) {
      var d = FX.decals[i];
      var p = projectWorld(d.x, d.y, d.z);
      if (!p) continue;
      vctx.globalAlpha = clamp(d.life, 0, 1) * 0.72;
      vctx.fillStyle = d.col;
      vctx.beginPath();
      vctx.ellipse(p.x, p.y, Math.max(1, p.s * d.size * 0.5), Math.max(0.7, p.s * d.size * 0.2), 0, 0, Math.PI * 2);
      vctx.fill();
      vctx.globalAlpha = 1;
    }
  }

  function drawTracers() {
    for (var i = 0; i < FX.tracers.length; i++) {
      var t = FX.tracers[i];
      var a = clamp(t.life, 0, 1);
      vctx.strokeStyle = "rgba(255,222,140," + (0.75 * a) + ")";
      vctx.lineWidth = Math.max(1, 2.4 * t.wide);
      vctx.beginPath();
      vctx.moveTo(t.x0, t.y0);
      vctx.lineTo(t.x1, t.y1);
      vctx.stroke();
      vctx.strokeStyle = "rgba(255,255,255," + (0.4 * a) + ")";
      vctx.lineWidth = Math.max(0.6, t.wide);
      vctx.stroke();
    }
  }

  function drawRings() {
    for (var i = 0; i < FX.rings.length; i++) {
      var q = FX.rings[i];
      vctx.globalAlpha = clamp(q.life, 0, 1);
      vctx.strokeStyle = "#ffd9a0";
      vctx.lineWidth = 2;
      vctx.beginPath();
      vctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      vctx.stroke();
      vctx.globalAlpha = 1;
    }
  }

  function drawSmoke() {
    for (var i = 0; i < FX.smoke.length; i++) {
      var s = FX.smoke[i];
      var a = clamp(s.life, 0, 1) * 0.26;
      var g = vctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
      g.addColorStop(0, "rgba(208,214,222," + a + ")");
      g.addColorStop(1, "rgba(180,190,200,0)");
      vctx.fillStyle = g;
      vctx.beginPath();
      vctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      vctx.fill();
    }
  }

  function drawShells() {
    for (var i = 0; i < FX.shells.length; i++) {
      var s = FX.shells[i];
      vctx.save();
      vctx.translate(s.x, s.y);
      vctx.rotate(s.rot);
      vctx.globalAlpha = clamp(s.life, 0, 1);
      vctx.fillStyle = "#d9b34a";
      vctx.fillRect(-s.size * 0.5, -s.size * 0.28, s.size, s.size * 0.56);
      vctx.fillStyle = "#8a6c22";
      vctx.fillRect(-s.size * 0.5, -s.size * 0.28, s.size * 0.3, s.size * 0.56);
      vctx.restore();
      vctx.globalAlpha = 1;
    }
  }

  function drawMuzzleLight() {
    if (G.flash <= 0.04) return;
    var mz = G.muzzle || { x: W * 0.63, y: H * 0.8 };
    var r = Math.max(90, W * 0.42);
    var g = vctx.createRadialGradient(mz.x, mz.y, 4, mz.x, mz.y, r);
    g.addColorStop(0, "rgba(255,226,160," + (0.34 * G.flash) + ")");
    g.addColorStop(0.45, "rgba(255,186,96," + (0.14 * G.flash) + ")");
    g.addColorStop(1, "rgba(255,160,60,0)");
    vctx.fillStyle = g;
    vctx.fillRect(0, 0, W, H);
  }

  function drawLowHp() {
    var hp = G.player.hp;
    if (hp > 38) return;
    var pulse = 0.5 + 0.5 * Math.sin(G.elapsed * 6.2);
    var a = (1 - hp / 38) * (0.22 + 0.2 * pulse);
    var g = vctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.24, W / 2, H / 2, Math.max(W, H) * 0.6);
    g.addColorStop(0, "rgba(150,10,10,0)");
    g.addColorStop(1, "rgba(150,10,10," + a + ")");
    vctx.fillStyle = g;
    vctx.fillRect(0, 0, W, H);
  }


  function spawnParticles(wx, wy, h, count, col, spread, up) {
    for (var i = 0; i < count; i++) {
      if (G.particles.length > 220) break;
      G.particles.push({
        x: wx, y: wy, z: h,
        vx: (Math.random() - 0.5) * spread,
        vy: (Math.random() - 0.5) * spread,
        vz: Math.random() * (up || 1.6),
        life: 1, col: col, size: 1.6 + Math.random() * 2.4
      });
    }
  }

  function addNum(wx, wy, h, val, col) {
    if (G.nums.length > 26) G.nums.shift();
    G.nums.push({ x: wx, y: wy, z: h, v: val, life: 1, col: col || "#ffe08a" });
  }

  function updateParticles(dt) {
    for (var i = G.particles.length - 1; i >= 0; i--) {
      var q = G.particles[i];
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.vz -= 6.5 * dt;
      if (q.z < 0) { q.z = 0; q.vz = 0; q.vx *= 0.6; q.vy *= 0.6; }
      q.life -= dt * 1.25;
      if (q.life <= 0) G.particles.splice(i, 1);
    }
    for (var j = G.nums.length - 1; j >= 0; j--) {
      var n = G.nums[j];
      n.z += dt * 0.9;
      n.life -= dt * 0.9;
      if (n.life <= 0) G.nums.splice(j, 1);
    }
  }

  function drawParticles() {
    for (var i = 0; i < G.particles.length; i++) {
      var q = G.particles[i];
      var p = projectWorld(q.x, q.y, q.z);
      if (!p) continue;
      var r = Math.max(0.7, (q.size * p.s) / 90);
      vctx.globalAlpha = clamp(q.life, 0, 1) * 0.95;
      vctx.fillStyle = q.col;
      vctx.beginPath();
      vctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      vctx.fill();
    }
    vctx.globalAlpha = 1;
  }

  function drawNums() {
    vctx.textAlign = "center";
    vctx.textBaseline = "middle";
    for (var i = 0; i < G.nums.length; i++) {
      var n = G.nums[i];
      var p = projectWorld(n.x, n.y, n.z + 1.1);
      if (!p) continue;
      var size = clamp(p.s * 0.16, 10, 26);
      vctx.globalAlpha = clamp(n.life, 0, 1);
      vctx.font = "700 " + size + "px GT America, system-ui, sans-serif";
      vctx.lineWidth = Math.max(2, size * 0.18);
      vctx.strokeStyle = "rgba(0,0,0,.65)";
      vctx.strokeText(ar(n.v), p.x, p.y);
      vctx.fillStyle = n.col;
      vctx.fillText(ar(n.v), p.x, p.y);
    }
    vctx.globalAlpha = 1;
  }

  function drawGun() {
    var p = G.player;
    var rec = clamp(G.recoil, 0, 1.4);
    var reloadP = G.reloadT > 0 ? clamp(1 - G.reloadT / 1.1, 0, 1) : 0;
    var dip = Math.sin(reloadP * Math.PI);
    var scale = Math.max(0.85, Math.min(1.7, H / 265));
    var swayX = Math.cos(G.bob * 0.85) * 4 * scale + Math.cos(G.elapsed * 1.4) * 1.1 * scale;
    var swayY = Math.abs(Math.sin(G.bob * 0.85)) * 5 * scale + Math.sin(G.elapsed * 1.9) * 1.3 * scale;
    var cx = W * 0.66 + swayX + rec * 4 * scale;
    var cy = H + 34 - swayY + rec * 16 * scale + dip * 86 * scale;
    var tilt = -0.22 + rec * 0.1 + dip * 0.42;
    var slide = clamp(G.slideT || 0, 0, 1) * 11;
    var pump = clamp(G.pumpT || 0, 0, 1) * 13;

    vctx.save();
    vctx.translate(cx, cy);
    vctx.rotate(tilt);
    vctx.scale(scale, scale);

    var OUT = "rgba(3,6,9,.92)";
    function line(w) { vctx.strokeStyle = OUT; vctx.lineWidth = w || 1.3; vctx.stroke(); }
    function box(x0, y0, x1, y1) { vctx.beginPath(); vctx.rect(x0, y0, x1 - x0, y1 - y0); }
    function poly(pts) {
      vctx.beginPath();
      vctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) vctx.lineTo(pts[i][0], pts[i][1]);
      vctx.closePath();
    }

    var body = vctx.createLinearGradient(-14, 0, 14, 0);
    body.addColorStop(0, "#0f151b");
    body.addColorStop(0.18, "#3f4c5a");
    body.addColorStop(0.42, "#7b8b9d");
    body.addColorStop(0.62, "#55636f");
    body.addColorStop(0.86, "#242e38");
    body.addColorStop(1, "#0b1015");
    var dark = vctx.createLinearGradient(-14, 0, 14, 0);
    dark.addColorStop(0, "#080c10");
    dark.addColorStop(0.45, "#2b3540");
    dark.addColorStop(0.7, "#1a222a");
    dark.addColorStop(1, "#070a0e");
    var wood = vctx.createLinearGradient(-16, 0, 16, 0);
    wood.addColorStop(0, "#4a2c12");
    wood.addColorStop(0.3, "#9c6a34");
    wood.addColorStop(0.55, "#c08a4c");
    wood.addColorStop(0.8, "#7a5026");
    wood.addColorStop(1, "#3d2410");

    // hand wrapped round the grip
    function gripHand(x, y, big) {
      vctx.save();
      vctx.translate(x, y);
      vctx.rotate(0.22);
      var g = vctx.createLinearGradient(-15, 0, 15, 0);
      g.addColorStop(0, "#5f3f26");
      g.addColorStop(0.3, "#a8794f");
      g.addColorStop(0.55, "#c99a6d");
      g.addColorStop(0.8, "#8d6440");
      g.addColorStop(1, "#4d3220");
      vctx.fillStyle = g;
      vctx.beginPath();
      vctx.ellipse(0, 12, big ? 16 : 13, big ? 22 : 18, 0, 0, Math.PI * 2);
      vctx.fill(); line(1.5);
      vctx.strokeStyle = "rgba(58,30,14,.5)";
      vctx.lineWidth = 1.4;
      for (var f = 0; f < 3; f++) {
        vctx.beginPath();
        vctx.arc(-6 + f * 6.5, -2, 4.6, -0.6, 1.5);
        vctx.stroke();
      }
      vctx.fillStyle = "rgba(255,246,230,.16)";
      vctx.beginPath();
      vctx.ellipse(6, 6, 5, 10, 0.15, 0, Math.PI * 2);
      vctx.fill();
      vctx.restore();
    }

    if (p.weapon === "shotgun") {
      // butt stock, narrow and tapering back
      vctx.fillStyle = wood;
      poly([[-9, -44], [9, -44], [13, 20], [-6, 22]]);
      vctx.fill(); line();
      vctx.fillStyle = "#2b1a0c";
      poly([[-6, 18], [13, 17], [13, 24], [-6, 25]]);
      vctx.fill(); line(1.1);
      // receiver
      vctx.fillStyle = body;
      poly([[-12, -74], [12, -74], [12, -40], [-10, -40]]);
      vctx.fill(); line();
      vctx.fillStyle = "rgba(0,0,0,.45)";
      vctx.fillRect(-9, -66, 19, 2.2);
      vctx.fillRect(-9, -56, 19, 2.2);
      // barrel with the pump riding under it
      vctx.fillStyle = body;
      poly([[-6, -142], [6, -142], [7, -70], [-6, -70]]);
      vctx.fill(); line();
      vctx.fillStyle = "rgba(255,255,255,.18)";
      vctx.fillRect(-4, -140, 2.2, 66);
      vctx.fillStyle = "rgba(0,0,0,.4)";
      vctx.fillRect(3, -140, 2, 66);
      // magazine tube
      vctx.fillStyle = dark;
      poly([[-9, -128], [-4, -128], [-4, -74], [-9, -74]]);
      vctx.fill(); line(1.1);
      // pump
      vctx.save();
      vctx.translate(0, pump);
      vctx.fillStyle = wood;
      poly([[-13, -110], [13, -110], [12, -82], [-12, -82]]);
      vctx.fill(); line();
      vctx.strokeStyle = "rgba(40,22,8,.6)";
      vctx.lineWidth = 1.4;
      for (var rb = 0; rb < 4; rb++) {
        vctx.beginPath();
        vctx.moveTo(-11, -105 + rb * 6);
        vctx.lineTo(11, -105 + rb * 6);
        vctx.stroke();
      }
      vctx.restore();
      // muzzle
      vctx.fillStyle = "#05080b";
      vctx.beginPath();
      vctx.ellipse(0, -142, 6, 3, 0, 0, Math.PI * 2);
      vctx.fill(); line(1.1);
      vctx.fillStyle = "rgba(196,212,228,.4)";
      vctx.beginPath();
      vctx.ellipse(-1.6, -143.4, 2.6, 1, 0, 0, Math.PI * 2);
      vctx.fill();
      gripHand(3, -30, 1);
      // trigger guard
      vctx.strokeStyle = "#2b3540";
      vctx.lineWidth = 2.6;
      vctx.beginPath();
      vctx.arc(1, -30, 10, 0.05, Math.PI - 0.2);
      vctx.stroke();
    } else if (p.weapon === "rifle") {
      // stock
      vctx.fillStyle = "#2f3b2c";
      poly([[-8, -46], [8, -46], [11, 18], [-7, 20]]);
      vctx.fill(); line();
      vctx.fillStyle = "#20291f";
      poly([[-7, 14], [11, 13], [11, 21], [-7, 22]]);
      vctx.fill(); line(1.1);
      // receiver
      vctx.fillStyle = body;
      poly([[-11, -84], [11, -84], [11, -44], [-9, -44]]);
      vctx.fill(); line();
      vctx.fillStyle = "rgba(0,0,0,.4)";
      vctx.fillRect(-8, -76, 18, 2.2);
      // magazine
      vctx.save();
      vctx.translate(0, slide * 0.3);
      vctx.fillStyle = "#26301f";
      poly([[-7, -46], [8, -44], [12, -8], [-1, -6]]);
      vctx.fill(); line(1.1);
      vctx.fillStyle = "rgba(255,255,255,.1)";
      vctx.fillRect(-5, -42, 3, 26);
      vctx.restore();
      // handguard
      vctx.fillStyle = "#28332a";
      poly([[-10, -124], [10, -124], [10, -84], [-10, -84]]);
      vctx.fill(); line();
      vctx.fillStyle = "rgba(0,0,0,.45)";
      for (var vh = 0; vh < 4; vh++) vctx.fillRect(-7, -118 + vh * 8, 14, 3.4);
      // barrel + brake
      vctx.fillStyle = body;
      poly([[-5, -156], [5, -156], [5, -124], [-5, -124]]);
      vctx.fill(); line();
      vctx.fillStyle = "#0b1116";
      poly([[-6, -162], [6, -162], [6, -156], [-6, -156]]);
      vctx.fill(); line(1);
      // scope
      vctx.fillStyle = dark;
      vctx.fillRect(-6, -96, 12, 12);
      vctx.fillStyle = body;
      poly([[-8, -108], [8, -108], [8, -96], [-8, -96]]);
      vctx.fill(); line();
      vctx.fillStyle = "#0a1820";
      vctx.beginPath();
      vctx.arc(0, -102, 4.2, 0, Math.PI * 2);
      vctx.fill(); line(1);
      vctx.fillStyle = "rgba(150,222,255,.6)";
      vctx.beginPath();
      vctx.arc(-1.3, -103.3, 1.7, 0, Math.PI * 2);
      vctx.fill();
      gripHand(2, -34, 0);
      vctx.strokeStyle = "#2b3540";
      vctx.lineWidth = 2.4;
      vctx.beginPath();
      vctx.arc(0, -34, 9, 0.05, Math.PI - 0.2);
      vctx.stroke();
    } else {
      // pistol: slide, frame, grip
      vctx.save();
      vctx.translate(0, slide);
      vctx.fillStyle = body;
      poly([[-11, -60], [11, -60], [10, -106], [-10, -106]]);
      vctx.fill(); line(1.6);
      vctx.fillStyle = "rgba(255,255,255,.2)";
      poly([[-9, -62], [-6.5, -62], [-6, -104], [-8.4, -104]]);
      vctx.fill();
      vctx.fillStyle = "rgba(0,0,0,.35)";
      vctx.fillRect(5.5, -104, 2.2, 42);
      // ejection port
      vctx.fillStyle = "#0a1218";
      poly([[0, -98], [8, -98], [8, -86], [0, -86]]);
      vctx.fill();
      // serrations
      vctx.fillStyle = "rgba(0,0,0,.45)";
      for (var se = 0; se < 6; se++) vctx.fillRect(5, -78 + se * 3, 5, 1.6);
      // sights
      vctx.fillStyle = "#121a21";
      vctx.fillRect(-1.6, -112, 3.4, 7);
      vctx.fillRect(-8, -110, 3, 4.5);
      vctx.fillRect(5.5, -110, 3, 4.5);
      vctx.fillStyle = "#8ef0c4";
      vctx.fillRect(-0.8, -111, 1.8, 1.8);
      vctx.restore();
      // frame + trigger guard
      vctx.fillStyle = body;
      poly([[-11, -60], [11, -60], [13, -42], [-9, -42]]);
      vctx.fill(); line();
      vctx.strokeStyle = "#242e38";
      vctx.lineWidth = 2.8;
      vctx.beginPath();
      vctx.arc(1, -38, 9.5, 0.05, Math.PI - 0.2);
      vctx.stroke();
      vctx.fillStyle = "#5b6b7c";
      vctx.fillRect(-1.2, -50, 2.8, 9);
      // grip
      vctx.save();
      vctx.translate(4, -40);
      vctx.rotate(0.2);
      vctx.fillStyle = "#1b232c";
      poly([[-8, 0], [8, 0], [10, 30], [-6, 31]]);
      vctx.fill(); line();
      vctx.fillStyle = "rgba(255,255,255,.06)";
      for (var sg = 0; sg < 5; sg++) vctx.fillRect(-6, 4 + sg * 5.4, 13, 1.8);
      vctx.restore();
      gripHand(4, -22, 0);
      // muzzle bore on the front face
      vctx.fillStyle = "#05080b";
      vctx.beginPath();
      vctx.ellipse(0, -106, 4, 2.2, 0, 0, Math.PI * 2);
      vctx.fill(); line(1);
      vctx.fillStyle = "rgba(200,214,228,.45)";
      vctx.beginPath();
      vctx.ellipse(-1.2, -106.8, 1.8, 0.8, 0, 0, Math.PI * 2);
      vctx.fill();
    }

    var tipY = p.weapon === "shotgun" ? 144 : p.weapon === "rifle" ? 164 : 108;
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    G.muzzle = { x: cx + (-(-tipY) * sinT) * scale, y: cy + ((-tipY) * cosT) * scale };

    if (G.flash > 0.05) {
      var f = clamp(G.flash, 0, 1);
      var my = -tipY;
      var fr = (p.weapon === "shotgun" ? 13 : 9.5) * (0.85 + Math.random() * 0.4);
      var fg = vctx.createRadialGradient(0, my, 1, 0, my, fr * 3.2);
      fg.addColorStop(0, "rgba(255,252,236," + (0.95 * f) + ")");
      fg.addColorStop(0.3, "rgba(255,222,142," + (0.8 * f) + ")");
      fg.addColorStop(0.62, "rgba(255,158,66," + (0.32 * f) + ")");
      fg.addColorStop(1, "rgba(255,120,40,0)");
      vctx.fillStyle = fg;
      vctx.beginPath();
      vctx.arc(0, my, fr * 3.2, 0, Math.PI * 2);
      vctx.fill();
      vctx.save();
      vctx.translate(0, my);
      vctx.rotate(Math.random() * Math.PI);
      vctx.fillStyle = "rgba(255,246,214," + (0.9 * f) + ")";
      vctx.beginPath();
      for (var k = 0; k < 8; k++) {
        var a1 = (k / 8) * Math.PI * 2;
        var rr1 = k % 2 ? fr * 0.4 : fr * 1.3;
        if (k === 0) vctx.moveTo(Math.cos(a1) * rr1, Math.sin(a1) * rr1);
        else vctx.lineTo(Math.cos(a1) * rr1, Math.sin(a1) * rr1);
      }
      vctx.closePath();
      vctx.fill();
      vctx.restore();
    }

    vctx.restore();
  }

  var W = 480, H = 300, zbuf = new Float32Array(1024);
  // Always render at the screen's own size. Sharpness comes first: no
  // downscaling, no area cap, no adaptive drop when a frame runs long.
  function resize() {
    var cw = view.clientWidth || window.innerWidth;
    var ch = view.clientHeight || window.innerHeight;
    W = Math.max(220, Math.round(cw));
    H = Math.max(160, Math.round(ch));
    view.width = W; view.height = H;
    zbuf = new Float32Array(W + 4);
    floorCanvas = null;
    floorImg = null;
  }

  function bumpClass(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el["_bump_" + cls]);
    el["_bump_" + cls] = setTimeout(function () { el.classList.remove(cls); }, ms || 480);
  }

  function msg(text, ms) {    msgEl.textContent = text;
    msgEl.classList.add("is-on");
    clearTimeout(msgEl._t);
    msgEl._t = setTimeout(function () { msgEl.classList.remove("is-on"); }, ms || 2200);
  }

  function hud() {
    var p = G.player;
    if (reloadBtnEl) {
      var busy = G.reloading > 0;
      if (busy !== reloadBusy) {
        reloadBusy = busy;
        reloadBtnEl.classList.toggle("is-busy", busy);
        reloadBtnEl.textContent = busy ? "بيعبّي…" : "تعبئة";
      }
    }
    hpFill.style.width = clamp(p.hp, 0, 100) + "%";
    hpText.textContent = ar(clamp(p.hp, 0, 100));
    ammoText.textContent = ar(p.ammo);
    reserveText.textContent = ar(p.reserve);
    waveText.textContent = ar(Math.max(1, G.wave));
    scoreText.textContent = ar(p.score);
    renderSlots();
  }

  function startGame() {
    var rnd = G.rnd = mulberry32(20260101);
    generateMap(20260101);
    var spot = findOpenSpot(rnd, 0, 0, 0, 3000);
    // prefer a road cell near the middle
    var best = null, bestD = 1e9;
    for (var i = 0; i < 900; i++) {
      var s = findOpenSpot(rnd, 0, 0, 0, 5);
      if (!s) continue;
      var d = Math.hypot(s.x - 32, s.y - 32);
      if (d < bestD && !solid(s.x | 0, s.y | 0)) { bestD = d; best = s; }
    }
    var start = best || spot || { x: 32.5, y: 32.5 };
    var face = 0, faceD = 0;
    for (var a = 0; a < 4; a++) {
      var ang = a * Math.PI / 2, d = 0;
      while (d < 14 && !solid((start.x + Math.cos(ang) * d) | 0, (start.y + Math.sin(ang) * d) | 0)) d += 0.5;
      if (d > faceD) { faceD = d; face = ang; }
    }
    var nearAng = face + Math.PI, nearD = 99;
    for (var a2 = 0; a2 < 4; a2++) {
      var ang2 = a2 * Math.PI / 2, d2 = 0;
      while (d2 < 14 && !solid((start.x + Math.cos(ang2) * d2) | 0, (start.y + Math.sin(ang2) * d2) | 0)) d2 += 0.5;
      if (d2 < nearD) { nearD = d2; nearAng = ang2; }
    }
    G.player = { x: start.x, y: start.y, ang: nearAng, pitch: 0, hp: 100, ammo: 12, reserve: 60, weapon: "pistol", score: 0, kills: 0,
      owned: ["pistol"], mags: { pistol: 12 } };
    G.onTarget = null;
    G.waveClearShown = false;
    G.slideT = 0; G.pumpT = 0; G.kickPitch = 0; G.stepAcc = 0;
    G.lastPx = G.player.x; G.lastPy = G.player.y;
    G.hb = 0; G.emptyAt = 0;
    fxClear();
    SFX.init();
    G.zombies = []; G.loot = []; G.crates = []; G.particles = []; G.nums = [];
    G.wave = 0; G.nextWaveIn = 0.8; G.recoil = 0; G.reloadT = 0; G.nearCrate = null;
    G.running = true; G.over = false; G.reloading = 0; G.lastShot = 0;
    G.elapsed = 0; G.flowTimer = 0; G.emptyT = 0;
    computeFlow(G.player.x, G.player.y);
    placeCrates(G.rnd);
    menu.hidden = true; overMenu.hidden = true;
    hud();
    msg("استعد…", 1600);
    if (!hintShown && aimHint) {
      hintShown = true;
      aimHint.classList.add("is-on");
      setTimeout(function () { aimHint.classList.remove("is-on"); }, 5200);
    }
  }

  function spawnZombie(kind, spot) {
    var base = kind === "brute" ? 190 : kind === "runner" ? 50 : 75;
    var z = {
      x: spot.x, y: spot.y, kind: kind,
      hp: base + G.wave * 6, maxHp: base + G.wave * 6,
      speed: kind === "runner" ? 2.35 : kind === "brute" ? 0.95 : 1.35,
      dmg: kind === "brute" ? 16 : kind === "runner" ? 7 : 10,
      cd: 0, anim: Math.random() * 2, hurt: 0, dead: 0
    };
    G.zombies.push(z);
    return z;
  }

  function startWave(n) {
    G.wave = n;
    G.waveClearShown = false;
    SFX.wave();
    bumpClass(zgEl && zgEl.querySelector(".zg-wave"), "is-bump", 520);
    var count = Math.min(20, 3 + n * 2);
    var kinds = [];
    for (var i = 0; i < count; i++) {
      var r = Math.random();
      if (n >= 5 && r < 0.18) kinds.push("brute");
      else if (n >= 3 && r < 0.55) kinds.push("runner");
      else kinds.push("walker");
    }
    kinds.forEach(function (k) {
      var spot = findOpenSpot(Math.random, 11, G.player.x, G.player.y, 900) || findOpenSpot(Math.random, 6, G.player.x, G.player.y, 900);
      if (spot) spawnZombie(k, spot);
    });
    // loot drops each wave
    var lootCount = 3 + Math.floor(Math.random() * 3);
    for (var j = 0; j < lootCount; j++) {
      var ls = findOpenSpot(Math.random, 3, G.player.x, G.player.y, 400);
      if (!ls) continue;
      var t = Math.random();
      G.loot.push({ x: ls.x, y: ls.y, type: t < 0.42 ? "ammo" : t < 0.74 ? "health" : t < 0.9 ? "shotgun" : "rifle" });
    }
    msg("الموجة " + ar(n) + " — " + ar(count) + " زومبي", 2400);
    hud();
  }

  function hasLOS(x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0;
    var dist = Math.hypot(dx, dy);
    var steps = Math.ceil(dist * 8);
    for (var i = 1; i < steps; i++) {
      var t = i / steps;
      if (solid((x0 + dx * t) | 0, (y0 + dy * t) | 0)) return false;
    }
    return true;
  }

  function castWall(ang, range) {
    var dx = Math.cos(ang), dy = Math.sin(ang);
    var px = G.player.x, py = G.player.y;
    var d = 0.25;
    while (d < range) {
      if (solid((px + dx * d) | 0, (py + dy * d) | 0)) {
        return { x: px + dx * (d - 0.14), y: py + dy * (d - 0.14), d: d };
      }
      d += 0.14;
    }
    return null;
  }

  function castHit(ang, range, extra) {
    var dx = Math.cos(ang), dy = Math.sin(ang);
    var px = G.player.x, py = G.player.y;
    var best = null, bestD = range;
    for (var i = 0; i < G.zombies.length; i++) {
      var z = G.zombies[i];
      if (z.dead) continue;
      var vx = z.x - px, vy = z.y - py;
      var along = vx * dx + vy * dy;
      if (along <= 0.2 || along > bestD) continue;
      var perp = Math.abs(vx * dy - vy * dx);
      var radius = (z.kind === "brute" ? 0.55 : 0.42) + (extra || 0);
      if (perp > radius) continue;
      if (!hasLOS(px, py, z.x, z.y)) continue;
      best = z; bestD = along;
    }
    return best;
  }

  function shoot() {
    var p = G.player;
    if (!G.running || G.over) return;
    var w = WEAPONS[p.weapon];
    if (G.elapsed - G.lastShot < w.rate) return;
    if (p.ammo <= 0) {
      if (!G.emptyAt || G.elapsed - G.emptyAt > 0.9) {
        G.emptyAt = G.elapsed;
        SFX.dry();
        msg("المخزن فاضي — بيعبّي…", 800);
      }
      return;
    }
    G.lastShot = G.elapsed;
    p.ammo--;
    p.mags[p.weapon] = p.ammo;
    G.shake = Math.min(1, G.shake + (p.weapon === "shotgun" ? 0.95 : p.weapon === "rifle" ? 0.28 : 0.4));
    G.flash = 1;
    G.recoil = Math.min(1.4, G.recoil + (p.weapon === "shotgun" ? 1.2 : p.weapon === "rifle" ? 0.4 : 0.62));
    G.slideT = p.weapon === "shotgun" ? 0 : 1;
    G.pumpT = p.weapon === "shotgun" ? 1 : 0;
    G.kickPitch = clamp((G.kickPitch || 0) + (p.weapon === "shotgun" ? 10 : p.weapon === "rifle" ? 3 : 4.6), -6, 14);
    SFX.shot(p.weapon);

    var mz = G.muzzle || { x: W * 0.63, y: H * 0.82 };
    fxShell(mz.x + 5, mz.y - 22);
    fxSmoke(mz.x, mz.y - 4, p.weapon === "shotgun" ? 5 : 3, 10);
    SFX.shell();

    var hitAny = false, killed = false;
    var lock = G.onTarget && !G.onTarget.dead ? G.onTarget : null;
    for (var pellet = 0; pellet < w.pellets; pellet++) {
      var ang;
      if (pellet === 0 && lock) ang = Math.atan2(lock.y - p.y, lock.x - p.x);
      else ang = p.ang + (Math.random() - 0.5) * w.spread * 2;
      var z = castHit(ang, w.range);
      var endPt = null;
      if (z) {
        z.hp -= w.dmg;
        z.hurt = 0.2;
        hitAny = true;
        spawnParticles(z.x, z.y, 0.75, 8, "#b3261e", 1.9, 2.6);
        spawnParticles(z.x, z.y, 0.75, 4, "#7d140f", 1.3, 1.7);
        addNum(z.x, z.y, 0.4, w.dmg, "#ffb4a8");
        endPt = projectWorld(z.x, z.y, 0.9);
        if (z.hp <= 0) {
          z.dead = 0.0001;
          killed = true;
          spawnParticles(z.x, z.y, 0.6, 16, "#b3261e", 2.5, 2.8);
          spawnParticles(z.x, z.y, 0.9, 8, "#5c0d0d", 2, 2.2);
          fxDecal(z.x, z.y, 0.02, 1.1 + Math.random() * 0.7, "rgba(88,10,10,.7)");
          p.kills++;
          p.score += z.kind === "brute" ? 45 : z.kind === "runner" ? 18 : 12;
          addNum(z.x, z.y, 1.0, z.kind === "brute" ? 45 : z.kind === "runner" ? 18 : 12, "#8ef0c4");
          if (Math.random() < 0.35) G.loot.push({ x: z.x, y: z.y, type: Math.random() < 0.7 ? "ammo" : "health" });
        }
      } else {
        var wall = castWall(ang, w.range);
        if (wall) {
          endPt = projectWorld(wall.x, wall.y, 0.62);
          spawnParticles(wall.x, wall.y, 0.62, 4, "#b8a48c", 1.1, 1.4);
          fxDecal(wall.x, wall.y, 0.02, 0.34, "rgba(24,20,16,.5)");
        }
      }
      if (endPt) fxTracer(mz.x, mz.y - 4, endPt.x, endPt.y, p.weapon === "shotgun" ? 1.5 : 1);
    }
    if (hitAny) {
      cross.classList.add("is-hit");
      setTimeout(function () { cross.classList.remove("is-hit"); }, 90);
      fxRing(W / 2, H / 2, 26);
      if (killed) SFX.kill(); else SFX.hit();
    }
    hud();
  }

  function reload() {
    var p = G.player;
    var w = WEAPONS[p.weapon];
    if (G.reloading > 0 || p.ammo >= w.mag || p.reserve <= 0) return;
    G.reloading = 1.1;
    G.reloadT = 1.1;
    SFX.reloadOut();
    setTimeout(function () { SFX.reloadIn(); }, 560);
    msg("بيعبّي…", 900);
  }

  function tapReload() {
    var p = G.player, w = WEAPONS[p.weapon];
    if (G.reloading > 0) return;
    if (p.ammo >= w.mag) { SFX.click(); msg("المخزن مليان", 900); return; }
    if (p.reserve <= 0) { SFX.click(); msg("مفيش ذخيرة احتياطية", 1100); return; }
    reload();
  }

  function finishReload() {
    var p = G.player, w = WEAPONS[p.weapon];
    var need = w.mag - p.ammo;
    var take = Math.min(need, p.reserve);
    p.ammo += take; p.reserve -= take;
    p.mags[p.weapon] = p.ammo;
    SFX.rack();
    hud();
  }

  // ---------- weapon slots ----------
  var slotsEl = document.getElementById("slots");
  var SLOT_ICON = { pistol: "🔫", shotgun: "💥", rifle: "🎯" };

  function ownWeapon(key) {
    var p = G.player;
    if (p.owned.indexOf(key) < 0) {
      p.owned.push(key);
      p.mags[key] = WEAPONS[key].mag;
      if (slotsEl) {
        var el = slotsEl.querySelector('[data-w="' + key + '"]');
        if (el) el.classList.add("is-new");
      }
    }
  }

  function switchWeapon(key) {
    var p = G.player;
    if (!WEAPONS[key] || p.owned.indexOf(key) < 0) return;
    if (key === p.weapon) return;
    p.mags[p.weapon] = p.ammo;
    p.weapon = key;
    p.ammo = p.mags[key] != null ? p.mags[key] : WEAPONS[key].mag;
    G.reloading = 0;
    SFX.click();
    msg("خدت " + WEAPONS[key].name, 900);
    hud();
  }

  function renderSlots() {
    if (!slotsEl) return;
    var p = G.player;
    slotsEl.innerHTML = p.owned.map(function (k, i) {
      var w = WEAPONS[k];
      var mag = k === p.weapon ? p.ammo : (p.mags[k] != null ? p.mags[k] : w.mag);
      return '<button type="button" class="zg-slot' + (k === p.weapon ? " is-on" : "") + '" data-w="' + k + '" data-act="weapon" aria-label="' + w.name + '">' +
        '<span class="zg-slot-n">' + ar(i + 1) + "</span>" +
        '<span class="zg-slot-ic">' + (SLOT_ICON[k] || "🔫") + "</span>" +
        '<span class="zg-slot-mag">' + ar(mag) + "</span>" +
        "</button>";
    }).join("");
  }

  function pickup() {
    var near = nearestCrate();
    if (near) { openCrate(near); return; }
    var p = G.player, best = -1, bestD = 1.7;
    for (var i = 0; i < G.loot.length; i++) {
      var d = Math.hypot(G.loot[i].x - p.x, G.loot[i].y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) { msg("مفيش حاجة قريبة", 1200); return; }
    var item = G.loot.splice(best, 1)[0];
    SFX.pickup();
    if (item.type === "ammo") { p.reserve += 24; msg("ذخيرة +٢٤", 1200); }
    else if (item.type === "health") { p.hp = Math.min(100, p.hp + 30); msg("صحة +٣٠", 1200); }
    else if (item.type === "shotgun") { ownWeapon("shotgun"); switchWeapon("shotgun"); msg("خدت الشوزن — بدّل من خانة الأسلحة", 1600); }
    else { ownWeapon("rifle"); switchWeapon("rifle"); msg("خدت الرشاش — بدّل من خانة الأسلحة", 1600); }
    hud();
  }

  function autoPickup() {
    var p = G.player;
    for (var i = G.loot.length - 1; i >= 0; i--) {
      var d = Math.hypot(G.loot[i].x - p.x, G.loot[i].y - p.y);
      if (d < 0.55) {
        var item = G.loot.splice(i, 1)[0];
        SFX.pickup();
        if (item.type === "ammo") { p.reserve += 24; msg("ذخيرة +٢٤", 900); }
        else if (item.type === "health") { p.hp = Math.min(100, p.hp + 30); msg("صحة +٣٠", 900); }
        else if (item.type === "shotgun") { ownWeapon("shotgun"); switchWeapon("shotgun"); msg("خدت الشوزن", 1200); }
        else { ownWeapon("rifle"); switchWeapon("rifle"); msg("خدت الرشاش", 1200); }
        hud();
      }
    }
  }

  function movePlayer(dt, fwd, strafe) {
    var p = G.player;
    var speed = 3.1;
    var dx = Math.cos(p.ang) * fwd + Math.cos(p.ang + Math.PI / 2) * strafe;
    var dy = Math.sin(p.ang) * fwd + Math.sin(p.ang + Math.PI / 2) * strafe;
    var len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    var r = 0.26;
    var nx = p.x + dx * speed * dt;
    if (!solid((nx + Math.sign(dx) * r) | 0, p.y | 0) && !solid(nx | 0, p.y | 0) && !crateBlock(nx, p.y)) p.x = nx;
    var ny = p.y + dy * speed * dt;
    if (!solid(p.x | 0, (ny + Math.sign(dy) * r) | 0) && !solid(p.x | 0, ny | 0) && !crateBlock(p.x, ny)) p.y = ny;
    if (len > 0.1) G.bob += dt * 7;
  }

  function crateBlock(x, y) {
    for (var i = 0; i < G.crates.length; i++) {
      var c = G.crates[i];
      if (Math.hypot(c.x - x, c.y - y) < 0.46) return true;
    }
    return false;
  }

  function updateZombies(dt) {
    var p = G.player;
    for (var i = 0; i < G.zombies.length; i++) {
      var z = G.zombies[i];
      if (z.dead) { z.dead += dt; continue; }
      z.anim += dt * (z.kind === "runner" ? 7 : 4);
      z.hurt = Math.max(0, z.hurt - dt);
      var dist = Math.hypot(p.x - z.x, p.y - z.y);
      z.atk = Math.max(0, (z.atk || 0) - dt);
      if (Math.random() < dt * 0.2) SFX.groan(clamp(1.7 - dist / 14, 0.03, 0.26));
      var tx = p.x, ty = p.y;
      if (dist > 5 || !hasLOS(z.x, z.y, p.x, p.y)) {
        var cx = z.x | 0, cy = z.y | 0;
        var best = -1, bestVal = 1e9;
        for (var k = 0; k < 4; k++) {
          var nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (solid(nx, ny)) continue;
          var v = flow[ny * MAP_W + nx];
          if (v >= 0 && v < bestVal) { bestVal = v; best = k; }
        }
        if (best >= 0) {
          tx = cx + 0.5 + (best === 0 ? 1 : best === 1 ? -1 : 0) * 0.6;
          ty = cy + 0.5 + (best === 2 ? 1 : best === 3 ? -1 : 0) * 0.6;
        }
      }
      var dx = tx - z.x, dy = ty - z.y, dl = Math.hypot(dx, dy) || 1;
      var step = z.speed * dt;
      if (dist > 0.75) {
        var nxp = z.x + (dx / dl) * step, nyp = z.y + (dy / dl) * step;
        if (!solid(nxp | 0, z.y | 0)) z.x = nxp;
        if (!solid(z.x | 0, nyp | 0)) z.y = nyp;
      }
      if (dist < 1.05) {
        z.cd -= dt;
        if (z.cd <= 0) {
          z.cd = 1.1;
          z.atk = 0.34;
          SFX.bite();
          SFX.hurt();
          p.hp -= z.dmg;
          G.damage = 1;
          bumpClass(zgEl && zgEl.querySelector(".zg-vignette"), "is-hit", 460);
          G.shake = Math.min(1, G.shake + 0.5);
          if (p.hp <= 0) { p.hp = 0; gameOver(); }
          hud();
        }
      }
    }
    G.zombies = G.zombies.filter(function (z) { return !(z.dead && z.dead > 1.2); });
  }

  function gameOver() {
    G.over = true; G.running = false;
    SFX.over();
    overLine.textContent = "وصلت للموجة " + ar(G.wave) + " وضربت " + ar(G.player.kills) + " زومبي. نقطك " + ar(G.player.score) + ".";
    overMenu.hidden = false;
  }

  // ---------- render ----------
  function drawSky(horizon) {
    var hy = Math.max(1, horizon);
    var g1 = vctx.createLinearGradient(0, 0, 0, hy);
    g1.addColorStop(0, "#080f1a");
    g1.addColorStop(0.45, "#16243a");
    g1.addColorStop(0.78, "#2c4258");
    g1.addColorStop(1, "#47617a");
    vctx.fillStyle = g1;
    vctx.fillRect(0, 0, W, hy);
    var mx = W * 0.74, my = hy * 0.24;
    var mg = vctx.createRadialGradient(mx, my, 2, mx, my, Math.max(40, W * 0.22));
    mg.addColorStop(0, "rgba(214,232,255,.5)");
    mg.addColorStop(0.35, "rgba(170,205,240,.16)");
    mg.addColorStop(1, "rgba(150,190,240,0)");
    vctx.fillStyle = mg;
    vctx.fillRect(0, 0, W, hy);
    vctx.beginPath();
    vctx.arc(mx, my, Math.max(6, W * 0.028), 0, Math.PI * 2);
    vctx.fillStyle = "rgba(226,238,255,.85)";
    vctx.fill();
  }

  var floorCanvas = null, floorCtx = null, floorImg = null;

  function drawFloor(horizon) {
    var top = Math.max(0, Math.floor(horizon));
    var rows = H - top;
    if (rows <= 2) return;
    var fw = Math.max(1, Math.round(W)), fh = Math.max(1, Math.round(rows / 2));
    if (!floorCanvas) {
      floorCanvas = document.createElement("canvas");
      floorCtx = floorCanvas.getContext("2d");
    }
    if (floorCanvas.width !== fw || floorCanvas.height !== fh) {
      floorCanvas.width = fw; floorCanvas.height = fh;
      floorImg = floorCtx.createImageData(fw, fh);
    }
    var data = floorImg.data;
    var p = G.player;
    var dirX = Math.cos(p.ang), dirY = Math.sin(p.ang);
    var planeX = -dirY * 0.72, planeY = dirX * 0.72;
    var eye = 0.52;
    var tile = 1.7;
    var GMAX = GRASS_SIZE - 1;
    var fogR = 58, fogG = 78, fogB = 92;
    var px = p.x, py = p.y;
    var idx = 0;
    for (var ry = 0; ry < fh; ry++) {
      var sy = top + ry * 2 + 1;
      var dy = sy - horizon;
      if (dy < 1.2) dy = 1.2;
      var d = (eye * H) / dy;
      if (d > 46) d = 46;
      var fog = d / 30; if (fog > 0.92) fog = 0.92;
      var inv = 1 - fog;
      var wx0 = px + d * (dirX - planeX);
      var wy0 = py + d * (dirY - planeY);
      var dxu = d * planeX * 2 / W;
      var dyu = d * planeY * 2 / W;
      var scaleT = GRASS_SIZE / tile;
      for (var rx = 0; rx < fw; rx++) {
        var wxp = wx0 + dxu * rx;
        var wyp = wy0 + dyu * rx;
        var u = ((wxp * scaleT) | 0) & GMAX;
        var v = ((wyp * scaleT) | 0) & GMAX;
        var si = ((v << 7) + u) << 2;
        data[idx] = GRASS_PX[si] * inv + fogR * fog;
        data[idx + 1] = GRASS_PX[si + 1] * inv + fogG * fog;
        data[idx + 2] = GRASS_PX[si + 2] * inv + fogB * fog;
        data[idx + 3] = 255;
        idx += 4;
      }
    }
    floorCtx.putImageData(floorImg, 0, 0);
    vctx.imageSmoothingEnabled = true;
    vctx.drawImage(floorCanvas, 0, top, W, rows);
  }

  function render() {
    var p = G.player;
    var dirX = Math.cos(p.ang), dirY = Math.sin(p.ang);
    var planeX = -dirY * 0.72, planeY = dirX * 0.72;
    var horizon = H * 0.54 + p.pitch + (G.kickPitch || 0) + Math.sin(G.bob) * 2 + (Math.random() - 0.5) * G.shake * 3;

    camView.px = p.x; camView.py = p.y;
    camView.dirX = dirX; camView.dirY = dirY;
    camView.planeX = planeX; camView.planeY = planeY;
    camView.horizon = horizon;

    drawSky(horizon);
    drawFloor(horizon);

    for (var x = 0; x < W; x++) {
      var camX = (2 * x) / W - 1;
      var rayX = dirX + planeX * camX, rayY = dirY + planeY * camX;
      var mapX = p.x | 0, mapY = p.y | 0;
      var dX = Math.abs(1 / (rayX || 1e-6)), dY = Math.abs(1 / (rayY || 1e-6));
      var stepX = rayX < 0 ? -1 : 1, stepY = rayY < 0 ? -1 : 1;
      var sideX = rayX < 0 ? (p.x - mapX) * dX : (mapX + 1 - p.x) * dX;
      var sideY = rayY < 0 ? (p.y - mapY) * dY : (mapY + 1 - p.y) * dY;
      var side = 0, tileId = 0, guard = 0;
      while (guard++ < 220) {
        if (sideX < sideY) { sideX += dX; mapX += stepX; side = 0; }
        else { sideY += dY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= MAP_W || mapY >= MAP_H) { tileId = 2; break; }
        tileId = map[mapY * MAP_W + mapX];
        if (tileId) break;
      }
      var perp = side === 0 ? (sideX - dX) : (sideY - dY);
      if (perp < 0.05) perp = 0.05;
      zbuf[x] = perp;
      var lineH = (H / perp);
      var startY = horizon - lineH / 2;
      var wallX = side === 0 ? p.y + perp * rayY : p.x + perp * rayX;
      wallX -= Math.floor(wallX);
      var texX = Math.floor(wallX * 64);
      if ((side === 0 && rayX > 0) || (side === 1 && rayY < 0)) texX = 63 - texX;
      var tex = TEX[tileId] || TEX[2];
      var light = clamp(1.25 - perp / 15, 0.16, 1) * (side === 1 ? 0.72 : 1);
      vctx.fillStyle = "#05080c";
      vctx.fillRect(x, startY, 1, lineH);
      vctx.globalAlpha = light;
      vctx.drawImage(tex, texX, 0, 1, 64, x, startY, 1, lineH);
      vctx.globalAlpha = 1;
    }

    drawDecals();

    // sprites: zombies, crates, loot
    var list = [];
    var i, j;
    for (i = 0; i < G.zombies.length; i++) {
      var z = G.zombies[i];
      list.push({
        x: z.x, y: z.y,
        spr: z.atk > 0 ? ZATK[z.kind] : ZSPR[z.kind][Math.floor(z.anim) % 4],
        scale: z.kind === "brute" ? 0.95 : 0.82,
        kind: "z", ref: z, dead: z.dead
      });
    }
    for (i = 0; i < G.crates.length; i++) {
      var cr = G.crates[i];
      list.push({ x: cr.x, y: cr.y, spr: CRATE_SPR[cr.open ? "open" : "closed"], scale: 0.5, kind: "c", ref: cr, dead: 0 });
    }
    for (j = 0; j < G.loot.length; j++) {
      var l = G.loot[j];
      list.push({ x: l.x, y: l.y, spr: LSPR[l.type], scale: 0.34, kind: "l", ref: l, dead: 0 });
    }
    for (i = 0; i < list.length; i++) {
      var dx = list[i].x - p.x, dy = list[i].y - p.y;
      list[i].d = dx * dx + dy * dy;
    }
    list.sort(function (a, b) { return b.d - a.d; });

    // blood pools under dead zombies
    for (i = 0; i < G.zombies.length; i++) {
      var dz = G.zombies[i];
      if (!dz.dead) continue;
      var f = Math.min(1, dz.dead / 0.9);
      var bp = projectWorld(dz.x, dz.y, 0.01);
      if (!bp) continue;
      vctx.globalAlpha = 0.55 * f;
      vctx.fillStyle = "#3c0b0b";
      vctx.beginPath();
      vctx.ellipse(bp.x, bp.y, bp.s * 0.34 * f, bp.s * 0.34 * f * 0.55, 0, 0, Math.PI * 2);
      vctx.fill();
      vctx.globalAlpha = 1;
    }

    var invDet = 1 / (planeX * dirY - dirX * planeY);
    for (var s = 0; s < list.length; s++) {
      var it = list[s];
      var sx = it.x - p.x, sy = it.y - p.y;
      var tX = invDet * (dirY * sx - dirX * sy);
      var tY = invDet * (-planeY * sx + planeX * sy);
      if (tY < 0.25) continue;
      var screenX = Math.round((W / 2) * (1 + tX / tY));
      var squash = it.dead ? Math.min(1, it.dead / 0.9) : 0;
      var spriteH = Math.abs(H / tY) * it.scale * (1 - 0.7 * squash);
      var spriteW = spriteH * (it.spr.width / it.spr.height) * (1 + 0.45 * squash);
      var bottom = horizon + (H / tY) / 2;
      var top = bottom - spriteH;
      var x0 = Math.round(screenX - spriteW / 2);
      var strip = Math.max(2, Math.round(spriteW / 34));
      var alpha = it.kind === "z" ? clamp(1.3 - tY / 18, 0.22, 1) * (1 - 0.75 * squash) : clamp(1.35 - tY / 20, 0.3, 1);
      if (it.kind === "c" && !it.ref.open) {
        var pulse = 0.55 + 0.35 * Math.sin(G.elapsed * 4 + it.x);
        var gp = projectWorld(it.x, it.y, 0.02);
        if (gp) {
          vctx.globalAlpha = 0.35 * pulse;
          vctx.fillStyle = "#ffd479";
          vctx.beginPath();
          vctx.ellipse(gp.x, gp.y, gp.s * 0.42, gp.s * 0.42 * 0.5, 0, 0, Math.PI * 2);
          vctx.fill();
          vctx.globalAlpha = 1;
        }
      }
      vctx.globalAlpha = alpha;
      for (var col = x0; col < x0 + spriteW; col += strip) {
        if (col < 0 || col >= W) continue;
        if (zbuf[col] <= tY) continue;
        var srcX = Math.floor(((col - x0) / spriteW) * it.spr.width);
        var srcW = Math.max(1, Math.floor((strip / spriteW) * it.spr.width));
        vctx.drawImage(it.spr, srcX, 0, srcW, it.spr.height, col, top, strip, spriteH);
      }
      vctx.globalAlpha = 1;
      if (it.kind === "z" && it.ref.hurt > 0 && !it.dead) {
        vctx.save();
        vctx.beginPath();
        vctx.rect(x0, top, spriteW, spriteH);
        vctx.clip();
        var hx = screenX, hy = top + spriteH * 0.42;
        var hg = vctx.createRadialGradient(hx, hy, 2, hx, hy, spriteW * 0.7);
        hg.addColorStop(0, "rgba(255,74,58," + (0.34 * clamp(it.ref.hurt / 0.2, 0, 1)) + ")");
        hg.addColorStop(1, "rgba(255,74,58,0)");
        vctx.fillStyle = hg;
        vctx.fillRect(x0, top, spriteW, spriteH);
        vctx.restore();
      }
    }

    drawParticles();
    drawNums();
    drawMuzzleLight();
    drawGun();
    drawTracers();
    drawSmoke();
    drawShells();
    drawRings();
    drawLowHp();

    if (G.damage > 0.02) {
      var dg = vctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.18, W / 2, H / 2, Math.max(W, H) * 0.62);
      dg.addColorStop(0, "rgba(190,20,20,0)");
      dg.addColorStop(1, "rgba(190,20,20," + (0.7 * G.damage) + ")");
      vctx.fillStyle = dg;
      vctx.fillRect(0, 0, W, H);
    }
  }

  function drawMinimap() {
    var scale = mini.width / MAP_W;
    mctx.clearRect(0, 0, mini.width, mini.height);
    mctx.fillStyle = "rgba(4,8,12,.5)";
    mctx.fillRect(0, 0, mini.width, mini.height);
    for (var y = 0; y < MAP_H; y++) {
      for (var x = 0; x < MAP_W; x++) {
        if (map[y * MAP_W + x]) {
          mctx.fillStyle = "rgba(120,150,180,.55)";
          mctx.fillRect(x * scale, y * scale, scale + 0.4, scale + 0.4);
        }
      }
    }
    G.crates.forEach(function (c) {
      mctx.fillStyle = c.open ? "rgba(150,120,60,.6)" : "#d8b03a";
      mctx.fillRect(c.x * scale - 1.2, c.y * scale - 1.2, 2.8, 2.8);
    });
    G.loot.forEach(function (l) {
      mctx.fillStyle = "#ffe08a";
      mctx.fillRect(l.x * scale - 1, l.y * scale - 1, 2.4, 2.4);
    });
    G.zombies.forEach(function (z) {
      if (z.dead) return;
      mctx.fillStyle = "#ff5a4a";
      mctx.beginPath();
      mctx.arc(z.x * scale, z.y * scale, 1.7, 0, Math.PI * 2);
      mctx.fill();
    });
    var p = G.player;
    mctx.fillStyle = "#8ef0c4";
    mctx.beginPath();
    mctx.arc(p.x * scale, p.y * scale, 2.2, 0, Math.PI * 2);
    mctx.fill();
    mctx.strokeStyle = "#8ef0c4";
    mctx.lineWidth = 1.4;
    mctx.beginPath();
    mctx.moveTo(p.x * scale, p.y * scale);
    mctx.lineTo((p.x + Math.cos(p.ang) * 3) * scale, (p.y + Math.sin(p.ang) * 3) * scale);
    mctx.stroke();
  }

  // ---------- loop ----------
  var last = 0;
  function step(dt) {
    if (!G.running || G.over) return;
    G.elapsed += dt;
    if (G.reloading > 0) {
      G.reloading -= dt;
      if (G.reloading <= 0) finishReload();
    } else if (G.player.ammo <= 0 && G.player.reserve > 0) {
      G.emptyT += dt;
      if (G.emptyT > 0.18) { G.emptyT = 0; reload(); }
    } else if (G.player.ammo > 0) {
      G.emptyT = 0;
    }
    var fwd = 0, strafe = 0;
    if (keys.w) fwd += 1;
    if (keys.s) fwd -= 1;
    if (keys.a) strafe -= 1;
    if (keys.d) strafe += 1;
    if (stick.active) { fwd += -stick.y; strafe += stick.x; }
    if (fwd || strafe) movePlayer(dt, clamp(fwd, -1, 1), clamp(strafe, -1, 1));
    var movedNow = Math.hypot(G.player.x - (G.lastPx || G.player.x), G.player.y - (G.lastPy || G.player.y));
    G.lastPx = G.player.x; G.lastPy = G.player.y;
    G.stepAcc = (G.stepAcc || 0) + movedNow;
    if (G.stepAcc > 1.1) { G.stepAcc = 0; SFX.step(); }
    G.slideT = Math.max(0, (G.slideT || 0) - dt * 15);
    G.pumpT = Math.max(0, (G.pumpT || 0) - dt * 2.6);
    G.kickPitch = (G.kickPitch || 0) * Math.max(0, 1 - dt * 9);
    if (G.player.hp > 0 && G.player.hp < 35) {
      G.hb = (G.hb || 0) + dt;
      if (G.hb > 1.05) { G.hb = 0; SFX.heart(); }
    }
    updateFX(dt);
    if (keys.arrowleft) G.player.ang -= 1.9 * dt;
    if (keys.arrowright) G.player.ang += 1.9 * dt;
    if (look.dx) { G.player.ang += look.dx * 0.0055; look.dx = 0; }
    if (look.dy) { G.player.pitch = clamp(G.player.pitch - look.dy * 0.85, -H * 0.42, H * 0.42); look.dy = 0; }
    if (keys.arrowup) G.player.pitch = clamp(G.player.pitch + 150 * dt, -H * 0.42, H * 0.42);
    if (keys.arrowdown) G.player.pitch = clamp(G.player.pitch - 150 * dt, -H * 0.42, H * 0.42);
    // The gun fires by itself when the crosshair sits on a zombie. Touching
    // the screen only aims; it never pulls the trigger.
    var aimedAt = castHit(G.player.ang, WEAPONS[G.player.weapon].range, 0.1);
    if (aimedAt !== G.onTarget) {
      G.onTarget = aimedAt;
      if (cross) cross.classList.toggle("is-target", !!aimedAt);
    }
    if (firing || aimedAt) shoot();
    G.flowTimer -= dt;
    if (G.flowTimer <= 0) { G.flowTimer = 0.4; computeFlow(G.player.x, G.player.y); }
    updateZombies(dt);
    autoPickup();
    G.shake = Math.max(0, G.shake - dt * 3.2);
    G.flash = Math.max(0, G.flash - dt * 9);
    G.damage = Math.max(0, G.damage - dt * 2.6);
    G.recoil = Math.max(0, G.recoil - dt * 6);
    if (G.reloadT > 0) G.reloadT = Math.max(0, G.reloadT - dt);
    updateParticles(dt);
    var nearNow = nearestCrate();
    if (nearNow !== G.nearCrate) {
      G.nearCrate = nearNow;
      if (useBtn) {
        useBtn.textContent = nearNow ? "افتح الصندوق" : "التقاط";
        useBtn.classList.toggle("is-hot", !!nearNow);
      }
      if (nearNow) msg("فيه صندوق قريب — اضغط «افتح الصندوق»", 1600);
    }
    if (!G.over && G.zombies.filter(function (z) { return !z.dead; }).length === 0) {
      if (!G.waveClearShown) {
        G.waveClearShown = true;
        if (G.wave > 0) { msg("الموجة خلصت", 1600); SFX.pickup(); }
      }
      G.nextWaveIn -= dt;
      if (G.nextWaveIn <= 0) { startWave(G.wave + 1); G.nextWaveIn = 4; }
    }
    hud();
  }

  var frameMs = 16;
  function loop(ts) {
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    step(dt);
    if (G.running) {
      render();
      drawMinimap();
    }
    requestAnimationFrame(loop);
  }

  // ---------- input ----------
  var keys = {}, firing = false, stick = { active: false, x: 0, y: 0 }, look = { active: false, dx: 0, dy: 0 };
  window.addEventListener("keydown", function (e) {
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (k === " " || k === "spacebar") { firing = true; e.preventDefault(); }
    if (k === "r") reload();
    if (k === "e") pickup();
    if (k === "1" || k === "2" || k === "3") switchWeapon(G.player.owned[+k - 1]);
  });
  window.addEventListener("keyup", function (e) {
    var k = e.key.toLowerCase();
    keys[k] = false;
    if (k === " " || k === "spacebar") firing = false;
  });

  var stickEl = document.getElementById("stick"), knob = document.getElementById("knob");
  function stickStart(ev) {
    stick.active = true;
    stickMove(ev);
    stickEl.setPointerCapture(ev.pointerId);
  }
  function stickMove(ev) {
    var r = stickEl.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = (ev.clientX - cx) / (r.width / 2), dy = (ev.clientY - cy) / (r.height / 2);
    var len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    stick.x = dx; stick.y = dy;
    knob.style.transform = "translate(" + dx * 26 + "px," + dy * 26 + "px)";
  }
  function stickEnd() {
    stick.active = false; stick.x = 0; stick.y = 0;
    knob.style.transform = "translate(0,0)";
  }
  stickEl.addEventListener("pointerdown", stickStart);
  stickEl.addEventListener("pointermove", function (ev) { if (stick.active) stickMove(ev); });
  stickEl.addEventListener("pointerup", stickEnd);
  stickEl.addEventListener("pointercancel", stickEnd);

  // One finger aims and shoots: drag anywhere on the play area and the gun
  // keeps firing while your finger is down. A second finger taps to reload,
  // so nothing has to be lifted off the screen.
  var aimId = null, press = null;

  function inControl(t) {
    return !!(t && t.closest && t.closest("#stick, .zg-btns, .zg-slots, .zg-menu, .zg-rotate, .zg-back, .zg-snd, a"));
  }

  function startAim(id, x, y) {
    aimId = id;
    look.active = true;
    look.lastX = x;
    look.lastY = y;
    look.dx = 0;
    look.dy = 0;
  }

  function endAim(ev) {
    if (!look.active) return;
    if (ev && ev.pointerId !== undefined && ev.pointerId !== aimId) return;
    aimId = null;
    look.active = false;
    firing = false;
  }

  function onDown(ev) {
    SFX.unlock();
    if (!G.running || G.over) return;
    if (inControl(ev.target)) {
      var slot = ev.target.closest && ev.target.closest("[data-act=weapon]");
      if (slot) { ev.preventDefault(); switchWeapon(slot.getAttribute("data-w")); return; }
      var btn = ev.target.closest && ev.target.closest(".zg-btns button");
      if (btn) {
        ev.preventDefault();
        press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, act: btn.getAttribute("data-act") };
      }
      return;
    }
    ev.preventDefault();
    if (look.active && aimId !== null) { tapReload(); return; }
    startAim(ev.pointerId, ev.clientX, ev.clientY);
  }

  function onMove(ev) {
    if (press && ev.pointerId === press.id) {
      if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 10) {
        press = null;
        startAim(ev.pointerId, ev.clientX, ev.clientY);
      }
      return;
    }
    if (!look.active || ev.pointerId !== aimId) return;
    look.dx += ev.clientX - (look.lastX === undefined ? ev.clientX : look.lastX);
    look.dy += ev.clientY - (look.lastY === undefined ? ev.clientY : look.lastY);
    look.lastX = ev.clientX;
    look.lastY = ev.clientY;
  }

  function onUp(ev) {
    if (press && ev.pointerId === press.id) {
      var act = press.act;
      press = null;
      if (act === "reload") tapReload();
      else if (act === "use") pickup();
      return;
    }
    endAim(ev);
  }

  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", function (ev) {
    if (press && ev.pointerId === press.id) press = null;
    endAim(ev);
  }, true);
  window.addEventListener("blur", function () { press = null; endAim(); });
  function isLandscape() { return window.innerWidth > window.innerHeight; }
  var rotateDismissed = false;
  function showRotate(on) { if (rotateEl) rotateEl.hidden = !on; }
  function goLandscape() {
    var el = document.documentElement;
    var lock = function () {
      try {
        if (screen.orientation && screen.orientation.lock) {
          var r = screen.orientation.lock("landscape");
          if (r && r.catch) r.catch(function () {});
        }
      } catch (e) {}
    };
    try {
      if (el.requestFullscreen && !document.fullscreenElement) {
        var res = el.requestFullscreen({ navigationUI: "hide" });
        if (res && res.then) res.then(lock, lock);
        else lock();
      } else lock();
    } catch (e) { lock(); }
    setTimeout(function () { if (!rotateDismissed) showRotate(!isLandscape()); }, 700);
  }
  if (rotateSkip) rotateSkip.addEventListener("click", function () { rotateDismissed = true; showRotate(false); });
  window.addEventListener("orientationchange", function () { setTimeout(function () { showRotate(!isLandscape()); }, 250); });
  window.addEventListener("resize", function () { if (G.running && !G.over && !rotateDismissed) showRotate(!isLandscape()); });

  if (!isLandscape()) setTimeout(function () { if (!rotateDismissed) showRotate(true); }, 60);
  document.addEventListener("pointerdown", function once() {
    document.removeEventListener("pointerdown", once);
    if (!isLandscape()) goLandscape();
  });

  function beginPlay() {
    SFX.unlock();
    goLandscape();
    startGame();
    // If the phone still refuses to run audio, say so instead of staying silent.
    setTimeout(function () { if (!SFX.ready()) msg("الصوت مقفول — دوس على 🔊 فوق", 2400); }, 1300);
  }
  document.getElementById("startBtn").addEventListener("click", function () { beginPlay(); });
  document.getElementById("againBtn").addEventListener("click", function () { beginPlay(); });

  // Any first touch, click or key unlocks sound, and later touches wake the
  // audio context again if the phone suspended it (background, call, lock).
  ["pointerdown", "touchstart", "touchend", "click", "keydown"].forEach(function (ev) {
    window.addEventListener(ev, function () { SFX.unlock(); }, { capture: true, passive: true });
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) SFX.unlock(); });
  window.addEventListener("focus", function () { SFX.unlock(); });

  var buildTag = document.getElementById("buildTag");
  if (buildTag) buildTag.textContent = "v" + BUILD;

  var sndBtn = document.getElementById("sndBtn");
  function paintSnd() {
    if (!sndBtn) return;
    sndBtn.textContent = SFX.isOn() ? "🔊" : "🔇";
    sndBtn.classList.toggle("is-off", !SFX.isOn());
  }
  if (sndBtn) {
    sndBtn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      SFX.toggle();
      paintSnd();
    });
    paintSnd();
  }

  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
  hud();

  if (location.hash === "#touchtest") {
    setTimeout(function () {
      startGame();
      function pe(type, x, y, id, target) {
        var ev = new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: "touch", isPrimary: id === 11 });
        (target || document).dispatchEvent(ev);
        return ev;
      }
      var cx = Math.round(window.innerWidth * 0.7), cy = Math.round(window.innerHeight * 0.55);
      var ang0 = G.player.ang;
      G.zombies.length = 0;
      pe("pointerdown", cx, cy, 11);
      var aims = look.active === true;
      var noTrigger = firing === false;
      pe("pointermove", cx + 90, cy, 11);
      step(0.016);
      var turned = Math.abs(G.player.ang - ang0) > 0.05;
      var ammo0 = G.player.ammo;
      for (var i = 0; i < 40; i++) step(0.03);
      var idleNoShot = G.player.ammo === ammo0 && G.reloading === 0;
      // put a zombie on the crosshair: the gun has to fire by itself, finger still down
      var tz = spawnZombie("walker", { x: G.player.x + Math.cos(G.player.ang) * 3, y: G.player.y + Math.sin(G.player.ang) * 3 });
      tz.hp = 99999;
      var ammo1 = G.player.ammo;
      for (var j2 = 0; j2 < 20; j2++) step(0.03);
      var autoFire = G.player.ammo < ammo1;
      G.player.ammo = 1; G.player.reserve = 30; G.reloading = 0;
      pe("pointerdown", cx - 120, cy - 60, 12);
      var reloaded = G.reloading > 0;
      var stillAiming = look.active === true && firing === false;
      pe("pointerup", cx - 120, cy - 60, 12);
      var aimKept = look.active === true;
      pe("pointerup", cx + 90, cy, 11);
      var released = look.active === false;
      G.zombies.length = 0;
      G.reloading = 0; G.player.ammo = 14;
      var btn = document.getElementById("reloadBtn");
      var br = btn.getBoundingClientRect();
      pe("pointerdown", br.left + br.width / 2, br.top + br.height / 2, 13, btn);
      pe("pointermove", br.left + br.width / 2 - 60, br.top + br.height / 2 - 40, 13, document);
      step(0.016);
      var btnDragAims = look.active === true && G.reloading === 0;
      pe("pointerup", br.left + br.width / 2 - 60, br.top + br.height / 2 - 40, 13, document);
      G.player.ammo = 3; G.reloading = 0;
      pe("pointerdown", br.left + br.width / 2, br.top + br.height / 2, 14, btn);
      pe("pointerup", br.left + br.width / 2, br.top + br.height / 2, 14, btn);
      var btnTapReloads = G.reloading > 0;
      var all = [aims, noTrigger, turned, idleNoShot, autoFire, reloaded, stillAiming, aimKept, released, btnDragAims, btnTapReloads];
      var ok = all.every(Boolean);
      document.title = "TOUCHTEST " + (ok ? "OK" : "FAIL") + " " + all.map(function (v) { return v ? "1" : "0"; }).join("");
      console.log("[touch-autotest]", all.join(","));
    }, 500);
  }

  if (location.hash === "#audiotest") {
    setTimeout(function () {
      SFX.unlock();
      var c = SFX.ctx();
      if (!c) { document.title = "AUDIOTEST NOCTX"; return; }
      var an = c.createAnalyser();
      an.fftSize = 2048;
      try { SFX.master().connect(an); } catch (e) {}
      var buf = new Float32Array(an.fftSize);
      SFX.shot("pistol");
      var peak = 0, ticks = 0;
      var t = setInterval(function () {
        an.getFloatTimeDomainData(buf);
        for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i]); if (v > peak) peak = v; }
        if (++ticks > 30) {
          clearInterval(t);
          var ok = peak > 0.004 && c.state === "running" && SFX.isOn();
          document.title = "AUDIOTEST " + (ok ? "OK" : "FAIL") + " state:" + c.state +
            " gain:" + SFX.master().gain.value.toFixed(2) + " peak:" + peak.toFixed(4) +
            " on:" + SFX.isOn() + " build:" + BUILD;
          console.log("[audiotest]", document.title);
        }
      }, 40);
    }, 400);
  }

  if (location.hash === "#buildtest") {
    setTimeout(function () {
      var sc = document.querySelector('script[src*="zombie.js"]');
      document.title = "BUILDTEST build:" + BUILD +
        " src:" + (sc ? sc.getAttribute("src") : "none") +
        " badge:" + (buildTag ? buildTag.textContent : "none") +
        " css:" + ((document.querySelector('link[href*="zombie.css"]') || {}).getAttribute ? document.querySelector('link[href*="zombie.css"]').getAttribute("href") : "none");
    }, 250);
  }

  window.__zg = {
    build: BUILD,
    G: G, start: startGame, step: step, shoot: shoot, spawnZombie: spawnZombie, map: map, solid: solid,
    SFX: SFX, FX: FX, drawGun: drawGun, projectWorld: projectWorld, castHit: castHit,
    pickup: pickup, reload: reload, render: render, crates: function () { return G.crates; },
    openCrate: openCrate, nearestCrate: nearestCrate, landscape: goLandscape, interiors: interiors
  };

  function debugCrate(open) {
    startGame();
    var p = G.player;
    var c = G.crates.filter(function (k) { return !k.open; })[0];
    if (!c) { document.title = "CRATETEST none"; return; }
    var ang = 0, found = false;
    for (var a = 0; a < 24 && !found; a++) {
      var test = a * Math.PI / 12;
      var tx = c.x - Math.cos(test) * 1.5, ty = c.y - Math.sin(test) * 1.5;
      if (!solid(tx | 0, ty | 0) && !solid((tx + Math.cos(test) * 0.4) | 0, (ty + Math.sin(test) * 0.4) | 0)) {
        p.x = tx; p.y = ty; ang = test; found = true;
      }
    }
    p.ang = ang;
    p.pitch = 0;
    G.zombies.length = 0;
    for (var i = 0; i < 3; i++) {
      var sx = c.x + Math.cos(ang) * 8 + Math.cos(ang + Math.PI / 2) * (i - 1) * 2.2;
      var sy = c.y + Math.sin(ang) * 8 + Math.sin(ang + Math.PI / 2) * (i - 1) * 2.2;
      if (!solid(sx | 0, sy | 0)) spawnZombie(i === 1 ? "runner" : "walker", { x: sx, y: sy });
    }
    if (open) { openCrate(c); step(0.05); }
    step(0.05);
    render();
    document.title = "CRATETEST crates:" + G.crates.length + " near:" + (nearestCrate() ? "yes" : "no") +
      " open:" + (open ? "yes" : "no") + " use:" + (useBtn ? useBtn.textContent : "-");
    console.log("[crate-test]", G.crates.length, "crates,", interiors.length, "interiors, near:", !!nearestCrate());
  }

  if (location.hash === "#perf") {
    setTimeout(function () {
      startGame();
      for (var i = 0; i < 6; i++) {
        var s3 = { x: G.player.x + Math.cos(i) * 3.5, y: G.player.y + Math.sin(i) * 3.5 };
        if (!solid(s3.x | 0, s3.y | 0)) spawnZombie("walker", s3);
      }
      var t0 = performance.now();
      for (var k = 0; k < 80; k++) { G.player.ang += 0.01; render(); }
      var ms = (performance.now() - t0) / 80;
      document.title = "PERF " + ms.toFixed(2) + "ms " + W + "x" + H;
      console.log("[perf]", ms.toFixed(2), "ms/frame at", W + "x" + H);
    }, 300);
  }

  if (location.hash === "#crate") {
    setTimeout(function () { debugCrate(false); }, 300);
  }
  if (location.hash === "#crateopen") {
    setTimeout(function () { debugCrate(true); }, 300);
  }
  if (location.hash === "#pitch") {
    setTimeout(function () {
      startGame();
      G.player.pitch = -Math.round(H * 0.28);
      for (var i = 0; i < 4; i++) {
        var s2 = { x: G.player.x + Math.cos(i * 1.6) * 4, y: G.player.y + Math.sin(i * 1.6) * 4 };
        if (!solid(s2.x | 0, s2.y | 0)) spawnZombie(i % 2 ? "runner" : "walker", s2);
      }
      render();
      document.title = "PITCHTEST " + G.player.pitch;
    }, 300);
  }

  if (location.hash === "#autotest") {
    setTimeout(function () {
      startGame();
      var p = G.player;
      // clear zombies, then place one right in front of the player
      G.zombies.length = 0;
      var dir = 0, found = false;
      for (var a = 0; a < 32 && !found; a++) {
        var ang = a * Math.PI / 16;
        var tx = p.x + Math.cos(ang) * 2.2, ty = p.y + Math.sin(ang) * 2.2;
        if (!solid(tx | 0, ty | 0)) { dir = ang; found = true; }
      }
      p.ang = dir;
      var z = spawnZombie("walker", { x: p.x + Math.cos(dir) * 2.2, y: p.y + Math.sin(dir) * 2.2 });
      var hp0 = z.hp;
      for (var i = 0; i < 4; i++) { step(0.3); shoot(); }
      var damaged = z.hp < hp0;
      var ammoUsed = 12 - p.ammo;
      var waves = G.wave;
      step(0.2); render();
      spawnZombie("walker", { x: p.x + Math.cos(dir) * 3.6, y: p.y + Math.sin(dir) * 3.6 });
      spawnZombie("brute", { x: p.x + Math.cos(dir + 0.35) * 5.4, y: p.y + Math.sin(dir + 0.35) * 5.4 });
      G.loot.push({ x: p.x + Math.cos(dir - 0.3) * 2.4, y: p.y + Math.sin(dir - 0.3) * 2.4, type: "ammo" });
      render(); drawMinimap();
      var ok = damaged && ammoUsed > 0;
      document.title = "ZGAUTOTEST " + (ok ? "OK" : "FAIL") + " hp:" + Math.round(z.hp) + "/" + hp0 + " shots:" + ammoUsed + " wave:" + waves;
      console.log("[zg-autotest]", ok ? "OK" : "FAIL", "zombie hp", Math.round(z.hp), "of", hp0, "shots", ammoUsed);
    }, 350);
  }
})();
