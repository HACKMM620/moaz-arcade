/* wink.js — «غمزة»: لعبة الغماز بمنظور الشخص الأول.
   الرسم 3D على كانفس 2D (إسقاط منظوري + ترتيب بالطبقات والمحيط)،
   ومنطق اللعبة كله عند المضيف. online.js بيوصل الغرفة بالملف ده وبس. */
(function () {
  "use strict";

  var PI = Math.PI, cos = Math.cos, sin = Math.sin, abs = Math.abs, sqrt = Math.sqrt;
  var min = Math.min, max = Math.max;

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function unit(a) { var l = sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function len3(x, y, z) { return sqrt(x * x + y * y + z * z) || 1; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sm(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function rgb(hex) {
    var h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function css(c) { return "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")"; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function lighter(c, k) { return [min(255, c[0] * k), min(255, c[1] * k), min(255, c[2] * k)]; }

  var LIGHT = unit([-0.34, -0.44, 0.84]);
  var AMB = 0.58, DIF = 0.46;
  function shade(col, n) {
    var k = AMB + DIF * max(0, dot(unit(n), LIGHT));
    return css([col[0] * k, col[1] * k, col[2] * k]);
  }

  /* ---------- كاميرا ---------- */
  function Camera() {
    this.pos = [0, 0, 1.2]; this.yaw = 0; this.pitch = -0.16;
    this.f = [0, 1, 0]; this.r = [1, 0, 0]; this.u = [0, 0, 1];
    this.focal = 600; this.cx = 0; this.cy = 0; this.w = 1; this.h = 1;
  }
  Camera.prototype.resize = function (w, h) {
    this.w = w; this.h = h;
    this.focal = (h * 0.5) / Math.tan(0.72);
    this.cx = w * 0.5; this.cy = h * 0.5;
  };
  Camera.prototype.aim = function () {
    var cp = cos(this.pitch), sp = sin(this.pitch), cy = cos(this.yaw), sy = sin(this.yaw);
    this.f = [sy * cp, cy * cp, sp];
    this.r = [cy, -sy, 0];
    this.u = [-sy * sp, -cy * sp, cp];
  };
  Camera.prototype.toCam = function (p) {
    var d = [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]];
    return [dot(d, this.r), dot(d, this.u), dot(d, this.f)];
  };
  Camera.prototype.project = function (c) {
    var z = c[2];
    if (z < 0.08) return null;
    return [this.cx + c[0] * this.focal / z, this.cy - c[1] * this.focal / z, z];
  };

  var NEAR = 0.12;
  function clipNear(pts) {
    var out = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      var ain = a[2] >= NEAR, bin = b[2] >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        var t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      }
    }
    return out.length >= 3 ? out : null;
  }

  /* ---------- أوليات الرسم ----------
     كل حاجة بتتحول لعنصر واحد في ليستة واحدة، وكل عنصر له layer:
     0 = تحت الطربيزة، 1 = الاوضة والكراسي والاجسام، 2 = سطح الطربيزة،
     3 = اللي على السطح (ورق، ايدين). الترتيب: layer ثم البعد. */
  function pushPoly(out, pts, col, n, layer) {
    out.push({ kind: "poly", p: pts, c: shade(col, n), layer: layer || 1 });
  }
  function pushRaw(out, pts, colStr, layer) {
    out.push({ kind: "poly", p: pts, c: colStr, layer: layer || 1 });
  }
  function addBox(out, cx, cy, z0, sx, sy, sz, ang, col, layer) {
    var hx = sx / 2, hy = sy / 2, ca = cos(ang || 0), sa = sin(ang || 0);
    function P(x, y, z) { return [cx + x * ca - y * sa, cy + x * sa + y * ca, z]; }
    var z1 = z0 + sz;
    var v = [P(-hx, -hy, z0), P(hx, -hy, z0), P(hx, hy, z0), P(-hx, hy, z0),
             P(-hx, -hy, z1), P(hx, -hy, z1), P(hx, hy, z1), P(-hx, hy, z1)];
    pushPoly(out, [v[4], v[7], v[6], v[5]], col, [0, 0, 1], layer);
    pushPoly(out, [v[0], v[1], v[5], v[4]], col, [sa, -ca, 0], layer);
    pushPoly(out, [v[1], v[2], v[6], v[5]], col, [ca, sa, 0], layer);
    pushPoly(out, [v[2], v[3], v[7], v[6]], col, [-sa, ca, 0], layer);
    pushPoly(out, [v[3], v[0], v[4], v[7]], col, [-ca, -sa, 0], layer);
  }
  function addTube(out, cx, cy, z0, r, h, segs, col, layer) {
    var z1 = z0 + h, i;
    for (i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      var x0 = cx + r * cos(a0), y0 = cy + r * sin(a0), x1 = cx + r * cos(a1), y1 = cy + r * sin(a1);
      pushPoly(out, [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]], col,
        [(cos(a0) + cos(a1)) / 2, (sin(a0) + sin(a1)) / 2, 0], layer);
    }
  }
  function addCyl(out, cx, cy, z0, r, h, segs, col, layer) {
    var z1 = z0 + h, i;
    for (i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      var x0 = cx + r * cos(a0), y0 = cy + r * sin(a0), x1 = cx + r * cos(a1), y1 = cy + r * sin(a1);
      pushPoly(out, [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]], col,
        [(cos(a0) + cos(a1)) / 2, (sin(a0) + sin(a1)) / 2, 0], layer);
    }
    for (i = 0; i < segs; i++) {
      var b0 = i / segs * PI * 2, b1 = (i + 1) / segs * PI * 2;
      pushPoly(out, [[cx, cy, z1],
        [cx + r * cos(b0), cy + r * sin(b0), z1],
        [cx + r * cos(b1), cy + r * sin(b1), z1]], col, [0, 0, 1], layer);
    }
  }
  function addDisc(out, cx, cy, z, r, segs, col, layer) {
    for (var i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      pushPoly(out, [[cx, cy, z],
        [cx + r * cos(a0), cy + r * sin(a0), z],
        [cx + r * cos(a1), cy + r * sin(a1), z]], col, [0, 0, 1], layer);
    }
  }
  function addRing(out, cx, cy, z, r0, r1, segs, col, layer) {
    for (var i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      pushPoly(out, [
        [cx + r0 * cos(a0), cy + r0 * sin(a0), z],
        [cx + r1 * cos(a0), cy + r1 * sin(a0), z],
        [cx + r1 * cos(a1), cy + r1 * sin(a1), z],
        [cx + r0 * cos(a1), cy + r0 * sin(a1), z]], col, [0, 0, 1], layer);
    }
  }
  function addSphere(out, C, R, segs, rings, col, layer) {
    var rows = [], i, j;
    for (j = 0; j <= rings; j++) {
      var phi = -PI / 2 + PI * j / rings, cz = sin(phi), cr = cos(phi), row = [];
      for (i = 0; i < segs; i++) {
        var th = i / segs * PI * 2;
        row.push([C[0] + R[0] * cr * cos(th), C[1] + R[1] * cr * sin(th), C[2] + R[2] * cz]);
      }
      rows.push(row);
    }
    for (j = 0; j < rings; j++) {
      for (i = 0; i < segs; i++) {
        var i2 = (i + 1) % segs;
        var a = rows[j][i], b = rows[j][i2], c2 = rows[j + 1][i2], d = rows[j + 1][i];
        var nx = (a[0] + b[0] + c2[0] + d[0]) / 4 - C[0];
        var ny = (a[1] + b[1] + c2[1] + d[1]) / 4 - C[1];
        var nz = (a[2] + b[2] + c2[2] + d[2]) / 4 - C[2];
        pushPoly(out, [a, b, c2, d], col, [nx / R[0], ny / R[1], nz / R[2]], layer);
      }
    }
  }

  /* ---------- ثوابت اللعبة ---------- */
  var TABLE_R = 0.80, TABLE_TOP = 0.74, TABLE_TH = 0.055;
  var SEAT_R = 1.62, SEAT_H = 0.46;
  var CAM_R = 1.72, CAM_H = 1.34;
  var CARD_R = 0.50, HAND_R = 0.72, CARD_HL = 0.072, CARD_HW = 0.037;
  var PICK_H = 0.184, PICK_W = 0.088, HELD_H = 0.176, HELD_W = 0.084;
  var HEAD_R = 0.118, HEAD_Z = 1.19;
  var CARD_DROP_MS = 340;
  /* مدة حركة كل نوع غمزة: العين عادية، الرجل أسرع شوية، والإيد خبطة
     سريعة من تحت الطربيزة لتحتها. */
  var EVENT_MS = { wink: 2000, kick: 1500, tap: 560 };
  function eventMs(kind) { return EVENT_MS[kind] || 2000; }

  var SKINS = ["#e9b78d", "#cf9264", "#b07447", "#f1cba6", "#95603a", "#dfa878", "#c18458", "#f3d5b6", "#a56b3d", "#e3ae82"];
  var HAIRS = ["#241a14", "#2e2018", "#1b1410", "#3a2a1e", "#171310", "#33241a", "#20180f", "#2a1d15", "#241b13", "#1e1610"];
  var SHIRTS = ["#3b6fd4", "#c8503f", "#3f9c74", "#8a5bc4", "#d09a2e", "#2f8fa8", "#b8497f", "#5b6b8a", "#4d9c3f", "#a4562a"];
  var TROUSERS = ["#24304a", "#3a3a46", "#2c3f33", "#4a3340", "#333a2c", "#2b3550", "#443a2e", "#31384a", "#3d2f3d", "#2f3b3f"];

  var WOOD = rgb("#6a4526"), WOOD_L = rgb("#8b6039"), WOOD_D = rgb("#3d2717");
  var WOOD_G1 = rgb("#7f5431"), WOOD_G2 = rgb("#5d3c22");
  var BRASS = rgb("#957733"), BRASS_L = rgb("#c7a45a");
  var FELT = rgb("#1c4a42"), FELT_L = rgb("#245c51"), FELT_D = rgb("#143a33");

  /* ---------- كارت دومنة واقف على الطربيزة ---------- */
  var CARD_TILT = 0.26, CARD_TH = 0.008;
  var PIPS_3 = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  /* الكارت واقف على حرفه القصير وميّل لورا شوية.
     الوش البراني بيبص على صاحب الكارت، والجواني على وسط الطربيزة. */
  function cardPts(cx, cy, z, ang, h, w, tilt) {
    var ro = [cos(ang), sin(ang), 0], t = [-sin(ang), cos(ang), 0];
    if (tilt == null) tilt = CARD_TILT;
    var st = sin(tilt), ct = cos(tilt), ht = CARD_TH / 2;
    var up = [ro[0] * st, ro[1] * st, ct];
    var nn = [ro[0] * ct, ro[1] * ct, -st];
    function P(su, sv, sgn) {
      return [cx + t[0] * sv * w + up[0] * su * h + nn[0] * sgn * ht,
              cy + t[1] * sv * w + up[1] * su * h + nn[1] * sgn * ht,
              z + up[2] * su * h + nn[2] * sgn * ht];
    }
    return {
      t: t, ro: ro,
      outer: [P(0, 1, 1), P(0, -1, 1), P(1, -1, 1), P(1, 1, 1)],
      inner: [P(0, -1, -1), P(0, 1, -1), P(1, 1, -1), P(1, -1, -1)]
    };
  }

  /* opt = { h, w, outer: art, inner: art } و art = { face: bool, val: n } */
  function pushCard(out, cx, cy, z, ang, opt) {
    var g = cardPts(cx, cy, z, ang, opt.h, opt.w, opt.tilt);
    var t = g.t, ro = g.ro, i, j;
    var anyFace = (opt.outer && opt.outer.face) || (opt.inner && opt.inner.face);
    /* ظل الكارت على الطربيزة */
    var sw = opt.w * 1.25, sd = opt.h * 0.42;
    out.push({
      kind: "poly", layer: 2.35, c: "rgba(0,0,0,.30)",
      p: [
        [cx - t[0] * sw - ro[0] * 0.008, cy - t[1] * sw - ro[1] * 0.008, z + 0.0016],
        [cx + t[0] * sw - ro[0] * 0.008, cy + t[1] * sw - ro[1] * 0.008, z + 0.0016],
        [cx + t[0] * sw + ro[0] * sd, cy + t[1] * sw + ro[1] * sd, z + 0.0016],
        [cx - t[0] * sw + ro[0] * sd, cy - t[1] * sw + ro[1] * sd, z + 0.0016]
      ]
    });
    /* سماكة الكارت */
    var edge = anyFace ? "rgb(209,197,172)" : "rgb(196,183,155)";
    for (i = 0; i < 4; i++) {
      j = (i + 1) % 4;
      out.push({ kind: "poly", layer: 2.5, bias: -0.004, c: edge, p: [g.outer[i], g.outer[j], g.inner[j], g.inner[i]] });
    }
    if (opt.outer) out.push({ kind: "face", layer: 2.5, p: g.outer, art: opt.outer });
    if (opt.inner) out.push({ kind: "face", layer: 2.5, p: g.inner, art: opt.inner });
  }

  function bilerp(q, u, v) {
    var ax = q[0] + (q[2] - q[0]) * u, ay = q[1] + (q[3] - q[1]) * u;
    var bx = q[6] + (q[4] - q[6]) * u, by = q[7] + (q[5] - q[7]) * u;
    return [ax + (bx - ax) * v, ay + (by - ay) * v];
  }
  function quadPath(ctx, a, b, c, d) {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.lineTo(d[0], d[1]);
    ctx.closePath();
  }

  function drawCardFace(ctx, q, art) {
    var x0 = min(min(q[0], q[2]), min(q[4], q[6])) - 2;
    var y0 = min(min(q[1], q[3]), min(q[5], q[7])) - 2;
    var x1 = max(max(q[0], q[2]), max(q[4], q[6])) + 2;
    var y1 = max(max(q[1], q[3]), max(q[5], q[7])) + 2;
    var bw = sqrt((q[2] - q[0]) * (q[2] - q[0]) + (q[3] - q[1]) * (q[3] - q[1]));
    var bh = sqrt((q[6] - q[0]) * (q[6] - q[0]) + (q[7] - q[1]) * (q[7] - q[1]));
    var small = min(bw, bh);
    if (small < 2.5) return;
    ctx.save();
    quadPath(ctx, [q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]);
    ctx.clip();
    var g = ctx.createLinearGradient(q[6], q[7], q[0], q[1]);
    if (art.face) {
      g.addColorStop(0, "#fffdf7");
      g.addColorStop(0.45, "#f6eeda");
      g.addColorStop(1, "#e2d5b8");
    } else {
      /* ضهر الورقة دومينو: نفس عضم الوش، مش كحلي بدهب */
      g.addColorStop(0, "#f3ebd7");
      g.addColorStop(0.5, "#e6dbc0");
      g.addColorStop(1, "#d3c4a2");
    }
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    if (art.face) {
      quadPath(ctx, bilerp(q, 0.02, 0.74), bilerp(q, 0.98, 0.74), bilerp(q, 0.98, 1.0), bilerp(q, 0.02, 1.0));
      ctx.fillStyle = "rgba(255,255,255,.40)";
      ctx.fill();
      quadPath(ctx, bilerp(q, 0.06, 0.478), bilerp(q, 0.94, 0.478), bilerp(q, 0.94, 0.522), bilerp(q, 0.06, 0.522));
      ctx.fillStyle = "rgba(52,42,30,.55)";
      ctx.fill();
      var parts = [Math.floor(art.val / 7), art.val % 7];
      var pr = clamp(small * 0.072, 0.9, 7);
      for (var hf = 0; hf < 2; hf++) {
        var on = PIPS_3[parts[hf]] || [];
        var vlo = hf === 0 ? 0.60 : 0.10, vhi = hf === 0 ? 0.90 : 0.40;
        for (var i = 0; i < on.length; i++) {
          var p = bilerp(q, 0.26 + (on[i] % 3) * 0.24, vhi - (vhi - vlo) * (Math.floor(on[i] / 3) / 2));
          ctx.beginPath();
          ctx.arc(p[0], p[1], pr, 0, PI * 2);
          ctx.fillStyle = "#241d16";
          ctx.fill();
        }
      }
      quadPath(ctx, bilerp(q, 0.05, 0.035), bilerp(q, 0.95, 0.035), bilerp(q, 0.95, 0.965), bilerp(q, 0.05, 0.965));
      ctx.strokeStyle = "rgba(96,80,58,.5)";
      ctx.lineWidth = max(1, small * 0.02);
      ctx.stroke();
    } else {
      /* الضهر شكله ضهر دومينو حقيقي: عضم فاتح، إطار غامق رفيع،
         والخط اللي بيقسم الدومينو نصين في النص — من غير أي نقط. */
      /* الحرف الغامق بتاع الضهر */
      quadPath(ctx, bilerp(q, 0.055, 0.03), bilerp(q, 0.945, 0.03), bilerp(q, 0.945, 0.97), bilerp(q, 0.055, 0.97));
      ctx.strokeStyle = "rgba(96,80,56,.5)";
      ctx.lineWidth = max(1, small * 0.022);
      ctx.stroke();
      /* الخط اللي بيقسم الدومينو نصين، بحفرة خفيفة تحته */
      quadPath(ctx, bilerp(q, 0.09, 0.487), bilerp(q, 0.91, 0.487), bilerp(q, 0.91, 0.513), bilerp(q, 0.09, 0.513));
      ctx.fillStyle = "rgba(72,60,42,.62)";
      ctx.fill();
      quadPath(ctx, bilerp(q, 0.09, 0.513), bilerp(q, 0.91, 0.513), bilerp(q, 0.91, 0.528), bilerp(q, 0.09, 0.528));
      ctx.fillStyle = "rgba(255,255,255,.42)";
      ctx.fill();
      /* لمعة العضم */
      quadPath(ctx, bilerp(q, 0.02, 0.012), bilerp(q, 0.98, 0.012), bilerp(q, 0.98, 0.11), bilerp(q, 0.02, 0.11));
      ctx.fillStyle = "rgba(255,255,255,.26)";
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------- المشهد ---------- */
  function Scene(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext("2d") : null;
    this.cam = new Camera();
    this.lookYaw = 0; this.lookPitch = 0;
    this.static = []; this.heads = []; this.seatG = []; this.cardHit = [];
    this.cards = []; this.cardMode = {}; this.cardDrop = {};
    this.ids = []; this.myIdx = 0; this.st = null; this.me = null;
    this.events = []; this.raf = 0; this.dpr = 1;
    this.duck = 0; this.duckT = 0;
    this.now = 0; this.onPick = null; this.names = {};
    this._bindInput();
    this.resize();
  }

  Scene.prototype.resize = function () {
    var c = this.canvas;
    if (!c) return;
    var w = c.clientWidth || 320, h = c.clientHeight || 320;
    this.dpr = min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * this.dpr);
    c.height = Math.round(h * this.dpr);
    if (this.ctx) this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.cam.resize(w, h);
    this.w = w; this.h = h;
  };

  Scene.prototype.seatPos = function (k, r, z) {
    var n = this.ids.length || 1;
    var a = -PI / 2 + (k - this.myIdx) * PI * 2 / n;
    return [r * cos(a), r * sin(a), z];
  };
  Scene.prototype.seatAng = function (k) {
    var n = this.ids.length || 1;
    return -PI / 2 + (k - this.myIdx) * PI * 2 / n;
  };
  Scene.prototype.axes = function (k) {
    var a = this.seatAng(k);
    return { a: a, f: [-cos(a), -sin(a)], r: [-sin(a), cos(a)] };
  };

  /* ---------- بناء المشهد ---------- */
  function buildRoom(F) {
    /* أرضية خشب */
    addDisc(F, 0, 0, 0, 4.4, 26, rgb("#3a2b20"), 0.1);
    for (var i = 0; i < 7; i++) {
      var r0 = 0.4 + i * 0.6;
      addRing(F, 0, 0, 0.001 + i * 0.0002, r0, r0 + 0.6, 26,
        i % 2 ? rgb("#372719") : rgb("#3f2e21"), 0.1);
    }
    /* سجادة */
    addDisc(F, 0, 0, 0.006, 2.5, 24, rgb("#22303c"), 0.15);
    addRing(F, 0, 0, 0.008, 2.15, 2.5, 24, rgb("#2b3c4b"), 0.15);
    /* حيطة */
    addCyl(F, 0, 0, 0.01, 4.4, 3.0, 26, rgb("#242832"), 0.05);
    addCyl(F, 0, 0, 0.01, 4.36, 1.0, 26, rgb("#1d222b"), 0.05);
    addRing(F, 0, 0, 3.0, 0.1, 4.4, 26, rgb("#171b22"), 0.05);
    /* نجفة معلقة فوق الطربيزة */
    addTube(F, 0, 0, 1.98, 0.011, 1.02, 5, rgb("#2a2a30"), 1);
    addTube(F, 0, 0, 1.935, 0.036, 0.045, 10, rgb("#4a4132"), 1);
    addTube(F, 0, 0, 1.895, 0.062, 0.040, 14, rgb("#6d6047"), 1);
    addTube(F, 0, 0, 1.845, 0.108, 0.050, 16, rgb("#7c6d50"), 1);
    addTube(F, 0, 0, 1.760, 0.168, 0.085, 16, rgb("#8a7a58"), 1);
    addTube(F, 0, 0, 1.735, 0.172, 0.025, 16, rgb("#5d5340"), 1);
    addDisc(F, 0, 0, 1.742, 0.150, 16, rgb("#ffe7b4"), 1);
    addDisc(F, 0, 0, 1.736, 0.062, 12, rgb("#fff6dd"), 1);
  }

  function buildTable(F) {
    var k, a, i, SEG = 24;
    /* ظل تحتها على الأرض */
    addDisc(F, 0, 0, 0.010, 1.36, 26, rgb("#0e1319"), 0.16);
    addRing(F, 0, 0, 0.011, 1.08, 1.30, 26, rgb("#141b23"), 0.16);

    /* رجلين مخروطة */
    for (k = 0; k < 4; k++) {
      a = PI / 4 + k * PI / 2;
      var lx = cos(a) * 0.54, ly = sin(a) * 0.54;
      addDisc(F, lx, ly, 0.001, 0.074, 10, rgb("#241809"), 0.16);
      addTube(F, lx, ly, 0.001, 0.072, 0.032, 10, WOOD_D, 1);
      addTube(F, lx, ly, 0.033, 0.042, 0.278, 10, WOOD_L, 1);
      addTube(F, lx, ly, 0.311, 0.058, 0.055, 10, WOOD, 1);
      addTube(F, lx, ly, 0.366, 0.036, 0.230, 10, WOOD_L, 1);
      addTube(F, lx, ly, 0.596, 0.062, 0.052, 10, WOOD_D, 1);
    }

    /* صندوق تحت السطح */
    addTube(F, 0, 0, TABLE_TOP - 0.152, TABLE_R - 0.100, 0.092, SEG, rgb("#3f2919"), 1);
    addRing(F, 0, 0, TABLE_TOP - 0.060, TABLE_R - 0.102, TABLE_R - 0.088, SEG, rgb("#563a23"), 1);

    /* حرف السطح: شفة تحت، جسم، واستدارة لفوق */
    addTube(F, 0, 0, TABLE_TOP - TABLE_TH - 0.012, TABLE_R - 0.030, 0.022, SEG, rgb("#33200f"), 1);
    addTube(F, 0, 0, TABLE_TOP - TABLE_TH + 0.010, TABLE_R, 0.030, SEG, WOOD, 1);
    addTube(F, 0, 0, TABLE_TOP - TABLE_TH + 0.040, TABLE_R, 0.015, SEG, WOOD_L, 1);

    /* السطح: خشب لبره، حلقة نحاس، وجوّه لبد */
    for (i = 0; i < 5; i++) {
      var r0 = 0.688 + i * 0.0224;
      addRing(F, 0, 0, TABLE_TOP + 0.0006, r0, r0 + 0.0224, SEG, i % 2 ? WOOD_G1 : WOOD_G2, 1);
    }
    addRing(F, 0, 0, TABLE_TOP + 0.0010, 0.664, 0.688, SEG, BRASS, 1);
    addRing(F, 0, 0, TABLE_TOP + 0.0014, 0.654, 0.664, SEG, BRASS_L, 1);
    addRing(F, 0, 0, TABLE_TOP + 0.0018, 0.560, 0.654, SEG, FELT_D, 1);
    addRing(F, 0, 0, TABLE_TOP + 0.0022, 0.300, 0.560, SEG, FELT, 1);
    addRing(F, 0, 0, TABLE_TOP + 0.0026, 0.150, 0.300, SEG, rgb("#20544a"), 1);
    addDisc(F, 0, 0, TABLE_TOP + 0.0030, 0.150, 18, FELT_L, 1);
  }

  Scene.prototype.setup = function (seats, myId, st, me) {
    this.ids = (seats || []).slice();
    this.myIdx = max(0, this.ids.indexOf(myId));
    this.st = st || { seats: this.ids, down: {}, picks: {} };
    this.me = me || {};
    var F = [], n = this.ids.length, i, k;
    this.static = F; this.heads = []; this.seatG = []; this.cardHit = [];
    buildRoom(F);
    buildTable(F);

    for (k = 0; k < n; k++) {
      var ax = this.axes(k);
      var skin = rgb(SKINS[k % SKINS.length]);
      var shirt = rgb(SHIRTS[k % SHIRTS.length]);
      var trouser = rgb(TROUSERS[k % TROUSERS.length]);
      var hair = rgb(HAIRS[k % HAIRS.length]);
      var chAng = ax.a + PI / 2;

      /* الكرسي */
      var cp = this.seatPos(k, SEAT_R, 0);
      addBox(F, cp[0], cp[1], SEAT_H - 0.07, 0.50, 0.48, 0.07, chAng, rgb("#39435a"), 1);
      var bp = this.seatPos(k, SEAT_R + 0.24, 0);
      addBox(F, bp[0], bp[1], SEAT_H - 0.02, 0.50, 0.08, 0.56, chAng, rgb("#39435a"), 1);
      for (var l2 = -1; l2 <= 1; l2 += 2) {
        var lp = this.seatPos(k, SEAT_R + 0.02, 0);
        addBox(F, lp[0] + ax.r[0] * 0.21 * l2, lp[1] + ax.r[1] * 0.21 * l2, 0, 0.05, 0.05, SEAT_H - 0.07, chAng, rgb("#2a3140"), 1);
      }

      /* الجسم */
      var torso = this.seatPos(k, SEAT_R - 0.16, 0);
      var hipZ = SEAT_H + 0.02;
      this.seatG[k] = { ax: ax, torso: torso, skin: skin, shirt: shirt, trouser: trouser, hair: hair };
      if (k !== this.myIdx) {
        addSphere(F, [torso[0], torso[1], hipZ + 0.34], [0.235, 0.175, 0.30], 8, 4, shirt, 1);
        /* ودن */
        var ear = this.seatPos(k, SEAT_R - 0.20, HEAD_Z);
        for (var e2 = -1; e2 <= 1; e2 += 2) {
          F.push({
            kind: "dot", r: 0.028, c: css(mix(skin, [0, 0, 0], 0.18)), layer: 1,
            p: [ear[0] + ax.r[0] * 0.115 * e2, ear[1] + ax.r[1] * 0.115 * e2, HEAD_Z + 0.005]
          });
        }
        var hp = this.seatPos(k, SEAT_R - 0.20, HEAD_Z);
        this.heads.push({
          kind: "head", p: hp, r: HEAD_R, layer: 1, idx: k,
          skin: css(skin), lit: css(lighter(skin, 1.22)), dark: css(mix(skin, [0, 0, 0], 0.28)),
          hair: css(hair), brow: css(mix(hair, [0, 0, 0], 0.2)),
          gx: 0, gy: 0, wink: 0
        });
      }
    }
    /* الورق كله مفرود في نص الطربيزة على ضهره، قد عدد اللاعبين. أي حد بياخد
       أي ورقة من اللي واقفة. الورقة اللي اتسحبت بتختفي من على الطربيزة طول
       ما هي في إيد صاحبها، وبترجع تنزل على الطربيزة على ضهرها لما ينزّلها. */
    var picks = (this.st && this.st.picks) || {};
    var downs = (this.st && this.st.down) || {};
    var myId = this.ids[this.myIdx], ids = this.ids, key;
    var taken = {};
    for (key in picks) if (ids.indexOf(key) >= 0) taken[picks[key]] = key;
    var faceAng = this.seatAng(this.myIdx);
    var tAx = [-sin(faceAng), cos(faceAng)];
    var gap = n > 1 ? min(0.165, 0.80 / (n - 1)) : 0;
    var prevMode = this.cardMode || {};
    this.cardMode = {};
    this.cards = [];
    for (i = 0; i < n; i++) {
      var dx = (i - (n - 1) / 2) * gap;
      var cpos = [tAx[0] * dx, tAx[1] * dx];
      var holder = taken[i];
      /* up = واقفة على الطربيزة، off = في إيد صاحبها مش باينة،
         flat = نزلها فبقت نايمة على ضهرها على الطربيزة */
      var mode = holder == null ? "up" : (downs[holder] ? "flat" : "off");
      this.cardMode[i] = mode;
      if (mode === "off") { delete this.cardDrop[i]; continue; }
      if (mode === "flat") {
        this.cards.push({ slot: i, cx: cpos[0], cy: cpos[1], ang: faceAng, h: HELD_H, w: HELD_W, tilt: -PI / 2 });
        if (prevMode[i] === "off" && this.now) this.cardDrop[i] = this.now;
      } else {
        this.cards.push({ slot: i, cx: cpos[0], cy: cpos[1], ang: faceAng, h: PICK_H, w: PICK_W });
        this.cardHit.push({
          slot: i, cx: cpos[0], cy: cpos[1], z: TABLE_TOP + 0.004,
          ang: faceAng, h: PICK_H, w: PICK_W
        });
      }
    }
    this.cam.pos = this.seatPos(this.myIdx, CAM_R, CAM_H);
    if (this.cam.yaw == null) this.cam.yaw = 0;
  };

  /* ---------- الأطراف والحركات ---------- */
  Scene.prototype.play = function (kind, from, to) {
    if (from == null) return;
    this.events.push({ kind: kind, from: from, to: to == null ? from : to, t0: this.now });
    if (this.events.length > 8) this.events.shift();
  };
  Scene.prototype.anim = function (k) {
    for (var i = this.events.length - 1; i >= 0; i--) {
      var e = this.events[i];
      if (e.from !== k) continue;
      var t = (this.now - e.t0) / eventMs(e.kind);
      if (t < 0 || t > 1) continue;
      return { kind: e.kind, t: t, to: e.to };
    }
    return null;
  };
  Scene.prototype.reaction = function (k) {
    for (var i = this.events.length - 1; i >= 0; i--) {
      var e = this.events[i];
      if (e.to !== k || e.from === k) continue;
      var t = (this.now - e.t0) / eventMs(e.kind);
      if (t < 0 || t > 1) continue;
      return { kind: e.kind, t: t };
    }
    return null;
  };
  function bone(list, a, b, w0, w1, col, layer) {
    list.push({ kind: "bone", a: a, b: b, w0: w0, w1: w1, c: css(col), hl: css(lighter(col, 1.35)), layer: layer });
  }

  Scene.prototype.pushPlayer = function (list, k) {
    var g = this.seatG[k];
    if (!g) return;
    var ax = g.ax, an = this.anim(k), hipZ = SEAT_H + 0.02, s;
    var t = an ? an.t : 0;
    var ease = t < 0.2 ? t / 0.2 : t < 0.52 ? 1 : 1 - (t - 0.52) / 0.48;
    ease = clamp(ease, 0, 1);
    var sideTo = 1;
    if (an && an.to != null) {
      var tp = this.seatPos(an.to, 0, 0);
      sideTo = (tp[0] - g.torso[0]) * ax.r[0] + (tp[1] - g.torso[1]) * ax.r[1] >= 0 ? 1 : -1;
    }
    var rx = this.reaction(k);
    var rk = rx ? (rx.t < 0.45 ? sin(rx.t / 0.45 * PI) * 0.035 : 0) : 0;

    /* دراعات: كتف ← كوع ← ايد على الطربيزة */
    for (s = -1; s <= 1; s += 2) {
      var sh = [g.torso[0] + ax.r[0] * 0.21 * s, g.torso[1] + ax.r[1] * 0.21 * s, hipZ + 0.46];
      var el = this.seatPos(k, SEAT_R - 0.44, hipZ + 0.30);
      el = [el[0] + ax.r[0] * 0.28 * s, el[1] + ax.r[1] * 0.28 * s, el[2]];
      var hd = this.seatPos(k, 0.78, TABLE_TOP + 0.022);
      hd = [hd[0] + ax.r[0] * 0.19 * s, hd[1] + ax.r[1] * 0.19 * s, hd[2]];
      var tapping = an && an.kind === "tap" && s === sideTo;
      /* الغماز اللي بيخبط بالرجل: إيديه قافلة مكانهم بالظبط ومش بتتحرك
         ولا سنتيمتر — عشان محدش يعرفه من إيده. */
      if (tapping) {
        /* الخبطة بالإيد من فوق الطربيزة: الإيد بترتفع شوية، بتعدي فوق
           السطح، بتنزل لمسة خفيفة سريعة على إيد اللي قاعد جنبه، وبعدين
           ترجع مكانها. الجسم والكتف قافلين مكانهم. */
        var gt = this.seatG[an.to];
        var tp = this.seatPos(an.to, 0.78, TABLE_TOP + 0.022);
        if (gt) {
          var ddx = g.torso[0] - gt.torso[0], ddy = g.torso[1] - gt.torso[1];
          var sTo = ddx * gt.ax.r[0] + ddy * gt.ax.r[1] >= 0 ? 1 : -1;
          tp = [tp[0] + gt.ax.r[0] * 0.19 * sTo, tp[1] + gt.ax.r[1] * 0.19 * sTo, TABLE_TOP + 0.076];
        }
        /* الإيد بترتفع، بتعدي فوق الطربيزة، بتنزل لمسة على إيد اللي
           قاعد جنبه، بترتفع تاني وبترجع مكانها. */
        var hov = [tp[0], tp[1], tp[2] + 0.15];
        var rest0 = hd;
        var q1 = sm((t - 0.02) / 0.40), q2 = sm((t - 0.42) / 0.14),
            q3 = sm((t - 0.56) / 0.10), q4 = sm((t - 0.66) / 0.32);
        hd = lerp3(lerp3(lerp3(lerp3(rest0, hov, q1), tp, q2), hov, q3), rest0, q4);
        /* الكوع بيطلع فوق الطربيزة ويتقدّم ناحية اللي جنبه — الدراع
           بتنثني بدل ما تبقى خط طويل مفرود. */
        var reach = q1 * (1 - q4);
        el = lerp3(el, [lerp(sh[0], tp[0], 0.42), lerp(sh[1], tp[1], 0.42), 0.97], reach);
      } else if (rk && s === (sideTo > 0 ? -1 : 1)) {
        hd = [hd[0], hd[1], hd[2] + rk];
      }
      bone(list, sh, el, 0.105, 0.08, g.shirt, 1);
      bone(list, el, hd, 0.08, 0.058, g.skin, 1);
      list.push({ kind: "dot", r: 0.046, c: css(mix(g.skin, [255, 255, 255], 0.06)), layer: 1, bias: 0.10, p: hd });
    }

    /* رجلين تحت الطربيزة */
    for (s = -1; s <= 1; s += 2) {
      var hip = this.seatPos(k, SEAT_R - 0.12, 0.50);
      hip = [hip[0] + ax.r[0] * 0.105 * s, hip[1] + ax.r[1] * 0.105 * s, hip[2]];
      var knee = this.seatPos(k, 1.05, 0.52);
      knee = [knee[0] + ax.r[0] * 0.135 * s, knee[1] + ax.r[1] * 0.135 * s, knee[2]];
      var ankle = this.seatPos(k, 0.60, 0.12);
      ankle = [ankle[0] + ax.r[0] * 0.125 * s, ankle[1] + ax.r[1] * 0.125 * s, ankle[2]];
      var kicking = an && an.kind === "kick" && s === sideTo;
      if (kicking) {
        /* الرجل بس اللي بتتحرك. الجسم والفخد قاعدين زي ما هما بالظبط،
           والقصبة (من الركبة لتحت) بتمتد ناحية اللي قاعد جنبه تحت الطربيزة. */
        var shinLen = len3(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]);
        var kickTo = this.seatPos(an.to, 0.72, 0.36);
        var d0 = unit([ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]]);
        var d1 = unit([kickTo[0] - knee[0], kickTo[1] - knee[1], kickTo[2] - knee[2]]);
        var dd = unit([lerp(d0[0], d1[0], ease), lerp(d0[1], d1[1], ease), lerp(d0[2], d1[2], ease)]);
        ankle = [knee[0] + dd[0] * shinLen, knee[1] + dd[1] * shinLen, knee[2] + dd[2] * shinLen];
      }
      if (rk) { ankle = [ankle[0] + ax.r[0] * rk * s, ankle[1] + ax.r[1] * rk * s, ankle[2] + rk * 0.3]; }
      bone(list, hip, knee, 0.235, 0.165, g.trouser, 0.5);
      bone(list, knee, ankle, 0.165, 0.115, g.trouser, 0.5);
      /* الجزمة */
      var sa = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]);
      addBox(list, ankle[0] + cos(sa) * 0.05, ankle[1] + sin(sa) * 0.05, ankle[2] - 0.06, 0.095, 0.215, 0.06, sa, rgb("#1d2029"), 0.5);
      addBox(list, ankle[0] + cos(sa) * 0.05, ankle[1] + sin(sa) * 0.05, ankle[2] - 0.075, 0.10, 0.225, 0.022, sa, rgb("#0f1116"), 0.5);
    }
  };

  /* ---------- الإسقاط والرسم ---------- */
  Scene.prototype._push3 = function (list, it, pts) {
    var cam = this.cam, i, layer = it.layer == null ? 1 : it.layer;
    if (it.kind === "head") {
      var hc = cam.toCam(it.p);
      if (hc[2] < 0.25) return;
      var hs = cam.project(hc);
      if (!hs) return;
      var hd2 = sqrt(hc[0] * hc[0] + hc[1] * hc[1] + hc[2] * hc[2]);
      list.push({ z: hc[2], layer: layer, head: it, x: hs[0], y: hs[1], r: it.r * cam.focal / hd2 });
      return;
    }
    if (it.kind === "bone") {
      var a = cam.toCam(it.a), b = cam.toCam(it.b);
      if (a[2] < NEAR && b[2] < NEAR) return;
      if (a[2] < NEAR) a = lerp3(a, b, (NEAR - a[2]) / (b[2] - a[2]) * 0.98 + 0.01);
      if (b[2] < NEAR) b = lerp3(b, a, (NEAR - b[2]) / (a[2] - b[2]) * 0.98 + 0.01);
      var pa = cam.project(a), pb = cam.project(b);
      if (!pa || !pb) return;
      var ad = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
      var bd = sqrt(b[0] * b[0] + b[1] * b[1] + b[2] * b[2]);
      list.push({
        z: (a[2] + b[2]) / 2, layer: layer, bone: it, x0: pa[0], y0: pa[1], x1: pb[0], y1: pb[1],
        w0: max(1, it.w0 * cam.focal / max(0.35, ad)), w1: max(1, it.w1 * cam.focal / max(0.35, bd))
      });
      return;
    }
    if (it.kind === "dot") {
      var dc = cam.toCam(it.p);
      if (dc[2] < NEAR) return;
      var ds = cam.project(dc);
      if (!ds) return;
      var dd = sqrt(dc[0] * dc[0] + dc[1] * dc[1] + dc[2] * dc[2]);
      list.push({ z: dc[2] - (it.bias || 0), layer: layer, dot: [ds[0], ds[1], max(0.8, it.r * cam.focal / max(0.3, dd))], c: it.c });
      return;
    }
    if (it.kind === "face") {
      var fq = [], fz = 0;
      for (i = 0; i < 4; i++) {
        var fc = cam.toCam(it.p[i]);
        if (fc[2] < NEAR) return;
        var fs = cam.project(fc);
        if (!fs) return;
        fq.push(fs[0], fs[1]);
        fz += fc[2];
      }
      list.push({ z: fz / 4 - (it.bias || 0), layer: layer, face: it.art, q: fq });
      return;
    }
    var cs = [], all = true, any = false;
    for (i = 0; i < pts.length; i++) {
      var c = cam.toCam(pts[i]);
      cs.push(c);
      if (c[2] >= NEAR) any = true; else all = false;
    }
    if (!any) return;
    var cl = all ? cs : clipNear(cs);
    if (!cl) return;
    var p2 = [], zs = 0;
    for (i = 0; i < cl.length; i++) {
      var s2 = cam.project(cl[i]);
      if (!s2) return;
      p2.push(s2[0], s2[1]);
      zs += cl[i][2];
    }
    list.push({ z: zs / cl.length - (it.bias || 0), layer: layer, poly: p2, c: it.c });
  };

  function drawHead(ctx, o, x, y, r) {
    if (r < 1.1) return;
    ctx.fillStyle = o.hair;
    ctx.beginPath(); ctx.arc(x, y - r * 0.04, r * 1.03, 0, PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.38, r * 0.06, x, y + r * 0.15, r * 1.15);
    g.addColorStop(0, o.lit); g.addColorStop(0.55, o.skin); g.addColorStop(1, o.dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r * 0.99, 0, PI * 2); ctx.clip();
    ctx.fillStyle = o.hair;
    ctx.beginPath(); ctx.arc(x - r * 0.04, y - r * 1.32, r * 1.0, 0, PI * 2); ctx.fill();
    ctx.restore();
    var ex = r * 0.34, ey = y - r * 0.02;
    if (r < 8) {
      ctx.fillStyle = "#20160e";
      ctx.beginPath();
      ctx.arc(x - ex + o.gx * r * 0.5, ey, r * 0.13, 0, PI * 2);
      ctx.arc(x + ex + o.gx * r * 0.5, ey, r * 0.13, 0, PI * 2);
      ctx.fill();
      return;
    }
    for (var s = -1; s <= 1; s += 2) {
      var cx2 = x + s * ex + o.gx * r * 0.4;
      if (o.wink === s) {
        ctx.strokeStyle = "#3a2418";
        ctx.lineWidth = max(1, r * 0.075);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx2 - r * 0.17, ey - r * 0.02);
        ctx.quadraticCurveTo(cx2, ey + r * 0.1, cx2 + r * 0.17, ey - r * 0.02);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = "#fbfaf5";
      ctx.beginPath();
      if (ctx.ellipse) ctx.ellipse(cx2, ey, r * 0.19, r * 0.15, 0, 0, PI * 2);
      else ctx.arc(cx2, ey, r * 0.17, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a1c12";
      ctx.beginPath();
      ctx.arc(cx2 + o.gx * r * 0.2, ey + o.gy * r * 0.16, r * 0.088, 0, PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = o.brow;
    ctx.lineWidth = max(1, r * 0.055);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - ex - r * 0.15, ey - r * 0.25); ctx.lineTo(x - ex + r * 0.14, ey - r * 0.29);
    ctx.moveTo(x + ex - r * 0.14, ey - r * 0.29); ctx.lineTo(x + ex + r * 0.15, ey - r * 0.25);
    ctx.stroke();
    ctx.strokeStyle = o.dark;
    ctx.lineWidth = max(1, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(x + o.gx * r * 0.25, ey + r * 0.14);
    ctx.lineTo(x + o.gx * r * 0.3, ey + r * 0.32);
    ctx.stroke();
    ctx.strokeStyle = "#6b3a30";
    ctx.lineWidth = max(1, r * 0.055);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.17, ey + r * 0.56);
    ctx.quadraticCurveTo(x, ey + r * 0.66, x + r * 0.17, ey + r * 0.56);
    ctx.stroke();
  }

  Scene.prototype.cardQuads = function (ch) {
    var g = cardPts(ch.cx, ch.cy, ch.z, ch.ang, ch.h, ch.w);
    var out = [], f, i;
    for (f = 0; f < 2; f++) {
      var face = f === 0 ? g.outer : g.inner, pts = [], zs = 0, ok = true;
      for (i = 0; i < 4; i++) {
        var c = this.cam.toCam(face[i]);
        if (c[2] < NEAR) { ok = false; break; }
        var s = this.cam.project(c);
        if (!s) { ok = false; break; }
        pts.push([s[0], s[1]]);
        zs += c[2];
      }
      if (ok) out.push({ pts: pts, z: zs / 4 });
    }
    return out;
  };
  function inQuad(px, py, q) {
    var inside = false;
    for (var i = 0, j = q.length - 1; i < q.length; j = i++) {
      var xi = q[i][0], yi = q[i][1], xj = q[j][0], yj = q[j][1];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  Scene.prototype.draw = function () {
    var ctx = this.ctx, cam = this.cam, i, j;
    if (!ctx) return;
    if (this.canvas && (this.canvas.clientWidth !== this.w || this.canvas.clientHeight !== this.h)) this.resize();
    var want = this.duck ? 1 : 0;
    this.duckT += (want - this.duckT) * 0.15;
    if (abs(want - this.duckT) < 0.004) this.duckT = want;
    var dk = this.duckT;
    cam.pos[2] = lerp(CAM_H, 0.50, dk);
    var camR = lerp(CAM_R, 1.40, dk);
    var myp = this.seatPos(this.myIdx, camR, 0);
    cam.pos[0] = myp[0]; cam.pos[1] = myp[1];
    cam.yaw = this.lookYaw;
    cam.pitch = lerp(-0.21, 0.0, dk) + this.lookPitch * (1 - dk * 0.35);
    cam.aim();
    var w = this.w, h = this.h;
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b1017");
    bg.addColorStop(0.5, "#141c26");
    bg.addColorStop(1, "#070a0e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var list = [];
    for (i = 0; i < this.static.length; i++) this._push3(list, this.static[i], this.static[i].p);

    /* الورق اللي على الطربيزة. الورقة اللي بتنزل بتقع من فوق شوية قبل ما تستقر. */
    var cq = [];
    for (i = 0; i < this.cards.length; i++) {
      var cd = this.cards[i], dz = 0, dropAt = this.cardDrop[cd.slot];
      if (dropAt != null) {
        var dEl = this.now - dropAt;
        if (dEl < 0) dEl = 0;
        if (dEl < CARD_DROP_MS) {
          var du = dEl / CARD_DROP_MS;
          dz = (1 - du) * (1 - du) * 0.115;
        } else delete this.cardDrop[cd.slot];
      }
      pushCard(cq, cd.cx, cd.cy, TABLE_TOP + 0.004 + dz, cd.ang, {
        h: cd.h, w: cd.w, tilt: cd.tilt,
        outer: { face: false }, inner: { face: false }
      });
    }
    for (i = 0; i < cq.length; i++) this._push3(list, cq[i], cq[i].p);

    /* الوشوش: عين الغماز بتبص على اللي اختاره، والعين اللي ناحيته هي اللي بتغمز */
    for (i = 0; i < this.heads.length; i++) {
      var hd = this.heads[i], k = hd.idx, an = this.anim(k), g = this.seatG[k];
      hd.gx = 0; hd.gy = 0; hd.wink = 0;
      if (an && an.kind === "wink" && g) {
        var tg = this.seatPos(an.to, SEAT_R - 0.2, HEAD_Z);
        var dx = tg[0] - hd.p[0], dy = tg[1] - hd.p[1];
        var rDot = dx * g.ax.r[0] + dy * g.ax.r[1];
        var fDot = dx * g.ax.f[0] + dy * g.ax.f[1];
        var amt = clamp(Math.atan2(rDot, max(0.06, fDot)) / 1.15, -1, 1);
        var on = an.t > 0.1 && an.t < 0.72;
        hd.gx = amt * 0.6 * (on ? 1 : 0.3);
        hd.wink = on ? (rDot >= 0 ? 1 : -1) : 0;
      }
      this._push3(list, hd, [hd.p]);
    }

    /* الأطراف */
    var limbs = [];
    for (i = 0; i < this.ids.length; i++) if (i !== this.myIdx) this.pushPlayer(limbs, i);
    for (i = 0; i < limbs.length; i++) this._push3(list, limbs[i], limbs[i].p);

    /* وهج تحت الكروت اللي لسه على الطربيزة */
    if (this.st && this.st.phase === "pick") {
      for (i = 0; i < this.cardHit.length; i++) {
        list.push({ z: 1.0, layer: 2.2, dot: null, glowAt: [this.cardHit[i].cx, this.cardHit[i].cy] });
      }
    }

    list.sort(function (a, b) { return (a.layer - b.layer) || (b.z - a.z); });
    if (typeof window !== "undefined" && window.__wkDebug) this._dbg = list;
    for (i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.glowAt) {
        var gc = cam.toCam([o.glowAt[0], o.glowAt[1], TABLE_TOP + 0.003]);
        if (gc[2] > NEAR) {
          var gs = cam.project(gc);
          if (gs) {
            var rr = 0.105 * cam.focal / gc[2];
            var rg = ctx.createRadialGradient(gs[0], gs[1], 0, gs[0], gs[1], rr);
            rg.addColorStop(0, "rgba(255,214,140,.40)");
            rg.addColorStop(0.55, "rgba(255,206,126,.16)");
            rg.addColorStop(1, "rgba(255,214,140,0)");
            ctx.fillStyle = rg;
            ctx.beginPath(); ctx.arc(gs[0], gs[1], rr, 0, PI * 2); ctx.fill();
          }
        }
        continue;
      }
      if (o.poly) {
        ctx.beginPath();
        ctx.moveTo(o.poly[0], o.poly[1]);
        for (j = 2; j < o.poly.length; j += 2) ctx.lineTo(o.poly[j], o.poly[j + 1]);
        ctx.closePath();
        ctx.fillStyle = o.c;
        ctx.fill();
        ctx.strokeStyle = o.c;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (o.dot) {
        ctx.beginPath();
        ctx.arc(o.dot[0], o.dot[1], o.dot[2], 0, PI * 2);
        ctx.fillStyle = o.c;
        ctx.fill();
      } else if (o.bone) {
        var bdx = o.x1 - o.x0, bdy = o.y1 - o.y0, L = sqrt(bdx * bdx + bdy * bdy) || 1;
        var nx = -bdy / L, ny = bdx / L, h0 = o.w0 / 2, h1 = o.w1 / 2;
        ctx.beginPath();
        ctx.moveTo(o.x0 + nx * h0, o.y0 + ny * h0);
        ctx.lineTo(o.x1 + nx * h1, o.y1 + ny * h1);
        ctx.lineTo(o.x1 - nx * h1, o.y1 - ny * h1);
        ctx.lineTo(o.x0 - nx * h0, o.y0 - ny * h0);
        ctx.closePath();
        ctx.fillStyle = o.bone.c;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(o.x0, o.y0, h0, 0, PI * 2);
        ctx.arc(o.x1, o.y1, h1, 0, PI * 2);
        ctx.fill();
        ctx.strokeStyle = o.bone.hl;
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = max(1, min(h0, h1) * 0.45);
        ctx.beginPath();
        ctx.moveTo(o.x0 - nx * h0 * 0.4 - 1.2, o.y0 - ny * h0 * 0.4 - 1.2);
        ctx.lineTo(o.x1 - nx * h1 * 0.4 - 1.2, o.y1 - ny * h1 * 0.4 - 1.2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (o.face) {
        drawCardFace(ctx, o.q, o.face);
      } else if (o.head) {
        drawHead(ctx, o.head, o.x, o.y, o.r);
      }
    }

    if (dk > 0.02) {
      var dg = ctx.createRadialGradient(w * 0.5, h * 0.55, 0, w * 0.5, h * 0.55, max(w, h) * 0.6);
      dg.addColorStop(0, "rgba(255,226,180," + (0.16 * dk).toFixed(3) + ")");
      dg.addColorStop(1, "rgba(255,226,180,0)");
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h);
    }
    this.labels(ctx);
    var glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.45, max(w, h) * 0.7);
    glow.addColorStop(0, "rgba(255,214,150,.12)");
    glow.addColorStop(0.42, "rgba(255,200,140,.035)");
    glow.addColorStop(1, "rgba(0,0,0,.38)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  };

  Scene.prototype.labels = function (ctx) {
    var cam = this.cam, i, w = this.w, h = this.h;
    ctx.font = "600 11px 'GT America', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (i = 0; i < this.ids.length; i++) {
      if (i === this.myIdx) continue;
      var p = this.seatPos(i, SEAT_R - 0.20, HEAD_Z + 0.28);
      var c = cam.toCam(p);
      if (c[2] < 0.35) continue;
      var s = cam.project(c);
      if (!s) continue;
      if (s[0] < 8 || s[0] > w - 8 || s[1] < 10 || s[1] > h - 10) continue;
      var txt = (this.names && this.names[this.ids[i]]) || "";
      if (!txt) continue;
      var out = this.st && this.st.down && this.st.down[this.ids[i]];
      var tw = ctx.measureText(txt).width;
      ctx.fillStyle = out ? "rgba(10,16,22,.5)" : "rgba(10,16,22,.78)";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(s[0] - tw / 2 - 6, s[1] - 9, tw + 12, 18, 9);
      else ctx.rect(s[0] - tw / 2 - 6, s[1] - 9, tw + 12, 18);
      ctx.fill();
      ctx.fillStyle = out ? "rgba(255,255,255,.4)" : "#dbe7f2";
      ctx.fillText(txt, s[0], s[1] + 4);
    }
    ctx.textAlign = "start";
  };

  Scene.prototype._bindInput = function () {
    var self = this, drag = null, tapStart = null;
    var c = this.canvas;
    if (!c) return;
    function pos(ev) {
      var r = c.getBoundingClientRect ? c.getBoundingClientRect() : { left: 0, top: 0 };
      var p = ev.touches ? ev.touches[0] : ev;
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    }
    function down(ev) {
      var p = pos(ev);
      drag = { x: p.x, y: p.y, yaw: self.lookYaw, pitch: self.lookPitch };
      tapStart = { x: p.x, y: p.y, t: Date.now() };
    }
    function move(ev) {
      if (!drag) return;
      var p = pos(ev);
      self.lookYaw = clamp(drag.yaw - (p.x - drag.x) * 0.005, -1.6, 1.6);
      self.lookPitch = clamp(drag.pitch - (p.y - drag.y) * 0.004, -0.7, 0.5);
      if (ev.cancelable) ev.preventDefault();
    }
    function up(ev) {
      if (tapStart) {
        var p = pos(ev);
        var moved = abs(p.x - tapStart.x) + abs(p.y - tapStart.y);
        if (moved < 12 && Date.now() - tapStart.t < 500) self.tapAt(p.x, p.y);
      }
      drag = null; tapStart = null;
    }
    c.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    c.addEventListener("touchstart", down, { passive: true });
    c.addEventListener("touchmove", move, { passive: false });
    c.addEventListener("touchend", up);
    window.addEventListener("resize", function () { self.resize(); });
  };

  Scene.prototype.tapAt = function (px, py) {
    var best = null;
    for (var i = 0; i < this.cardHit.length; i++) {
      var ch = this.cardHit[i];
      /* مساحة الدوس أكبر من الكارت نفسه شوية — الورقة صغيرة وصعب تتلمس بدقة */
      var qs = this.cardQuads({ cx: ch.cx, cy: ch.cy, z: ch.z, ang: ch.ang, h: ch.h * 1.20, w: ch.w * 1.55 });
      for (var k = 0; k < qs.length; k++) {
        if (inQuad(px, py, qs[k].pts) && (!best || qs[k].z < best.z)) best = { slot: this.cardHit[i].slot, z: qs[k].z };
      }
    }
    if (best && this.onPick) this.onPick(best.slot);
  };

  /* ---------- منطق اللعبة — كله عند المضيف ---------- */
  var MIN_PLAYERS = 3, MAX_PLAYERS = 10, COOLDOWN = 4200, ACCUSE_MS = 90000;

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function log(g, t) {
    g.log.push(t);
    if (g.log.length > 30) g.log.shift();
  }
  function deal(g) {
    var n = g.seats.length, pool = [], a, b, i;
    for (a = 0; a <= 6; a++) for (b = a; b <= 6; b++) if (!(a === 1 && b === 1)) pool.push(a * 7 + b);
    shuffle(pool);
    var vals = pool.slice(0, max(0, n - 1));
    vals.push(8);
    shuffle(vals);
    g.slotVals = vals;
  }
  function init(ids) {
    var g = {
      type: "wink", seats: ids.slice(), slotVals: [], picks: {}, winker: null,
      down: {}, out: {}, phase: "pick", events: [], seq: 0, log: [], winner: null,
      acc: null, accUntil: 0, lastWinkAt: 0, winkedAt: {}, startedAt: Date.now()
    };
    deal(g);
    log(g, "افردنا " + ids.length + " ورقة على الطربيزة. كل واحد يختار ورقته بنفسه.");
    return g;
  }
  function seatOf(g, id) { return g.seats.indexOf(id); }
  function alive(g) {
    return g.seats.filter(function (id) { return id !== g.winker && !g.down[id] && !g.out[id]; });
  }
  function checkEnd(g) {
    if (g.winner) return;
    /* لو لسه فيه واحد مطلوب منه يقول مين غمزله، الدور مايخلصش قبل ما
       يجاوب — عشان آخر واحد ينزّل ورقته يلاقي فرصته في الاتهام. */
    if (g.acc) return;
    if (g.winker && alive(g).length === 0) {
      g.winner = "winker";
      g.phase = "over";
      log(g, "كل اللاعبين نزلوا ورقهم — الغماز كسب.");
    }
  }
  function neighbors(g, id) {
    var i = seatOf(g, id), n = g.seats.length, out = [];
    if (n < 3) return out;
    out.push(g.seats[(i + 1) % n]);
    out.push(g.seats[(i - 1 + n) % n]);
    return out.filter(function (x, k, arr) { return x !== id && arr.indexOf(x) === k; });
  }
  function nameOf(g, id) { return (g.names && g.names[id]) || "لاعب"; }
  function pickedCount(g) { return Object.keys(g.picks).length; }

  /* شيل اللي خرج من الغرفة من الاختيارات، واقفل الاختيار لما الكل يخلص */
  function sync(g) {
    var k, changed = false;
    for (k in g.picks) {
      if (g.seats.indexOf(k) < 0) { delete g.picks[k]; changed = true; }
    }
    for (k in g.winkedAt) if (g.seats.indexOf(k) < 0) delete g.winkedAt[k];
    if (g.phase === "pick" && g.seats.length && pickedCount(g) >= g.seats.length) {
      g.phase = "play";
      log(g, "كل واحد شاف ورقته. اللعبة بدأت.");
      changed = true;
    }
    return changed;
  }

  function action(g, pid, msg) {
    if (!g || g.type !== "wink" || !msg) return false;
    var now = Date.now();

    if (msg.a === "again") {
      var ng = init(g.seats);
      for (var k in ng) g[k] = ng[k];
      return true;
    }
    if (g.phase === "over") return false;
    if (g.seats.indexOf(pid) < 0) return false;

    if (msg.a === "pick") {
      if (g.phase !== "pick") return false;
      if (g.picks[pid] != null) return false;
      var slot = parseInt(msg.slot, 10);
      if (!(slot >= 0 && slot < g.slotVals.length)) return false;
      for (var q in g.picks) if (g.picks[q] === slot) return false;
      g.picks[pid] = slot;
      if (g.slotVals[slot] === 8) g.winker = pid;
      sync(g);
      return true;
    }

    if (msg.a === "wink") {
      if (g.phase !== "play" || !g.winker) return false;
      if (pid !== g.winker || g.down[pid] || g.out[pid]) return false;
      var to = msg.to;
      if (!to || to === pid || g.seats.indexOf(to) < 0) return false;
      if (g.down[to] || g.out[to]) return false;
      if (now - g.lastWinkAt < COOLDOWN) return false;
      var kind = msg.kind === "kick" || msg.kind === "tap" ? msg.kind : "wink";
      if (kind !== "wink" && neighbors(g, pid).indexOf(to) < 0) return false;
      g.lastWinkAt = now;
      g.seq++;
      g.events.push({ s: g.seq, kind: kind, from: seatOf(g, pid), to: seatOf(g, to) });
      if (g.events.length > 8) g.events.shift();
      g.winkedAt[to] = { s: g.seq, kind: kind };
      return true;
    }

    if (msg.a === "down") {
      if (g.phase !== "play") return false;
      if (g.down[pid] || g.out[pid]) return false;
      g.down[pid] = true;
      /* الغماز يقدر ينزّل ورقته في أي وقت زي أي حد. وآخر واحد يفضل في
         الدور هو اللي عليه يقول مين الغماز — سواء كان حد غمزله أو لأ.
         اللي ينزّل ورقته بدري بيمشي من غير سؤال، عشان الغماز ميتكشفش. */
      if (g.winker && pid !== g.winker && alive(g).length === 0) {
        g.acc = { by: pid };
        g.accUntil = now + ACCUSE_MS;
      }
      log(g, nameOf(g, pid) + " نزّل ورقته.");
      checkEnd(g);
      return true;
    }

    if (msg.a === "accuse") {
      if (!g.acc || g.acc.by !== pid || g.winner) return false;
      var guess = msg.to;
      if (!guess || g.seats.indexOf(guess) < 0 || guess === pid) return false;
      if (guess === g.winker) {
        g.winner = "others";
        g.phase = "over";
        log(g, nameOf(g, pid) + " كشف الغماز — الغماز كان " + nameOf(g, g.winker) + ".");
      } else {
        g.out[pid] = true;
        g.down[pid] = true;
        log(g, nameOf(g, pid) + " اتهم " + nameOf(g, guess) + " وطلع غلط — خرج من الدور.");
        g.acc = null;
        checkEnd(g);
      }
      return true;
    }

    if (msg.a === "pass") {
      if (!g.acc || g.acc.by !== pid) return false;
      g.acc = null;
      log(g, nameOf(g, pid) + " عدّى الاتهام.");
      checkEnd(g);
      return true;
    }
    return false;
  }

  function pub(g) {
    sync(g);
    return {
      type: "wink", seats: g.seats.slice(), phase: g.phase, picks: g.picks,
      down: g.down, out: g.out, seq: g.seq, events: g.events.slice(),
      log: g.log.slice(-8), winner: g.winner, accBy: g.acc ? g.acc.by : null,
      startedAt: g.startedAt, cooldown: COOLDOWN,
      pickCount: pickedCount(g), maxPlayers: MAX_PLAYERS
    };
  }
  function priv(g, id) {
    var isW = id === g.winker && !!g.winker;
    var wa = g.winkedAt[id];
    var opts = [], i;
    for (i = 0; i < g.slotVals.length; i++) {
      var taken = false;
      for (var q in g.picks) if (g.picks[q] === i) taken = true;
      if (!taken) opts.push(i);
    }
    return {
      seat: seatOf(g, id), phase: g.phase,
      picked: g.picks[id] != null,
      card: g.picks[id] != null ? g.slotVals[g.picks[id]] : null,
      isWinker: isW,
      down: !!g.down[id], out: !!g.out[id],
      winkedSeq: wa ? wa.s : 0, winkKind: wa ? wa.kind : null,
      accuse: !!(g.acc && g.acc.by === id),
      canAct: isW && g.phase === "play" && !g.winner && !g.down[id],
      neighbors: isW ? neighbors(g, id) : [],
      targets: isW ? g.seats.filter(function (x) { return x !== id && !g.down[x] && !g.out[x]; }) : [],
      pickOptions: opts
    };
  }

  /* ---------- الشاشة ---------- */
  var WK = { scene: null, lastSeq: 0, ackSeq: 0, round: "", coolUntil: 0, pickKind: "wink", refresh: null };

  var PIPS_GRID = {
    0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
  };
  function pipHalf(n) {
    var on = PIPS_GRID[n] || [], out = "";
    for (var i = 0; i < 9; i++) {
      out += '<span style="display:block;width:5px;height:5px;border-radius:50%;margin:auto;' +
        (on.indexOf(i) >= 0 ? "background:#16202e" : "background:transparent") + '"></span>';
    }
    return '<span class="wk-half">' + out + "</span>";
  }
  function dominoHtml(v) {
    if (v == null) return "";
    var a = Math.floor(v / 7), b = v % 7;
    return '<span class="wk-dom">' + pipHalf(a) + pipHalf(b) + "</span>";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function shellHtml(st, me, ctx) {
    return '<div class="wk">' +
      '<div class="wk-stage">' +
        '<canvas class="wk-cv"></canvas>' +
        '<div class="wk-top"><span class="wk-chip">غمزة</span><span class="wk-chip" id="wkAlive"></span></div>' +
        '<div class="wk-mine"><span class="wk-mine-t" id="wkMineT">ورقتك</span><span id="wkMine"></span></div>' +
        '<div class="wk-alert" id="wkAlert" hidden></div>' +
        '<div class="wk-out" id="wkOut" hidden>خرجت من الدور — بص على الباقي</div>' +
        '<button class="wk-peek" id="wkPeek" type="button" data-wk="peek">تحت الطربيزة</button>' +
        '<div class="wk-panel" id="wkPanel"></div>' +
      "</div>" +
      '<div class="wk-log" id="wkLog"></div>' +
      (ctx && ctx.chatHtml ? ctx.chatHtml() : "") +
      "</div>";
  }

  function aliveLine(st) {
    var n = 0;
    for (var i = 0; i < st.seats.length; i++) if (!st.down[st.seats[i]]) n++;
    return n + " لسه في الدور";
  }

  function panelHtml(st, me, ctx) {
    var i, id;
    if (st.winner) {
      var txt = st.winner === "winker" ? "الغماز كسب 🔪" : st.winner === "aborted" ? "اللعبة اتوقفت" : "كشفتم الغماز 👏";
      var extra = st.winner === "others" && st.accBy ? "اللي كشفه: " + esc(ctx.name(st.accBy)) : "";
      // آخر الدور: المضيف بيلعب نفس اللعبة تاني أو يختار لعبة تانية.
      var over = ctx.isHost
        ? '<div class="wk-row3">' +
            '<button data-wk="again">العب تاني</button>' +
            '<button data-wk="pickgame" class="wk-second">اختار لعبة</button>' +
          "</div>"
        : '<span class="wk-hint">استنى المضيف: يلعب تاني أو يختار لعبة تانية</span>';
      return '<div class="wk-over"><b>' + txt + "</b><span>" + extra + "</span>" + over + "</div>";
    }
    if (st.phase === "pick") {
      if (me.picked) {
        return '<div class="wk-act"><p class="wk-hint">ورقتك في إيدك. مستنيين الباقي يختاروا (' +
          st.pickCount + " من " + st.seats.length + ").</p></div>";
      }
      return '<div class="wk-act"><p class="wk-hint">دوس على أي ورقة على الطربيزة تختارها — ' +
        st.pickCount + " من " + st.seats.length + " اختاروا. اللي معاه ١ و ١ هو الغماز.</p></div>";
    }
    if (me.accuse) {
      var html = '<div class="wk-accuse"><b>مين الغماز؟</b><p>انت آخر واحد في الدور — اختار اسم. لو غلط هتخرج من الدور.</p><div class="wk-names">';
      for (i = 0; i < st.seats.length; i++) {
        id = st.seats[i];
        if (id === ctx.meId) continue;
        html += '<button data-wk="accuse" data-id="' + esc(id) + '">' + esc(ctx.name(id)) + "</button>";
      }
      html += "</div>" + '<button class="wk-skip" data-wk="pass">مش عارف — عدّي</button></div>';
      return html;
    }
    if (me.canAct) {
      var cool = Date.now() < WK.coolUntil;
      var h = '<div class="wk-act">' +
        '<div class="wk-row3">' +
          '<button data-wk="kind" data-id="wink" class="' + (WK.pickKind === "wink" ? "is-on" : "") + '">عين</button>' +
          '<button data-wk="kind" data-id="kick" class="' + (WK.pickKind === "kick" ? "is-on" : "") + '">رجل</button>' +
          '<button data-wk="kind" data-id="tap" class="' + (WK.pickKind === "tap" ? "is-on" : "") + '">إيد</button>' +
        "</div>" +
        '<p class="wk-hint">' + (WK.pickKind === "wink" ? "غمزة العين لأي حد على الطربيزة — وشك بيلف ناحيته." : "خبطة الإيد من فوق الطربيزة على إيد اللي قاعد جنبك بس.") + "</p>" +
        '<div class="wk-names">';
      var list = me.targets || [];
      if (WK.pickKind !== "wink") {
        list = list.filter(function (x) { return (me.neighbors || []).indexOf(x) >= 0; });
      }
      for (i = 0; i < list.length; i++) {
        h += '<button data-wk="act" data-id="' + esc(list[i]) + '"' + (cool ? " disabled" : "") + ">" + esc(ctx.name(list[i])) + "</button>";
      }
      h += "</div>" + (cool ? '<p class="wk-hint">استنى شوية قبل الحركة اللي بعدها.</p>' : "") +
        '<button class="wk-skip" data-wk="down">نزّل ورقتك</button>' +
        '<p class="wk-hint">لو نزّلت ورقتك بدري هتخرج من الدور والباقي هيكمّلوا.</p></div>';
      return h;
    }
    if (me.down || me.out) return '<div class="wk-act"><p class="wk-hint">انت خارج الدور — بتتفرج.</p></div>';
    return '<div class="wk-act"><button class="on-btn on-btn-blue" data-wk="down">نزّل ورقتك</button>' +
      '<p class="wk-hint">لو حد غمزلك هتلاقي رسالة. تقدر تنزّل ورقتك في أي وقت.</p></div>';
  }

  function patch(view, st, me, ctx) {
    var alive = document.getElementById("wkAlive");
    if (alive) alive.textContent = aliveLine(st);
    var mine = document.getElementById("wkMine");
    if (mine) mine.innerHTML = dominoHtml(me.card);
    var mt = document.getElementById("wkMineT");
    if (mt) mt.textContent = me.isWinker ? "انت الغماز 👀" : (me.picked ? "ورقتك" : "لسه مختارتش");
    var out = document.getElementById("wkOut");
    if (out) out.hidden = !(me.down || me.out) || !!st.winner;
    var panel = document.getElementById("wkPanel");
    if (panel) panel.innerHTML = panelHtml(st, me, ctx);
    var alertBox = document.getElementById("wkAlert");
    if (alertBox) {
      var fresh = (me.winkedSeq || 0) > WK.ackSeq && !me.down && !me.out && !st.winner;
      alertBox.hidden = !fresh;
      if (fresh) {
        var how = me.winkKind === "kick" ? "خبطة رجل تحت الطربيزة" : me.winkKind === "tap" ? "خبطة إيد على إيدك" : "غمزة عين";
        alertBox.innerHTML = "<b>حد غمزلك 👀</b><p>حسيت بـ" + how + ". بص حوالين بسرعة — مين اللي عمل الحركة؟</p>" +
          '<div class="wk-row3"><button data-wk="down">نزّل ورقتك</button><button data-wk="wait">استنى شوية</button></div>';
      }
    }
    var pk = document.getElementById("wkPeek");
    if (pk && WK.scene) pk.classList.toggle("is-on", !!WK.scene.duck);
    var lg = document.getElementById("wkLog");
    if (lg) lg.innerHTML = (st.log || []).slice(-4).map(function (t) { return "<span>" + esc(t) + "</span>"; }).join("");
  }

  function render(view, st, me, ctx) {
    var round = st.startedAt + "|" + st.seats.join(",");
    var shell = view.querySelector(".wk");
    if (!shell || WK.round !== round) {
      view.innerHTML = shellHtml(st, me, ctx);
      WK.round = round;
      WK.ackSeq = 0;
      WK.lastSeq = 0;
      WK.shell = view.querySelector(".wk");
      var cv = view.querySelector(".wk-cv");
      var sc = new Scene(cv);
      WK.scene = sc;
      sc.onPick = function (slot) { if (ctx.send) ctx.send({ a: "pick", slot: slot }); };
      var loop = function () {
        if (sc !== WK.scene || !document.body.contains(sc.canvas)) return;
        sc.now = (window.performance && performance.now) ? performance.now() : Date.now();
        sc.draw();
        sc.raf = requestAnimationFrame(loop);
      };
      sc.resize();
      requestAnimationFrame(loop);
      bindShell(WK.shell, ctx);
    }
    var nm = {}, q;
    for (q = 0; q < st.seats.length; q++) nm[st.seats[q]] = ctx.name(st.seats[q]);
    WK.scene.names = nm;
    WK.scene.setup(st.seats, ctx.meId, st, me);
    if (st.seq > WK.lastSeq) {
      for (var i = 0; i < st.events.length; i++) {
        var ev = st.events[i];
        if (ev.s > WK.lastSeq) WK.scene.play(ev.kind, ev.from, ev.to);
      }
      WK.lastSeq = st.seq;
    }
    patch(view, st, me, ctx);
  }

  function bindShell(shell, ctx) {
    shell.addEventListener("click", function (ev) {
      var el = ev.target.closest("[data-wk]");
      if (!el || el.disabled) return;
      ev.preventDefault();
      var act = el.getAttribute("data-wk");
      if (act === "kind") { WK.pickKind = el.getAttribute("data-id"); if (WK.refresh) WK.refresh(); return; }
      if (act === "act") {
        WK.coolUntil = Date.now() + 4400;
        ctx.send({ a: "wink", kind: WK.pickKind, to: el.getAttribute("data-id") });
        return;
      }
      if (act === "down") { ctx.send({ a: "down" }); return; }
      if (act === "wait") { WK.ackSeq = 1e9; if (WK.refresh) WK.refresh(); return; }
      if (act === "accuse") { ctx.send({ a: "accuse", to: el.getAttribute("data-id") }); return; }
      if (act === "pass") { ctx.send({ a: "pass" }); return; }
      if (act === "again") { if (ctx.restart) ctx.restart(); return; }
      if (act === "pickgame") { if (ctx.pickGame) ctx.pickGame(); return; }
      if (act === "peek") {
        if (WK.scene) WK.scene.duck = !WK.scene.duck;
        el.classList.toggle("is-on", !!(WK.scene && WK.scene.duck));
        return;
      }
    });
  }

  window.Wink = {
    init: init,
    action: action,
    pub: pub,
    priv: priv,
    render: render,
    min: MIN_PLAYERS,
    max: MAX_PLAYERS,
    _setRefresh: function (fn) { WK.refresh = fn; },
    _scene: function () { return WK.scene; }
  };
})();

