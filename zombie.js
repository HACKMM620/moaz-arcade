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
  function generateMap(seed) {
    var rnd = mulberry32(seed);
    var x, y, i;
    map.fill(0);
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
    player: { x: 32.5, y: 32.5, ang: 0, hp: 100, ammo: 12, reserve: 60, weapon: "pistol", score: 0, kills: 0 },
    zombies: [], loot: [], wave: 0, nextWaveIn: 0, running: false, over: false,
    lastShot: 0, reloading: 0, bob: 0, shake: 0, flash: 0, damage: 0, flowTimer: 0, rnd: mulberry32(1337), elapsed: 0
  };

  var W = 480, H = 300, zbuf = new Float32Array(1024);
  function resize() {
    var cw = view.clientWidth || window.innerWidth;
    var ch = view.clientHeight || window.innerHeight;
    var scale = Math.min(1, Math.max(0.45, 480 / Math.max(cw, 1)));
    W = Math.max(220, Math.round(cw * scale));
    H = Math.max(160, Math.round(ch * scale));
    view.width = W; view.height = H;
    zbuf = new Float32Array(W + 4);
  }

  function msg(text, ms) {
    msgEl.textContent = text;
    msgEl.classList.add("is-on");
    clearTimeout(msgEl._t);
    msgEl._t = setTimeout(function () { msgEl.classList.remove("is-on"); }, ms || 2200);
  }

  function hud() {
    var p = G.player;
    hpFill.style.width = clamp(p.hp, 0, 100) + "%";
    hpText.textContent = ar(clamp(p.hp, 0, 100));
    ammoText.textContent = ar(p.ammo);
    reserveText.textContent = ar(p.reserve);
    waveText.textContent = ar(Math.max(1, G.wave));
    scoreText.textContent = ar(p.score);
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
    G.player = { x: start.x, y: start.y, ang: nearAng, hp: 100, ammo: 12, reserve: 60, weapon: "pistol", score: 0, kills: 0 };
    G.zombies = []; G.loot = []; G.wave = 0; G.nextWaveIn = 0.8;
    G.running = true; G.over = false; G.reloading = 0; G.lastShot = 0;
    G.elapsed = 0; G.flowTimer = 0;
    computeFlow(G.player.x, G.player.y);
    menu.hidden = true; overMenu.hidden = true;
    hud();
    msg("استعد…", 1600);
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
    if (G.reloading > 0) return;
    var w = WEAPONS[p.weapon];
    if (G.elapsed - G.lastShot < w.rate) return;
    if (p.ammo <= 0) {
      msg("المخزن فاضي — اضغط تعبئة", 1400);
      return;
    }
    G.lastShot = G.elapsed;
    p.ammo--;
    G.shake = Math.min(1, G.shake + (p.weapon === "shotgun" ? 0.9 : 0.35));
    G.flash = 1;
    var hitAny = false;
    for (var pellet = 0; pellet < w.pellets; pellet++) {
      var ang = p.ang + (Math.random() - 0.5) * w.spread * 2;
      var z = castHit(ang, w.range);
      if (z) {
        z.hp -= w.dmg;
        z.hurt = 0.18;
        hitAny = true;
        if (z.hp <= 0) {
          z.dead = 1;
          p.kills++;
          p.score += z.kind === "brute" ? 45 : z.kind === "runner" ? 18 : 12;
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
    msg("بيعبّي…", 900);
  }

  function finishReload() {
    var p = G.player, w = WEAPONS[p.weapon];
    var need = w.mag - p.ammo;
    var take = Math.min(need, p.reserve);
    p.ammo += take; p.reserve -= take;
    hud();
  }

  function pickup() {
    var p = G.player, best = -1, bestD = 1.7;
    for (var i = 0; i < G.loot.length; i++) {
      var d = Math.hypot(G.loot[i].x - p.x, G.loot[i].y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) { msg("مفيش حاجة قريبة", 1200); return; }
    var item = G.loot.splice(best, 1)[0];
    if (item.type === "ammo") { p.reserve += 24; msg("ذخيرة +٢٤", 1200); }
    else if (item.type === "health") { p.hp = Math.min(100, p.hp + 30); msg("صحة +٣٠", 1200); }
    else if (item.type === "shotgun") { p.weapon = "shotgun"; p.ammo = WEAPONS.shotgun.mag; msg("خدت الشوزن", 1400); }
    else { p.weapon = "rifle"; p.ammo = WEAPONS.rifle.mag; msg("خدت الرشاش", 1400); }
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
        else if (item.type === "shotgun") { p.weapon = "shotgun"; p.ammo = WEAPONS.shotgun.mag; msg("خدت الشوزن", 1200); }
        else { p.weapon = "rifle"; p.ammo = WEAPONS.rifle.mag; msg("خدت الرشاش", 1200); }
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
    if (!solid((nx + Math.sign(dx) * r) | 0, p.y | 0) && !solid(nx | 0, p.y | 0)) p.x = nx;
    var ny = p.y + dy * speed * dt;
    if (!solid(p.x | 0, (ny + Math.sign(dy) * r) | 0) && !solid(p.x | 0, ny | 0)) p.y = ny;
    if (len > 0.1) G.bob += dt * 7;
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
  function drawFloorCeil() {
    var hy = H * 0.54 + Math.sin(G.bob) * 2 + (Math.random() - 0.5) * G.shake * 3;
    var g1 = vctx.createLinearGradient(0, 0, 0, hy);
    g1.addColorStop(0, "#070c14");
    g1.addColorStop(0.7, "#101a25");
    g1.addColorStop(1, "#243646");
    vctx.fillStyle = g1;
    vctx.fillRect(0, 0, W, hy);
    var g2 = vctx.createLinearGradient(0, hy, 0, H);
    g2.addColorStop(0, "#1b2836");
    g2.addColorStop(0.25, "#101720");
    g2.addColorStop(1, "#05080c");
    vctx.fillStyle = g2;
    vctx.fillRect(0, hy, W, H - hy);
    return hy;
  }

  function render() {
    var p = G.player;
    var dirX = Math.cos(p.ang), dirY = Math.sin(p.ang);
    var planeX = -dirY * 0.72, planeY = dirX * 0.72;
    var horizon = drawFloorCeil();

    for (var x = 0; x < W; x++) {
      var camX = (2 * x) / W - 1;
      var rayX = dirX + planeX * camX, rayY = dirY + planeY * camX;
      var mapX = p.x | 0, mapY = p.y | 0;
      var dX = Math.abs(1 / (rayX || 1e-6)), dY = Math.abs(1 / (rayY || 1e-6));
      var stepX = rayX < 0 ? -1 : 1, stepY = rayY < 0 ? -1 : 1;
      var sideX = rayX < 0 ? (p.x - mapX) * dX : (mapX + 1 - p.x) * dX;
      var sideY = rayY < 0 ? (p.y - mapY) * dY : (mapY + 1 - p.y) * dY;
      var side = 0, tile = 0, guard = 0;
      while (guard++ < 220) {
        if (sideX < sideY) { sideX += dX; mapX += stepX; side = 0; }
        else { sideY += dY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= MAP_W || mapY >= MAP_H) { tile = 2; break; }
        tile = map[mapY * MAP_W + mapX];
        if (tile) break;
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
      var tex = TEX[tile] || TEX[2];
      var light = clamp(1.25 - perp / 15, 0.16, 1) * (side === 1 ? 0.72 : 1);
      vctx.fillStyle = "#05080c";
      vctx.fillRect(x, startY, 1, lineH);
      vctx.globalAlpha = light;
      vctx.drawImage(tex, texX, 0, 1, 64, x, startY, 1, lineH);
      vctx.globalAlpha = 1;
    }

    // sprites
    var list = [];
    for (var i = 0; i < G.zombies.length; i++) {
      var z = G.zombies[i];
      list.push({ x: z.x, y: z.y, spr: ZSPR[z.kind][Math.floor(z.anim) % 2], scale: z.kind === "brute" ? 0.95 : 0.82, kind: "z", ref: z });
    }
    for (var j = 0; j < G.loot.length; j++) {
      var l = G.loot[j];
      list.push({ x: l.x, y: l.y, spr: LSPR[l.type], scale: 0.34, kind: "l", ref: l });
    }
    for (var k = 0; k < list.length; k++) {
      var dx = list[k].x - p.x, dy = list[k].y - p.y;
      list[k].d = dx * dx + dy * dy;
    }
    list.sort(function (a, b) { return b.d - a.d; });

    var invDet = 1 / (planeX * dirY - dirX * planeY);
    for (var s = 0; s < list.length; s++) {
      var it = list[s];
      var sx = it.x - p.x, sy = it.y - p.y;
      var tX = invDet * (dirY * sx - dirX * sy);
      var tY = invDet * (-planeY * sx + planeX * sy);
      if (tY < 0.25) continue;
      var screenX = Math.round((W / 2) * (1 + tX / tY));
      var spriteH = Math.abs(H / tY) * it.scale;
      var spriteW = spriteH * (it.spr.width / it.spr.height);
      var bottom = horizon + (H / tY) / 2;
      var top = bottom - spriteH;
      var x0 = Math.round(screenX - spriteW / 2);
      var strip = Math.max(2, Math.round(spriteW / 34));
      var alpha = it.kind === "z" ? clamp(1.3 - tY / 18, 0.22, 1) : 1;
      vctx.globalAlpha = alpha;
      for (var col = x0; col < x0 + spriteW; col += strip) {
        if (col < 0 || col >= W) continue;
        if (zbuf[col] <= tY) continue;
        var srcX = Math.floor(((col - x0) / spriteW) * it.spr.width);
        var srcW = Math.max(1, Math.floor((strip / spriteW) * it.spr.width));
        vctx.drawImage(it.spr, srcX, 0, srcW, it.spr.height, col, top, strip, spriteH);
      }
      vctx.globalAlpha = 1;
      if (it.kind === "z" && it.ref.hurt > 0) {
        vctx.fillStyle = "rgba(255,60,60,.25)";
        vctx.fillRect(x0, top, spriteW, spriteH);
      }
    }

    // muzzle flash
    if (G.flash > 0.02) {
      var fg = vctx.createRadialGradient(W / 2, H * 0.86, 4, W / 2, H * 0.86, W * 0.5);
      fg.addColorStop(0, "rgba(255,225,150," + (0.55 * G.flash) + ")");
      fg.addColorStop(1, "rgba(255,180,80,0)");
      vctx.fillStyle = fg;
      vctx.fillRect(0, 0, W, H);
    }
    if (G.damage > 0.02) {
      vctx.fillStyle = "rgba(190,20,20," + (0.35 * G.damage) + ")";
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
    if (look.active) { G.player.ang += look.dx * 0.0055; look.dx = 0; }
    if (firing) shoot();
    G.flowTimer -= dt;
    if (G.flowTimer <= 0) { G.flowTimer = 0.4; computeFlow(G.player.x, G.player.y); }
    updateZombies(dt);
    autoPickup();
    G.shake = Math.max(0, G.shake - dt * 3.2);
    G.flash = Math.max(0, G.flash - dt * 9);
    G.damage = Math.max(0, G.damage - dt * 2.6);
    if (!G.over && G.zombies.filter(function (z) { return !z.dead; }).length === 0) {
      G.nextWaveIn -= dt;
      if (G.nextWaveIn <= 0) { startWave(G.wave + 1); G.nextWaveIn = 4; }
    }
    hud();
  }

  function loop(ts) {
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    step(dt);
    if (G.running) { render(); drawMinimap(); }
    requestAnimationFrame(loop);
  }

  // ---------- input ----------
  var keys = {}, firing = false, stick = { active: false, x: 0, y: 0 }, look = { active: false, dx: 0 };
  window.addEventListener("keydown", function (e) {
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (k === " " || k === "spacebar") { firing = true; e.preventDefault(); }
    if (k === "r") reload();
    if (k === "e") pickup();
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

  var lookId = null;
  view.addEventListener("pointerdown", function (ev) {
    if (ev.clientX < window.innerWidth * 0.34) return;
    lookId = ev.pointerId; look.active = true; look.dx = 0; look.lastX = ev.clientX;
    view.setPointerCapture(ev.pointerId);
  });
  view.addEventListener("pointermove", function (ev) {
    if (!look.active || ev.pointerId !== lookId) return;
    look.dx += ev.clientX - (look.lastX || ev.clientX);
    look.lastX = ev.clientX;
  });
  view.addEventListener("pointerup", function () { look.active = false; lookId = null; });
  view.addEventListener("pointercancel", function () { look.active = false; lookId = null; });

  var fireBtn = document.getElementById("fireBtn");
  fireBtn.addEventListener("pointerdown", function (e) { e.preventDefault(); firing = true; });
  fireBtn.addEventListener("pointerup", function () { firing = false; });
  fireBtn.addEventListener("pointercancel", function () { firing = false; });
  fireBtn.addEventListener("pointerleave", function () { firing = false; });
  document.getElementById("reloadBtn").addEventListener("click", reload);
  document.getElementById("useBtn").addEventListener("click", pickup);
  document.getElementById("startBtn").addEventListener("click", startGame);
  document.getElementById("againBtn").addEventListener("click", startGame);

  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
  hud();

  window.__zg = { G: G, start: startGame, step: step, shoot: shoot, spawnZombie: spawnZombie, map: map, solid: solid, pickup: pickup, reload: reload, render: render };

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
