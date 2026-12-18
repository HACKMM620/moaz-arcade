/* zombie.js — 3D raycasting zombie shooter for لمه */
(function () {
  "use strict";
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
    var skin = kind === "brute" ? "#6e8f55" : kind === "runner" ? "#a3c67c" : "#82a869";
    var cloth = kind === "brute" ? "#2a2230" : kind === "runner" ? "#3c2b20" : "#242c36";
    var wide = kind === "brute" ? 1.25 : 1;
    var sw = frame ? 4 : -4;
    // legs
    g.fillStyle = "#1b2028";
    g.fillRect(20 - sw, 52, 7, 26);
    g.fillRect(29 + sw, 52, 7, 26);
    // torso
    g.fillStyle = cloth;
    g.beginPath();
    g.moveTo(14 * wide + 14 * (1 - wide), 26);
    g.lineTo(42 * wide + 14 * (1 - wide), 26);
    g.lineTo(40, 56); g.lineTo(16, 56);
    g.closePath(); g.fill();
    // arms out front
    g.fillStyle = skin;
    g.fillRect(2, 30 + sw, 16, 8);
    g.fillRect(38, 30 - sw, 16, 8);
    g.fillRect(0, 28 + sw, 7, 11);
    g.fillRect(49, 28 - sw, 7, 11);
    // head
    g.fillStyle = skin;
    g.beginPath(); g.arc(28, 18, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(0,0,0,.35)";
    g.beginPath(); g.arc(23, 16, 3.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(33, 16, 3.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ff4b3a";
    g.beginPath(); g.arc(23, 16, 1.6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(33, 16, 1.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#3a1414";
    g.fillRect(23, 24, 10, 3);
    // blood stains
    g.fillStyle = "rgba(150,25,25,.55)";
    g.fillRect(20, 36, 9, 6);
    g.fillRect(31, 44, 6, 5);
    return c;
  }
  var ZSPR = {
    walker: [makeZombie("walker", 0), makeZombie("walker", 1)],
    runner: [makeZombie("runner", 0), makeZombie("runner", 1)],
    brute: [makeZombie("brute", 0), makeZombie("brute", 1)]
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
    pistol: { name: "مسدس", dmg: 34, spread: 0.03, pellets: 1, mag: 12, rate: 0.26, range: 20 },
    shotgun: { name: "شوزن", dmg: 20, spread: 0.2, pellets: 6, mag: 6, rate: 0.8, range: 12 },
    rifle: { name: "رشاش", dmg: 22, spread: 0.06, pellets: 1, mag: 30, rate: 0.1, range: 24 }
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
    var rec = G.recoil;
    var rel = G.reloadT > 0 ? Math.sin(Math.min(1, (1.1 - G.reloadT) / 1.1) * Math.PI) : 0;
    var scale = Math.max(0.95, Math.min(2.1, H / 210));
    var cx = W * 0.64 + Math.cos(G.bob * 0.9) * 3 * scale;
    var cy = H + 14 - Math.abs(Math.sin(G.bob * 0.9)) * 4 * scale + rec * 12 * scale + rel * 34 * scale;
    var tip = p.weapon === "shotgun" ? 96 : p.weapon === "rifle" ? 104 : 84;

    vctx.save();
    vctx.translate(cx, cy);
    vctx.rotate(-0.22 + rec * 0.07);
    vctx.scale(scale, scale);

    var metal = vctx.createLinearGradient(-14, -90, 16, 0);
    metal.addColorStop(0, "#7e90a6");
    metal.addColorStop(0.32, "#4e5f72");
    metal.addColorStop(0.72, "#28323e");
    metal.addColorStop(1, "#151c25");

    // hand + grip
    vctx.save();
    vctx.translate(3, -20);
    vctx.rotate(0.3);
    vctx.fillStyle = "#2b3644";
    vctx.fillRect(-10, 0, 20, 38);
    vctx.fillStyle = "#a4805f";
    vctx.beginPath();
    vctx.ellipse(0, 16, 15, 20, 0, 0, Math.PI * 2);
    vctx.fill();
    vctx.fillStyle = "#8a6a4f";
    vctx.beginPath();
    vctx.ellipse(-4, 4, 12, 12, 0, 0, Math.PI * 2);
    vctx.fill();
    vctx.restore();

    if (p.weapon === "shotgun") {
      vctx.fillStyle = metal;
      vctx.fillRect(-10, -92, 20, 78);
      vctx.fillStyle = "#8a6234";
      vctx.fillRect(-15, -42, 30, 20);
      vctx.fillStyle = "#3a4552";
      vctx.fillRect(-8, -104, 16, 16);
      vctx.fillStyle = "rgba(255,255,255,.14)";
      vctx.fillRect(-3, -96, 4, 70);
    } else if (p.weapon === "rifle") {
      vctx.fillStyle = metal;
      vctx.fillRect(-11, -96, 22, 84);
      vctx.fillStyle = "#3a4552";
      vctx.fillRect(-7, -110, 14, 18);
      vctx.fillStyle = "#2f4a30";
      vctx.fillRect(-16, -38, 32, 26);
      vctx.fillStyle = "rgba(255,255,255,.14)";
      vctx.fillRect(-3, -100, 4, 74);
    } else {
      // trigger guard
      vctx.strokeStyle = "#3d4a5a";
      vctx.lineWidth = 3;
      vctx.beginPath();
      vctx.arc(0, -24, 10, 0.2, Math.PI - 0.2);
      vctx.stroke();
      // slide
      vctx.fillStyle = metal;
      vctx.fillRect(-12, -64, 24, 42);
      // barrel
      vctx.fillStyle = "#1b242f";
      vctx.fillRect(-8, -80, 16, 18);
      vctx.fillStyle = "#66788c";
      vctx.fillRect(-8, -84, 16, 5);
      vctx.fillStyle = "rgba(255,255,255,.16)";
      vctx.fillRect(-9, -60, 4, 34);
      vctx.fillStyle = "rgba(0,0,0,.25)";
      vctx.fillRect(6, -60, 5, 34);
    }
    vctx.restore();

    if (G.flash > 0.05) {
      var tipY = cy - tip * scale * Math.cos(0.22);
      var tipX = cx + tip * scale * Math.sin(0.22);
      var fr = (30 + Math.random() * 14) * scale;
      var fg = vctx.createRadialGradient(tipX, tipY, 1, tipX, tipY, fr);
      fg.addColorStop(0, "rgba(255,246,210," + (0.95 * G.flash) + ")");
      fg.addColorStop(0.4, "rgba(255,206,110," + (0.7 * G.flash) + ")");
      fg.addColorStop(1, "rgba(255,150,60,0)");
      vctx.fillStyle = fg;
      vctx.beginPath();
      vctx.arc(tipX, tipY, fr, 0, Math.PI * 2);
      vctx.fill();
    }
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

  function castHit(ang, range) {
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
      var radius = z.kind === "brute" ? 0.55 : 0.42;
      if (perp > radius) continue;
      if (!hasLOS(px, py, z.x, z.y)) continue;
      best = z; bestD = along;
    }
    return best;
  }

  function shoot() {
    var p = G.player;
    if (!G.running || G.over) return;
    // Firing is never blocked: a reload in progress or a crate being opened
    // does not take the trigger away.
    var w = WEAPONS[p.weapon];
    if (G.elapsed - G.lastShot < w.rate) return;
    if (p.ammo <= 0) {
      msg("المخزن فاضي — بيعبّي…", 800);
      return;
    }
    G.lastShot = G.elapsed;
    p.ammo--;
    p.mags[p.weapon] = p.ammo;
    G.shake = Math.min(1, G.shake + (p.weapon === "shotgun" ? 0.9 : 0.35));
    G.flash = 1;
    G.recoil = Math.min(1, G.recoil + (p.weapon === "shotgun" ? 1 : 0.55));
    var hitAny = false;
    for (var pellet = 0; pellet < w.pellets; pellet++) {
      var ang = p.ang + (Math.random() - 0.5) * w.spread * 2;
      var z = castHit(ang, w.range);
      if (z) {
        z.hp -= w.dmg;
        z.hurt = 0.18;
        hitAny = true;
        spawnParticles(z.x, z.y, 0.75, 7, "#b3261e", 1.8, 2.4);
        spawnParticles(z.x, z.y, 0.75, 3, "#7d140f", 1.2, 1.6);
        addNum(z.x, z.y, 0.4, w.dmg, "#ffb4a8");
        if (z.hp <= 0) {
          z.dead = 0.0001;
          spawnParticles(z.x, z.y, 0.6, 14, "#b3261e", 2.4, 2.6);
          p.kills++;
          p.score += z.kind === "brute" ? 45 : z.kind === "runner" ? 18 : 12;
          addNum(z.x, z.y, 1.0, z.kind === "brute" ? 45 : z.kind === "runner" ? 18 : 12, "#8ef0c4");
          if (Math.random() < 0.35) G.loot.push({ x: z.x, y: z.y, type: Math.random() < 0.7 ? "ammo" : "health" });
        }
      }
    }
    if (hitAny) {
      cross.classList.add("is-hit");
      setTimeout(function () { cross.classList.remove("is-hit"); }, 90);
    }
    hud();
  }

  function reload() {
    var p = G.player;
    var w = WEAPONS[p.weapon];
    if (G.reloading > 0 || p.ammo >= w.mag || p.reserve <= 0) return;
    G.reloading = 1.1;
    G.reloadT = 1.1;
    msg("بيعبّي…", 900);
  }

  function tapReload() {
    var p = G.player, w = WEAPONS[p.weapon];
    if (G.reloading > 0) return;
    if (p.ammo >= w.mag) { msg("المخزن مليان", 900); return; }
    if (p.reserve <= 0) { msg("مفيش ذخيرة احتياطية", 1100); return; }
    reload();
  }

  function finishReload() {
    var p = G.player, w = WEAPONS[p.weapon];
    var need = w.mag - p.ammo;
    var take = Math.min(need, p.reserve);
    p.ammo += take; p.reserve -= take;
    p.mags[p.weapon] = p.ammo;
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
    var horizon = H * 0.54 + p.pitch + Math.sin(G.bob) * 2 + (Math.random() - 0.5) * G.shake * 3;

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

    // sprites: zombies, crates, loot
    var list = [];
    var i, j;
    for (i = 0; i < G.zombies.length; i++) {
      var z = G.zombies[i];
      list.push({
        x: z.x, y: z.y,
        spr: ZSPR[z.kind][Math.floor(z.anim) % 2],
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
        vctx.fillStyle = "rgba(255,60,60,.3)";
        vctx.fillRect(x0, top, spriteW, spriteH);
      }
    }

    drawParticles();
    drawNums();
    drawGun();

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
    if (keys.arrowleft) G.player.ang -= 1.9 * dt;
    if (keys.arrowright) G.player.ang += 1.9 * dt;
    if (look.dx) { G.player.ang += look.dx * 0.0055; look.dx = 0; }
    if (look.dy) { G.player.pitch = clamp(G.player.pitch - look.dy * 0.85, -H * 0.42, H * 0.42); look.dy = 0; }
    if (keys.arrowup) G.player.pitch = clamp(G.player.pitch + 150 * dt, -H * 0.42, H * 0.42);
    if (keys.arrowdown) G.player.pitch = clamp(G.player.pitch - 150 * dt, -H * 0.42, H * 0.42);
    // Fire by itself whenever the crosshair is on a zombie; dragging still aims.
    var aimedAt = castHit(G.player.ang, WEAPONS[G.player.weapon].range);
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
    return !!(t && t.closest && t.closest("#stick, .zg-btns, .zg-slots, .zg-menu, .zg-rotate, .zg-back, a"));
  }

  function startAim(id, x, y) {
    aimId = id;
    look.active = true;
    look.lastX = x;
    look.lastY = y;
    look.dx = 0;
    look.dy = 0;
    firing = true;
  }

  function endAim(ev) {
    if (!look.active) return;
    if (ev && ev.pointerId !== undefined && ev.pointerId !== aimId) return;
    aimId = null;
    look.active = false;
    firing = false;
  }

  function onDown(ev) {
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

  document.getElementById("startBtn").addEventListener("click", function () { goLandscape(); startGame(); });
  document.getElementById("againBtn").addEventListener("click", function () { goLandscape(); startGame(); });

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
      pe("pointerdown", cx, cy, 11);
      var aims = look.active === true;
      var fires = firing === true;
      pe("pointermove", cx + 90, cy, 11);
      step(0.016);
      var turned = Math.abs(G.player.ang - ang0) > 0.05;
      var ammo0 = G.player.ammo;
      for (var i = 0; i < 40; i++) step(0.03);
      var shot = G.player.ammo < ammo0 || G.reloading > 0;
      G.player.ammo = 1; G.player.reserve = 30; G.reloading = 0;
      pe("pointerdown", cx - 120, cy - 60, 12);
      var reloaded = G.reloading > 0;
      var stillAiming = look.active === true && firing === true;
      pe("pointerup", cx - 120, cy - 60, 12);
      var aimKept = look.active === true;
      pe("pointerup", cx + 90, cy, 11);
      var released = firing === false;
      G.reloading = 0; G.player.ammo = 12;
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
      var all = [aims, fires, turned, shot, reloaded, stillAiming, aimKept, released, btnDragAims, btnTapReloads];
      var ok = all.every(Boolean);
      document.title = "TOUCHTEST " + (ok ? "OK" : "FAIL") + " " + all.map(function (v) { return v ? "1" : "0"; }).join("");
      console.log("[touch-autotest]", all.join(","));
    }, 500);
  }

  window.__zg = {
    G: G, start: startGame, step: step, shoot: shoot, spawnZombie: spawnZombie, map: map, solid: solid,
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
