/* wink.js — «غمزة»: لعبة الغماز بمنظور الشخص الأول.
   الرسم 3D على كانفس 2D (إسقاط منظوري + ترتيب بالمحيط)، ومنطق اللعبة كله
   عند المضيف. online.js بيوصّل الغرفة بالملف ده وبس. */
(function () {
  "use strict";

  var PI = Math.PI, cos = Math.cos, sin = Math.sin, abs = Math.abs, sqrt = Math.sqrt;

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function unit(a) { var l = sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function rgb(hex) {
    var h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function css(c) { return "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")"; }
  var LIGHT = unit([-0.32, -0.5, 0.8]);

  /* ---------- كاميرا ---------- */
  function Camera() {
    this.pos = [0, 0, 1.2]; this.yaw = 0; this.pitch = -0.16;
    this.f = [0, 1, 0]; this.r = [1, 0, 0]; this.u = [0, 0, 1];
    this.focal = 600; this.cx = 0; this.cy = 0; this.w = 1; this.h = 1;
  }
  Camera.prototype.resize = function (w, h) {
    this.w = w; this.h = h;
    this.focal = (h * 0.5) / Math.tan(0.8);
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

  var NEAR = 0.1;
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

  /* ---------- أشكال ---------- */
  function addQuad(out, a, b, c, d, col, n) {
    var k = 0.6 + 0.52 * Math.max(0, dot(unit(n), LIGHT));
    out.push({ p: [a, b, c, d], c: css([col[0] * k, col[1] * k, col[2] * k]) });
  }
  function addBox(out, cx, cy, z0, sx, sy, sz, ang, col) {
    var hx = sx / 2, hy = sy / 2, ca = cos(ang || 0), sa = sin(ang || 0);
    function P(x, y, z) { return [cx + x * ca - y * sa, cy + x * sa + y * ca, z]; }
    var z1 = z0 + sz;
    var v = [P(-hx, -hy, z0), P(hx, -hy, z0), P(hx, hy, z0), P(-hx, hy, z0),
             P(-hx, -hy, z1), P(hx, -hy, z1), P(hx, hy, z1), P(-hx, hy, z1)];
    addQuad(out, v[4], v[7], v[6], v[5], col, [0, 0, 1]);
    addQuad(out, v[0], v[1], v[5], v[4], col, [sa, -ca, 0]);
    addQuad(out, v[1], v[2], v[6], v[5], col, [ca, sa, 0]);
    addQuad(out, v[2], v[3], v[7], v[6], col, [-sa, ca, 0]);
    addQuad(out, v[3], v[0], v[4], v[7], col, [-ca, -sa, 0]);
  }
  function addCyl(out, cx, cy, z0, r, h, segs, col) {
    var z1 = z0 + h, i;
    for (i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      var x0 = cx + r * cos(a0), y0 = cy + r * sin(a0), x1 = cx + r * cos(a1), y1 = cy + r * sin(a1);
      addQuad(out, [x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1], col,
        [(cos(a0) + cos(a1)) / 2, (sin(a0) + sin(a1)) / 2, 0]);
    }
    for (i = 0; i < segs; i++) {
      var b0 = i / segs * PI * 2, b1 = (i + 1) / segs * PI * 2;
      addQuad(out, [cx, cy, z1],
        [cx + r * cos(b0), cy + r * sin(b0), z1],
        [cx + r * cos(b1), cy + r * sin(b1), z1], [cx, cy, z1], col, [0, 0, 1]);
    }
  }
  function addPolyDisc(out, cx, cy, z, r, segs, col) {
    var pts = [], i;
    for (i = 0; i < segs; i++) {
      var a = i / segs * PI * 2;
      pts.push([cx + r * cos(a), cy + r * sin(a), z]);
    }
    addQuad(out, pts[0], pts[1], pts[2], pts[3], col, [0, 0, 1]);
    out[out.length - 1].p = pts;
  }
  function addDisc(out, cx, cy, z, r, segs, col) {
    for (var i = 0; i < segs; i++) {
      var a0 = i / segs * PI * 2, a1 = (i + 1) / segs * PI * 2;
      addQuad(out, [cx, cy, z],
        [cx + r * cos(a0), cy + r * sin(a0), z],
        [cx + r * cos(a1), cy + r * sin(a1), z], [cx, cy, z], col, [0, 0, 1]);
    }
  }

  /* ---------- ثوابت اللعبة ---------- */
  var TABLE_R = 0.84, TABLE_TOP = 0.74, TABLE_TH = 0.06;
  var SEAT_R = 1.56, SEAT_H = 0.45;
  var CAM_R = 1.44, CAM_H = 1.24;
  var HEAD_Z = 0.97, HEAD_R = 0.165, HEAD_H = 0.32;
  var CARD_R = 0.58;

  var SKINS = ["#e8b58a", "#c98b5e", "#a86a3f", "#f0c9a4", "#8d5633", "#dda173", "#b97c4c", "#f2d2b3", "#9c6338", "#e0aa7f"];
  var SHIRTS = ["#3b6fd4", "#c8503f", "#3f9c74", "#8a5bc4", "#d09a2e", "#2f8fa8", "#b8497f", "#5b6b8a", "#4d9c3f", "#a4562a"];
  var TROUSERS = ["#24304a", "#3a3a46", "#2c3f33", "#4a3340", "#333a2c", "#2b3550", "#443a2e", "#31384a", "#3d2f3d", "#2f3b3f"];

  /* ---------- المشهد ---------- */
  function Scene(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cam = new Camera();
    this.lookYaw = 0; this.lookPitch = 0;
    this.faces = []; this.dots = []; this.cards = [];
    this.seats = []; this.myIdx = 0; this.st = null; this.me = null;
    this.events = []; this.raf = 0; this.dpr = 1;
    this.duck = 0; this.duckT = 0;
    this.now = 0;
    this._bindInput();
    this.resize();
  }

  Scene.prototype.seatPos = function (k, r, z) {
    var n = this.ids.length || 1;
    var a = -PI / 2 + (k - this.myIdx) * PI * 2 / n;
    return [r * cos(a), r * sin(a), z];
  };
  Scene.prototype.seatAngle = function (k) {
    var n = this.ids.length || 1;
    return -PI / 2 + (k - this.myIdx) * PI * 2 / n + PI / 2;
  };

  Scene.prototype.resize = function () {
    var c = this.canvas;
    if (!c) return;
    var w = c.clientWidth || 320, h = c.clientHeight || 320;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * this.dpr);
    c.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.cam.resize(w, h);
    this.w = w; this.h = h;
  };

  Scene.prototype.setup = function (seats, myId, st, me) {
    this.ids = (seats || []).slice();
    this.myIdx = Math.max(0, this.ids.indexOf(myId));
    this.st = st; this.me = me;
    this.faces = []; this.dots = []; this.cards = [];
    var F = this.faces, D = this.dots, n = this.ids.length, i;

    /* أوضة + أرض */
    addCyl(F, 0, 0, 0, 4.4, 2.9, 16, rgb("#16202e"));
    addPolyDisc(F, 0, 0, 2.9, 4.4, 16, rgb("#0b1119"));
    addPolyDisc(F, 0, 0, 0.01, 4.4, 20, rgb("#151d29"));
    addPolyDisc(F, 0, 0, 0.02, 2.6, 20, rgb("#1b2532"));
    addPolyDisc(F, 0, 0, 0.03, 1.0, 16, rgb("#243040"));

    /* الطربيزة */
    for (var lg2 = 0; lg2 < 4; lg2++) {
      var la = PI / 4 + lg2 * PI / 2;
      addBox(F, cos(la) * 0.62, sin(la) * 0.62, 0, 0.09, 0.09, TABLE_TOP - TABLE_TH, 0, rgb("#5a3f2c"));
    }
    addCyl(F, 0, 0, TABLE_TOP - TABLE_TH, TABLE_R, TABLE_TH, 22, rgb("#7a5537"));
    addDisc(F, 0, 0, TABLE_TOP + 0.001, TABLE_R, 22, rgb("#8a6242"));

    /* الكراسي + اللاعبين */
    for (i = 0; i < n; i++) {
      var k = i;                       // k=0 هو اللي انت قاعد فيه
      var ang = this.seatAngle(k);
      var p = this.seatPos(k, SEAT_R, 0);
      var chair = rgb("#2b3446");
      addBox(F, p[0], p[1], SEAT_H - 0.05, 0.46, 0.46, 0.05, ang, chair);
      var bp = this.seatPos(k, SEAT_R + 0.2, 0);
      addBox(F, bp[0], bp[1], SEAT_H, 0.46, 0.08, 0.52, ang, chair);
      addBox(F, p[0], p[1], 0, 0.07, 0.07, SEAT_H - 0.05, ang, rgb("#20283a"));

      if (k === this.myIdx) continue;  // جسمك انت مش قدام عينك

      var torso = this.seatPos(k, SEAT_R - 0.16, 0);
      var skin = rgb(SKINS[i % SKINS.length]);
      var shirt = rgb(SHIRTS[i % SHIRTS.length]);
      var trouser = rgb(TROUSERS[i % TROUSERS.length]);
      addBox(F, torso[0], torso[1], SEAT_H + 0.02, 0.38, 0.26, 0.46, ang, shirt);
      var hp = this.seatPos(k, SEAT_R - 0.18, 0);
      addCyl(F, hp[0], hp[1], HEAD_Z, HEAD_R, HEAD_H, 8, skin);
      addDisc(F, hp[0], hp[1], HEAD_Z + HEAD_H, HEAD_R * 0.96, 8, rgb("#2a2018"));
      addBox(F, torso[0], torso[1], SEAT_H + 0.02, 0.06, 0.06, 0.03, ang, skin);

      /* إيدين على الطربيزة */
      var ra = -PI / 2 + (k - this.myIdx) * PI * 2 / n;
      var rux = cos(ra), ruy = sin(ra);          // اتجاه لبرة
      var tux = -ruy, tuy = rux;                 // اتجاه عرضي (يمين/شمال)
      var side = 0.17;
      var shL = this.seatPos(k, SEAT_R - 0.3, SEAT_H + 0.4);
      var shR = this.seatPos(k, SEAT_R - 0.3, SEAT_H + 0.4);
      shL = [shL[0] - tux * side, shL[1] - tuy * side, shL[2]];
      shR = [shR[0] + tux * side, shR[1] + tuy * side, shR[2]];
      var hL = this.seatPos(k, TABLE_R - 0.13, TABLE_TOP + 0.03);
      hL = [hL[0] - tux * 0.1, hL[1] - tuy * 0.1, hL[2]];
      var hR = this.seatPos(k, TABLE_R - 0.13, TABLE_TOP + 0.03);
      hR = [hR[0] + tux * 0.1, hR[1] + tuy * 0.1, hR[2]];
      D.push({ kind: "limb", a: shL, b: hL, w: 0.075, c: css(shirt), own: k, part: "arm" });
      D.push({ kind: "limb", a: shR, b: hR, w: 0.075, c: css(shirt), own: k, part: "arm" });
      D.push({ kind: "dot", p: hL, r: 0.052, c: css(skin), own: k, part: "arm" });
      D.push({ kind: "dot", p: hR, r: 0.052, c: css(skin), own: k, part: "arm" });

      /* رجلين تحت الطربيزة */
      var hip = this.seatPos(k, SEAT_R - 0.12, SEAT_H + 0.02);
      var knee = this.seatPos(k, 1.02, 0.52);
      var foot = this.seatPos(k, 0.6, 0.1);
      D.push({ kind: "limb", a: hip, b: knee, w: 0.16, c: css(trouser), own: k, part: "leg" });
      D.push({ kind: "limb", a: knee, b: foot, w: 0.135, c: css(trouser), own: k, part: "leg" });
      D.push({ kind: "dot", p: foot, r: 0.06, c: css(rgb("#1a1a1e")), own: k, part: "leg" });

      /* عينين على الوش اللي ناحية الطربيزة */
      var eye = this.seatPos(k, SEAT_R - 0.18, HEAD_Z + HEAD_H * 0.6);
      var fx = -rux * HEAD_R * 0.86, fy = -ruy * HEAD_R * 0.86;
      var ex = tux * 0.068, ey = tuy * 0.068;
      D.push({ kind: "eye", p: [eye[0] + fx - ex, eye[1] + fy - ey, eye[2]], r: 0.042, seat: k, side: -1 });
      D.push({ kind: "eye", p: [eye[0] + fx + ex, eye[1] + fy + ey, eye[2]], r: 0.042, seat: k, side: 1 });

    }

    /* كروت الدومنة على الطربيزة */
    for (i = 0; i < n; i++) {
      var cp = this.seatPos(i, CARD_R, TABLE_TOP + 0.012);
      this.cards.push({ k: i, p: cp, ang: this.seatAngle(i) });
    }


    this.cam.pos = this.seatPos(this.myIdx, CAM_R, CAM_H);
    this.cam.yaw = 0;
  };

  var PIPS = {
    0: [], 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]
  };

  Scene.prototype.play = function (kind, from, to) {
    if (from == null) return;
    this.events.push({ kind: kind, from: from, to: to == null ? from : to, t0: this.now });
    if (this.events.length > 6) this.events.shift();
  };
  Scene.prototype.anim = function (k) {
    for (var i = this.events.length - 1; i >= 0; i--) {
      var e = this.events[i];
      if (e.from !== k) continue;
      var t = (this.now - e.t0) / 1900;
      if (t < 0 || t > 1) continue;
      return { kind: e.kind, t: t, to: e.to, e: e };
    }
    return null;
  };

  Scene.prototype._push3 = function (list, item, pts, drawFn) {
    var cam = this.cam, cs = [], i, all = true, any = false;
    for (i = 0; i < pts.length; i++) {
      var c = cam.toCam(pts[i]);
      cs.push(c);
      if (c[2] >= NEAR) any = true; else all = false;
    }
    if (!any) return;
    if (item.kind === "poly") {
      var cl = all ? cs : clipNear(cs);
      if (!cl) return;
      var p2 = [], zs = 0;
      for (i = 0; i < cl.length; i++) {
        var s = cam.project(cl[i]);
        if (!s) return;
        p2.push(s[0], s[1]);
        zs += cl[i][2];
      }
      list.push({ z: zs / cl.length, poly: p2, c: item.c });
    } else if (item.kind === "dot") {
      var s2 = cam.project(cs[0]);
      if (!s2) return;
      list.push({ z: cs[0][2], dot: [s2[0], s2[1], Math.max(0.7, item.r * cam.focal / cs[0][2])], c: item.c });
    } else if (item.kind === "limb") {
      var A = item.a || pts[0], B = item.b || pts[1];
      var a = cam.toCam(A), b = cam.toCam(B);
      if (a[2] < NEAR && b[2] < NEAR) return;
      if (a[2] < NEAR) a = lerp3(a, b, (NEAR - a[2]) / (b[2] - a[2]) * 0.98 + 0.01);
      if (b[2] < NEAR) b = lerp3(b, a, (NEAR - b[2]) / (a[2] - b[2]) * 0.98 + 0.01);
      var pa = cam.project(a), pb = cam.project(b);
      if (!pa || !pb) return;
      var wd = Math.max(1, item.w * cam.focal / ((a[2] + b[2]) / 2));
      list.push({ z: (a[2] + b[2]) / 2, limb: [pa[0], pa[1], pb[0], pb[1], wd], c: item.c });
    }
  };

  Scene.prototype.draw = function () {
    var ctx = this.ctx, cam = this.cam, self = this, i, j;
    if (!ctx) return;
    if (this.canvas && (this.canvas.clientWidth !== this.w || this.canvas.clientHeight !== this.h)) this.resize();
    var want = this.duck ? 1 : 0;
    this.duckT += (want - this.duckT) * 0.16;
    if (Math.abs(want - this.duckT) < 0.004) this.duckT = want;
    var dk = this.duckT;
    cam.pos[2] = lerp(CAM_H, 0.64, dk);
    var camR = lerp(CAM_R, 1.16, dk);
    var myp = this.seatPos(this.myIdx, camR, 0);
    cam.pos[0] = myp[0];
    cam.pos[1] = myp[1];
    cam.yaw = this.lookYaw;
    cam.pitch = lerp(-0.15, 0.02, dk) + this.lookPitch * (1 - dk * 0.4);
    cam.aim();
    var w = this.w, h = this.h;
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0a1119");
    bg.addColorStop(0.55, "#101a26");
    bg.addColorStop(1, "#070c12");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var list = [];
    for (i = 0; i < this.faces.length; i++) {
      this._push3(list, { kind: "poly", c: this.faces[i].c }, this.faces[i].p);
    }

    /* الكروت */
    for (i = 0; i < this.cards.length; i++) {
      var cd = this.cards[i];
      var a = cd.ang;
      var ux = cos(a + PI / 2), uy = sin(a + PI / 2);
      var vx = cos(a), vy = sin(a);
      var hl = 0.1, hw = 0.05;
      var C = function (su, sv) {
        return [cd.p[0] + ux * su * hw + vx * sv * hl, cd.p[1] + uy * su * hw + vy * sv * hl, cd.p[2]];
      };
      var down = this.cardDown(cd.k);
      this._push3(list, { kind: "poly", c: down ? "#f2ead8" : "#1b2a44" },
        [C(-1, -1), C(1, -1), C(1, 1), C(-1, 1)]);
      if (down) {
        var val = this.cardValue(cd.k);
        var parts = [Math.floor(val / 7), val % 7];
        for (j = 0; j < 2; j++) {
          var pips = PIPS[parts[j]] || [];
          for (var q = 0; q < pips.length; q++) {
            var pp = C(pips[q][0] * 0.55, (j === 0 ? -0.45 : 0.45) + pips[q][1] * 0.28);
            this._push3(list, { kind: "dot", r: 0.011, c: "#1a1a1a" }, [pp]);
          }
        }
      }
    }

    /* الأجسام المتحركة */
    for (i = 0; i < this.dots.length; i++) {
      var it = this.dots[i];
      var an = it.own != null ? this.anim(it.own) : null;
      if (an) {
        if (an.kind === "kick" && it.part === "leg") continue;
        if (an.kind === "tap" && it.part === "arm") continue;
      }
      if (it.kind === "eye") {
        var closed = false;
        var wa = this.anim(it.seat);
        if (wa && wa.kind === "wink") {
          var t = wa.t;
          if (t > 0.1 && t < 0.62 && it.side === this.eyeSide(it.seat)) closed = true;
        }
        if (closed) {
          var e1 = [it.p[0] - 0.03, it.p[1] - 0.03, it.p[2]];
          var e2 = [it.p[0] + 0.03, it.p[1] + 0.03, it.p[2]];
          this._push3(list, { kind: "limb", w: 0.016, c: "#241a12" }, [e1, e2]);
        } else {
          this._push3(list, { kind: "dot", r: it.r, c: "#f7f7fb" }, [it.p]);
          this._push3(list, { kind: "dot", r: it.r * 0.5, c: "#20160e" }, [it.p]);
        }
      } else if (it.kind === "dot") {
        this._push3(list, it, [it.p]);
      } else if (it.kind === "limb") {
        this._push3(list, it, [it.a, it.b]);
      }
    }

    /* حركة الغمز */
    for (i = 0; i < this.events.length; i++) {
      var ev = this.events[i];
      var t2 = (this.now - ev.t0) / 1900;
      if (t2 < 0 || t2 > 1) continue;
      var ease = t2 < 0.25 ? t2 / 0.25 : t2 < 0.6 ? 1 : 1 - (t2 - 0.6) / 0.4;
      ease = Math.max(0, Math.min(1, ease));
      if (ev.kind === "kick") {
        var hip = this.seatPos(ev.from, SEAT_R - 0.12, SEAT_H + 0.02);
        var foot0 = this.seatPos(ev.from, 0.6, 0.1);
        var foot1 = this.seatPos(ev.to, 0.5, 0.14);
        var foot = lerp3(foot0, foot1, ease);
        var knee = lerp3(this.seatPos(ev.from, 1.0, 0.5), this.seatPos(ev.to, 0.82, 0.34), ease);
        this._push3(list, { kind: "limb", w: 0.17, c: css(rgb(TROUSERS[ev.from % TROUSERS.length]).map(function (x) { return Math.min(255, x * 1.45 + 18); })) }, [hip, knee]);
        this._push3(list, { kind: "limb", w: 0.14, c: css(rgb(TROUSERS[ev.from % TROUSERS.length]).map(function (x) { return Math.min(255, x * 1.45 + 18); })) }, [knee, foot]);
        var tf = this.seatPos(ev.to, 0.6, 0.1);
        var tj = ease * 0.09;
        this._push3(list, { kind: "dot", r: 0.065, c: "#141418" }, [[tf[0] + tj, tf[1], tf[2]]]);
        if (ease > 0.55) {
          this._push3(list, { kind: "dot", r: 0.05 * (1.4 - ease), c: "rgba(255,214,120,.85)" },
            [[tf[0] + tj * 1.2, tf[1], tf[2] + 0.06]]);
        }
      } else if (ev.kind === "tap") {
        var sh = this.seatPos(ev.from, SEAT_R - 0.3, SEAT_H + 0.42);
        var h0 = this.seatPos(ev.from, TABLE_R - 0.13, TABLE_TOP + 0.03);
        var h1 = this.seatPos(ev.to, 0.6, 0.56);
        var hand = lerp3(h0, h1, ease);
        hand = [hand[0], hand[1], lerp(hand[2], h1[2], ease)];
        this._push3(list, { kind: "limb", w: 0.075, c: css(rgb(SHIRTS[ev.from % SHIRTS.length])) }, [sh, hand]);
        this._push3(list, { kind: "dot", r: 0.05, c: css(rgb(SKINS[ev.from % SKINS.length])) }, [hand]);
        if (ease > 0.55) {
          this._push3(list, { kind: "dot", r: 0.045 * (1.4 - ease), c: "rgba(255,214,120,.8)" },
            [[hand[0], hand[1], hand[2] + 0.05]]);
        }
      }
    }

    this._last = list.length;
    list.sort(function (a, b) { return b.z - a.z; });
    for (i = 0; i < list.length; i++) {
      var o = list[i];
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
      } else if (o.limb) {
        ctx.beginPath();
        ctx.moveTo(o.limb[0], o.limb[1]);
        ctx.lineTo(o.limb[2], o.limb[3]);
        ctx.lineWidth = o.limb[4];
        ctx.lineCap = "round";
        ctx.strokeStyle = o.c;
        ctx.stroke();
      }
    }
    this._eyeSideFor = -1;
    this.labels(ctx);
    var glow = ctx.createRadialGradient(w * 0.5, h * 0.52, 0, w * 0.5, h * 0.52, Math.max(w, h) * 0.62);
    glow.addColorStop(0, "rgba(255,214,150,.10)");
    glow.addColorStop(0.45, "rgba(255,200,140,.03)");
    glow.addColorStop(1, "rgba(0,0,0,.30)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  };

  Scene.prototype.eyeSide = function (k) {
    if (this._eyeSideFor === k) return this._eyeSideVal;
    var best = -1, bd = -1;
    for (var i = 0; i < this.dots.length; i++) {
      var d = this.dots[i];
      if (d.kind !== "eye" || d.seat !== k) continue;
      var dx = d.p[0] - this.cam.pos[0], dy = d.p[1] - this.cam.pos[1], dz = d.p[2] - this.cam.pos[2];
      var dd = dx * dx + dy * dy + dz * dz;
      if (bd < 0 || dd < bd) { bd = dd; best = d.side; }
    }
    this._eyeSideFor = k; this._eyeSideVal = best;
    return best;
  };

  Scene.prototype.labels = function (ctx) {
    var cam = this.cam, i, w = this.w, h = this.h;
    ctx.font = "600 11px 'GT America', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (i = 0; i < this.ids.length; i++) {
      if (i === this.myIdx) continue;
      var p = this.seatPos(i, SEAT_R - 0.18, HEAD_Z + HEAD_H + 0.24);
      var c = cam.toCam(p);
      if (c[2] < 0.35) continue;
      var s = cam.project(c);
      if (!s) continue;
      if (s[0] < 8 || s[0] > w - 8 || s[1] < 10 || s[1] > h - 10) continue;
      var txt = (this.names && this.names[this.ids[i]]) || "";
      if (!txt) continue;
      var out = this.st && this.st.down && this.st.down[this.ids[i]];
      var tw = ctx.measureText(txt).width;
      ctx.fillStyle = out ? "rgba(10,16,22,.55)" : "rgba(10,16,22,.8)";
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(s[0] - tw / 2 - 6, s[1] - 9, tw + 12, 18, 9) : ctx.rect(s[0] - tw / 2 - 6, s[1] - 9, tw + 12, 18);
      ctx.fill();
      ctx.fillStyle = out ? "rgba(255,255,255,.4)" : "#dbe7f2";
      ctx.fillText(txt, s[0], s[1] + 4);
    }
    ctx.textAlign = "start";
  };

  Scene.prototype.cardDown = function (k) {
    var st = this.st;
    if (!st || !st.down) return false;
    var id = this.ids && this.ids[k];
    return !!(id && st.down[id]);
  };
  Scene.prototype.cardValue = function (k) {
    var st = this.st;
    var id = this.ids && this.ids[k];
    if (!st || !st.values || !id) return 0;
    return st.values[id] == null ? 0 : st.values[id];
  };

  Scene.prototype._bindInput = function () {
    var self = this, drag = null;
    var c = this.canvas;
    if (!c) return;
    function down(ev) {
      var p = ev.touches ? ev.touches[0] : ev;
      drag = { x: p.clientX, y: p.clientY, yaw: self.lookYaw, pitch: self.lookPitch };
      c.setPointerCapture && ev.pointerId != null && c.setPointerCapture(ev.pointerId);
    }
    function move(ev) {
      if (!drag) return;
      var p = ev.touches ? ev.touches[0] : ev;
      self.lookYaw = Math.max(-1.5, Math.min(1.5, drag.yaw - (p.clientX - drag.x) * 0.006));
      self.lookPitch = Math.max(-0.72, Math.min(0.5, drag.pitch - (p.clientY - drag.y) * 0.005));
      if (ev.cancelable) ev.preventDefault();
    }
    function up() { drag = null; }
    c.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    c.addEventListener("touchstart", down, { passive: true });
    c.addEventListener("touchmove", move, { passive: false });
    c.addEventListener("touchend", up);
    window.addEventListener("resize", function () { self.resize(); });
  };

  /* ---------- منطق اللعبة — كله عند المضيف ---------- */
  var MIN_PLAYERS = 3, COOLDOWN = 4200, ACCUSE_MS = 60000;

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function log(g, t) {
    g.log.push(t);
    if (g.log.length > 24) g.log.shift();
  }

  function deal(g) {
    var ids = g.seats, n = ids.length, pool = [], a, b;
    for (a = 0; a <= 6; a++) for (b = a; b <= 6; b++) if (!(a === 1 && b === 1)) pool.push(a * 7 + b);
    shuffle(pool);
    g.vals = {};
    g.winker = ids[Math.floor(Math.random() * n)];
    for (var i = 0; i < n; i++) {
      g.vals[ids[i]] = ids[i] === g.winker ? 8 : pool[i];
    }
  }

  function init(ids) {
    var g = {
      type: "wink", seats: ids.slice(), vals: {}, winker: null,
      down: {}, out: {}, phase: "look", events: [], seq: 0, log: [],
      winner: null, acc: null, accUntil: 0, lastWinkAt: 0, winkedAt: {},
      startedAt: Date.now()
    };
    deal(g);
    log(g, "اتوزعت " + ids.length + " ورقة على " + ids.length + " لاعبين. كل واحد بيشوف ورقته بس.");
    return g;
  }

  function seatOf(g, id) { return g.seats.indexOf(id); }
  function alive(g) {
    return g.seats.filter(function (id) { return id !== g.winker && !g.down[id] && !g.out[id]; });
  }
  function checkEnd(g) {
    if (g.winner) return;
    if (alive(g).length === 0) {
      g.winner = "winker";
      g.phase = "over";
      log(g, "كل اللاعبين نزّلوا ورقهم — الغماز كسب.");
    }
  }
  function neighbors(g, id) {
    var i = seatOf(g, id), n = g.seats.length;
    var out = [];
    if (n < 2) return out;
    out.push(g.seats[(i + 1) % n]);
    out.push(g.seats[(i - 1 + n) % n]);
    return out.filter(function (x, k, arr) { return x !== id && arr.indexOf(x) === k; });
  }

  function action(g, pid, msg) {
    if (!g || g.type !== "wink" || !msg) return false;
    var now = Date.now();

    if (msg.a === "again") {                       // المضيف بس — online.js بيتأكد
      var ng = init(g.seats);
      for (var k in ng) g[k] = ng[k];
      return true;
    }
    if (g.phase === "over") return false;

    if (msg.a === "wink") {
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
      if (g.events.length > 6) g.events.shift();
      g.winkedAt[to] = g.seq;
      return true;
    }

    if (msg.a === "down") {
      if (pid === g.winker || g.down[pid] || g.out[pid]) return false;
      g.down[pid] = true;
      g.acc = { by: pid };
      g.accUntil = now + ACCUSE_MS;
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

    if (msg.a === "pass") {                        // يعدي الاتهام (مش بياخد حد)
      if (!g.acc || g.acc.by !== pid) return false;
      g.acc = null;
      log(g, nameOf(g, pid) + " عدّى الاتهام.");
      return true;
    }
    return false;
  }

  function nameOf(g, id) { return (g.names && g.names[id]) || "لاعب"; }

  function pub(g) {
    var values = {}, id;
    for (id in g.down) if (g.down[id]) values[id] = g.vals[id];
    return {
      type: "wink", seats: g.seats.slice(), down: g.down, out: g.out,
      phase: g.phase, seq: g.seq, events: g.events.slice(),
      log: g.log.slice(-8), winner: g.winner, accBy: g.acc ? g.acc.by : null,
      values: values, startedAt: g.startedAt, cooldown: COOLDOWN
    };
  }

  function priv(g, id) {
    var isW = id === g.winker;
    var mine = {
      seat: seatOf(g, id), card: g.vals[id], isWinker: isW,
      down: !!g.down[id], out: !!g.out[id],
      winkedSeq: g.winkedAt[id] || 0,
      accuse: !!(g.acc && g.acc.by === id),
      canAct: isW && !g.winner && !g.down[id],
      neighbors: isW ? neighbors(g, id) : [],
      targets: isW ? g.seats.filter(function (x) { return x !== id && !g.down[x] && !g.out[x]; }) : []
    };
    return mine;
  }

  /* ---------- الشاشة ---------- */
  var WK = { scene: null, shell: null, lastSeq: 0, ackSeq: 0, round: "", coolUntil: 0, send: null, pickKind: "wink" };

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
        '<div class="wk-mine"><span class="wk-mine-t">ورقتك</span><span id="wkMine"></span></div>' +
        '<div class="wk-alert" id="wkAlert" hidden></div>' +
        '<div class="wk-out" id="wkOut" hidden>خرجت من الدور — بص على الباقي</div>' +
        '<button class="wk-peek" id="wkPeek" type="button">تحت الطربيزة</button>' +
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
    var isOver = st.winner;
    if (isOver) {
      var txt = st.winner === "winker" ? "الغماز كسب 🔪" : st.winner === "aborted" ? "اللعبة اتوقفت" : "كشفتم الغماز 👏";
      var extra = st.winner === "others" && st.accBy ? "اللي كشفه: " + esc(ctx.name(st.accBy)) : "";
      return '<div class="wk-over"><b>' + txt + "</b><span>" + extra + "</span>" +
        (ctx.isHost ? '<button class="on-btn on-btn-primary" data-wk="again">دور جديد</button>'
                    : '<span class="wk-hint">المضيف هيبدأ دور جديد</span>') + "</div>";
    }
    if (me.accuse) {
      var html = '<div class="wk-accuse"><b>مين اللي غمزك؟</b><p>اختار اسم. لو غلط هتخرج من الدور.</p><div class="wk-names">';
      for (var i = 0; i < st.seats.length; i++) {
        var id = st.seats[i];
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
        '<p class="wk-hint">' + (WK.pickKind === "wink" ? "الغمزة بالعين لأي حد على الطربيزة." : "الخبطة بالرجل أو الإيد لللي قاعد جنبك بس.") + "</p>" +
        '<div class="wk-names">';
      var list = me.targets || [];
      if (WK.pickKind !== "wink") {
        list = list.filter(function (id) { return (me.neighbors || []).indexOf(id) >= 0; });
      }
      for (var j = 0; j < list.length; j++) {
        h += '<button data-wk="act" data-id="' + esc(list[j]) + '"' + (cool ? " disabled" : "") + ">" + esc(ctx.name(list[j])) + "</button>";
      }
      h += "</div>" + (cool ? '<p class="wk-hint">استنى شوية قبل الغمزة اللي بعدها.</p>' : "") + "</div>";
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
    var out = document.getElementById("wkOut");
    if (out) out.hidden = !(me.down || me.out) || !!st.winner;
    var panel = document.getElementById("wkPanel");
    if (panel) panel.innerHTML = panelHtml(st, me, ctx);
    var alertBox = document.getElementById("wkAlert");
    if (alertBox) {
      var fresh = (me.winkedSeq || 0) > WK.ackSeq && !me.down && !me.out && !st.winner;
      alertBox.hidden = !fresh;
      if (fresh) {
        alertBox.innerHTML = "<b>حد غمزلك 👀</b><p>بص حوالين بسرعة — مين اللي عمل الحركة؟</p>" +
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
    var nm = {};
    for (var q = 0; q < st.seats.length; q++) nm[st.seats[q]] = ctx.name(st.seats[q]);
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
    _setRefresh: function (fn) { WK.refresh = fn; },
    _scene: function () { return WK.scene; }
  };
})();
