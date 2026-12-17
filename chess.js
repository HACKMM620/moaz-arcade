/* chess.js — 3D canvas chess UI (two players, same device). */
(function () {
  "use strict";
  var E = window.ChessEngine;
  var canvas = document.getElementById("board");
  var ctx = canvas.getContext("2d");
  var turnDot = document.getElementById("turnDot");
  var turnText = document.getElementById("turnText");
  var statusEl = document.getElementById("status");
  var logEl = document.getElementById("log");
  var promoModal = document.getElementById("promoModal");
  var promoBtns = document.getElementById("promoBtns");
  var endModal = document.getElementById("endModal");
  var endTitle = document.getElementById("endTitle");
  var endLine = document.getElementById("endLine");
  var capsTop = document.getElementById("capsTop");
  var capsBot = document.getElementById("capsBot");
  var modeModal = document.getElementById("modeModal");
  var modeTag = document.getElementById("modeTag");
  var flipBtn = document.getElementById("flipBtn");
  var autoFlipBtn = document.getElementById("autoFlipBtn");

  var GLYPH = { K: "\u265A", Q: "\u265B", R: "\u265C", B: "\u265D", N: "\u265E", P: "\u265F" };
  var AR = { w: "الأبيض", b: "الأسود", Q: "وزير", R: "رخ", B: "فيل", N: "حصان" };

  var state = E.fromFEN(E.START);
  var selected = -1;
  var legalForSel = [];
  var lastMove = null;
  var gameEnd = null;
  var pendingPromo = null;
  var repCount = {};
  var moveNo = 1;
  var logItems = [];

  var cam = { az: 0, el: 0.74, taz: 0, tel: 0.74 };
  var anim = null;
  var dirty = true;
  var mode = { kind: "pvp", level: 2 };
  var thinking = false;
  var autoFlip = false;
  var started = false;
  var view = { eye: [0, 0, 0], fwd: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], focal: 600, cx: 0, cy: 0 };
  var quads = [];
  var W = 360, H = 480, dpr = 1;

  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || 400;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  function setupView() {
    var ce = Math.cos(cam.el), se = Math.sin(cam.el);
    var dist = 13.2;
    var eye = [dist * Math.sin(cam.az) * ce, dist * se, dist * Math.cos(cam.az) * ce];
    var fwd = norm([-eye[0], -eye[1], -eye[2]]);
    var right = norm(cross(fwd, [0, 1, 0]));
    var up = cross(right, fwd);
    view.eye = eye; view.fwd = fwd; view.right = right; view.up = up;
    view.squash = Math.max(0.32, Math.abs(Math.sin(cam.el)));

    // auto-fit: fit the frame horizontally and the frame plus the coordinate
    // labels vertically, so nothing gets clipped at the edges.
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    var i, sx, sz, half, pts;
    for (var pass = 0; pass < 2; pass++) {
      half = pass === 0 ? 4.62 : 4.9;
      pts = [];
      for (i = 0; i < 4; i++) {
        sx = (i & 1) ? half : -half;
        sz = (i & 2) ? half : -half;
        pts.push([sx, 0, sz], [sx, 1.55, sz]);
      }
      for (i = 0; i < pts.length; i++) {
        var p = pts[i], d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
        var z = dot(d, fwd);
        if (z < 0.3) continue;
        var px = dot(d, right) / z, py = -dot(d, up) / z;
        if (pass === 0) { if (px < minX) minX = px; if (px > maxX) maxX = px; }
        if (py < minY) minY = py; if (py > maxY) maxY = py;
      }
    }
    var fw = Math.max(maxX - minX, 1e-3), fh = Math.max(maxY - minY, 1e-3);
    var focal = Math.min((W * 0.99) / fw, (H * 0.97) / fh);
    view.focal = focal;
    view.cx = W / 2 - focal * (minX + maxX) / 2;
    view.cy = H / 2 - focal * (minY + maxY) / 2;
  }

  function project(p) {
    var d = [p[0] - view.eye[0], p[1] - view.eye[1], p[2] - view.eye[2]];
    var z = dot(d, view.fwd);
    if (z < 0.25) return null;
    return {
      x: view.cx + (dot(d, view.right) / z) * view.focal,
      y: view.cy - (dot(d, view.up) / z) * view.focal,
      z: z,
      s: view.focal / z
    };
  }

  function quad(points, fill, stroke) {
    var p0 = project(points[0]);
    if (!p0) return null;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    for (var i = 1; i < points.length; i++) {
      var p = project(points[i]);
      if (!p) return null;
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    return p0;
  }

  function cellX(f) { return f - 3.5; }
  function cellZ(r) { return 3.5 - r; }
  function sqName(sq) { return E.nameOf(sq); }

  function squareCorners(f, r, y) {
    var x0 = cellX(f) - 0.5, x1 = cellX(f) + 0.5, z0 = cellZ(r) - 0.5, z1 = cellZ(r) + 0.5;
    return [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
  }

  // ---------- 3D pieces (lathe profiles: [height, radius]) ----------
  var PROFILE = {
    P: { rings: [[0, 0.30], [0.08, 0.33], [0.20, 0.22], [0.42, 0.15], [0.58, 0.13], [0.68, 0.19], [0.76, 0.18], [0.82, 0.11], [0.90, 0.17], [0.98, 0.15]], ball: { y: 1.05, r: 0.15 } },
    R: { rings: [[0, 0.32], [0.08, 0.35], [0.20, 0.25], [0.50, 0.21], [0.74, 0.24], [0.86, 0.32], [1.02, 0.32], [1.10, 0.27]], crenel: 1.14 },
    N: { rings: [[0, 0.31], [0.08, 0.34], [0.20, 0.24], [0.42, 0.21], [0.60, 0.24], [0.74, 0.21]], head: true },
    B: { rings: [[0, 0.30], [0.08, 0.34], [0.20, 0.23], [0.50, 0.16], [0.66, 0.13], [0.80, 0.20], [0.92, 0.18], [1.02, 0.11], [1.10, 0.08]], ball: { y: 1.20, r: 0.09 } },
    Q: { rings: [[0, 0.32], [0.08, 0.36], [0.22, 0.26], [0.56, 0.18], [0.78, 0.15], [0.94, 0.24], [1.06, 0.22]], ball: { y: 1.16, r: 0.10 }, crown: 1.04 },
    K: { rings: [[0, 0.33], [0.08, 0.37], [0.22, 0.27], [0.58, 0.19], [0.82, 0.16], [0.98, 0.25], [1.10, 0.23]], ball: { y: 1.20, r: 0.11 }, cross: true }
  };
  var COL_W = { hi: "#ffffff", mid: "#e7eef7", low: "#93a5ba", edge: "#5c6d81", line: "rgba(12,22,34,0.45)", detail: "#c3d0de" };
  var COL_B = { hi: "#8ea4bb", mid: "#4a5b70", low: "#1b2531", edge: "#0a1119", line: "rgba(200,220,240,0.26)", detail: "#1b2532" };

  function avgZ(pts) {
    var sum = 0, n = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = project(pts[i]);
      if (!p) return 0;
      sum += p.z; n++;
    }
    return n ? sum / n : 0;
  }

  function drawBoardBox() {
    var half = 4.5, top = 0, bot = -0.66;
    quad([[-5.6, -1.1, -5.6], [5.6, -1.1, -5.6], [5.6, -1.1, 5.6], [-5.6, -1.1, 5.6]], "rgba(0,0,0,0.55)");
    var sides = [
      { pts: [[-half, bot, half], [half, bot, half], [half, top, half], [-half, top, half]], c: "#152535" },
      { pts: [[-half, bot, -half], [half, bot, -half], [half, top, -half], [-half, top, -half]], c: "#0a131c" },
      { pts: [[-half, bot, -half], [-half, bot, half], [-half, top, half], [-half, top, -half]], c: "#0e1b28" },
      { pts: [[half, bot, -half], [half, bot, half], [half, top, half], [half, top, -half]], c: "#0e1b28" }
    ];
    sides.sort(function (a, b) { return avgZ(b.pts) - avgZ(a.pts); });
    for (var i = 0; i < sides.length; i++) quad(sides[i].pts, sides[i].c);
    quad([[-half, top, -half], [half, top, -half], [half, top, half], [-half, top, half]], "#1d2e3f", "rgba(70,220,170,0.3)");
    quad([[-4.08, 0.001, -4.08], [4.08, 0.001, -4.08], [4.08, 0.001, 4.08], [-4.08, 0.001, 4.08]], "#0f1a24");
  }

  // a turned piece: one silhouette built from the profile rings, shaded like a cylinder
  function drawLathe(cx, cz, rings, lift, col) {
    var pts = [], i, p;
    for (i = 0; i < rings.length; i++) {
      p = project([cx, lift + rings[i][0], cz]);
      if (!p) return null;
      pts.push({ x: p.x, y: p.y, rx: Math.max(0.6, rings[i][1] * p.s), s: p.s });
    }
    var top = pts[pts.length - 1];
    var topRy = Math.max(0.5, top.rx * view.squash);
    ctx.beginPath();
    ctx.moveTo(pts[0].x - pts[0].rx, pts[0].y);
    for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - pts[i].rx, pts[i].y);
    ctx.ellipse(top.x, top.y, top.rx, topRy, 0, Math.PI, Math.PI * 2, false);
    for (i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x + pts[i].rx, pts[i].y);
    ctx.closePath();
    var widest = 0;
    for (i = 0; i < pts.length; i++) widest = Math.max(widest, pts[i].rx);
    var g = ctx.createLinearGradient(pts[0].x - widest, 0, pts[0].x + widest, 0);
    g.addColorStop(0, col.edge);
    g.addColorStop(0.16, col.mid);
    g.addColorStop(0.36, col.hi);
    g.addColorStop(0.58, col.mid);
    g.addColorStop(1, col.low);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = col.line;
    ctx.lineWidth = Math.max(0.7, widest * 0.03);
    ctx.stroke();

    // polished top surface
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, top.rx, topRy, 0, 0, Math.PI * 2);
    var tg = ctx.createLinearGradient(top.x - top.rx, top.y - topRy, top.x + top.rx, top.y + topRy);
    tg.addColorStop(0, col.hi);
    tg.addColorStop(0.6, col.mid);
    tg.addColorStop(1, col.low);
    ctx.fillStyle = tg;
    ctx.fill();
    return { x: top.x, y: top.y, rx: top.rx, ry: topRy, s: top.s };
  }

  function drawBall(cx, cz, y, r, col) {
    var p = project([cx, y, cz]);
    if (!p) return;
    var rad = Math.max(0.8, r * p.s);
    var g = ctx.createRadialGradient(p.x - rad * 0.35, p.y - rad * 0.4, rad * 0.08, p.x, p.y, rad);
    g.addColorStop(0, col.hi);
    g.addColorStop(0.55, col.mid);
    g.addColorStop(1, col.edge);
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = col.line;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  function drawPiece(it) {
    var white = E.colorOf(it.piece) === "w";
    var type = it.piece.toUpperCase();
    var prof = PROFILE[type] || PROFILE.P;
    var col = white ? COL_W : COL_B;
    var lift = it.lift || 0;

    var sp = project([it.x, 0.006, it.z]);
    if (sp) {
      var sh = Math.max(0.6, sp.s * 0.34);
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + sh * 0.06, sh, sh * view.squash, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0," + Math.max(0.1, 0.34 - lift * 0.25) + ")";
      ctx.fill();
    }

    var cap = drawLathe(it.x, it.z, prof.rings, lift, col);
    if (!cap) return;

    if (prof.ball) drawBall(it.x, it.z, lift + prof.ball.y, prof.ball.r, col);

    if (prof.cross && cap) {
      var up = project([it.x, lift + prof.ball.y + 0.34, it.z]);
      if (up) {
        var cw = Math.max(2, cap.s * 0.045);
        var midY = (cap.y + up.y) / 2;
        ctx.strokeStyle = white ? "#f6f9fc" : "#22303f";
        ctx.lineCap = "round";
        ctx.lineWidth = cw * 2;
        ctx.beginPath();
        ctx.moveTo(cap.x, cap.y - cap.ry);
        ctx.lineTo(up.x, up.y);
        ctx.stroke();
        ctx.lineWidth = cw * 1.8;
        ctx.beginPath();
        ctx.moveTo(up.x - cw * 2.2, midY);
        ctx.lineTo(up.x + cw * 2.2, midY);
        ctx.stroke();
        ctx.lineCap = "butt";
      }
    }

    if (prof.crown) {
      for (var c = 0; c < 6; c++) {
        var ang = (c / 6) * Math.PI * 2 + 0.4;
        drawBall(it.x + Math.cos(ang) * 0.21, it.z + Math.sin(ang) * 0.21, lift + prof.crown, 0.05, col);
      }
    }

    if (prof.crenel) {
      for (var b = 0; b < 4; b++) {
        var ba = (b / 4) * Math.PI * 2 + Math.PI / 4;
        drawBall(it.x + Math.cos(ba) * 0.24, it.z + Math.sin(ba) * 0.24, lift + prof.crenel, 0.06, col);
      }
    }

    if (prof.head && cap) {
      var fwd = white ? -1 : 1;
      var neck = project([it.x, lift + 0.78, it.z]);
      var face = project([it.x, lift + 1.02, it.z + fwd * 0.06]);
      var nose = project([it.x, lift + 0.94, it.z + fwd * 0.3]);
      if (neck && face && nose) {
        var hw = Math.max(2, face.s * 0.17);
        var hh = Math.max(2, face.s * 0.2);
        ctx.beginPath();
        ctx.moveTo(neck.x - hw, neck.y + hh * 0.2);
        ctx.quadraticCurveTo(face.x - hw * 0.9, face.y - hh * 0.9, face.x - hw * 0.1, face.y - hh * 0.75);
        ctx.lineTo(nose.x, nose.y);
        ctx.lineTo(face.x + hw * 0.55, face.y - hh * 0.25);
        ctx.quadraticCurveTo(neck.x + hw * 1.05, neck.y - hh * 0.2, neck.x + hw, neck.y + hh * 0.2);
        ctx.closePath();
        var hg = ctx.createLinearGradient(neck.x - hw, 0, neck.x + hw, 0);
        hg.addColorStop(0, col.edge);
        hg.addColorStop(0.35, col.mid);
        hg.addColorStop(0.6, col.hi);
        hg.addColorStop(1, col.low);
        ctx.fillStyle = hg;
        ctx.fill();
        ctx.strokeStyle = col.line;
        ctx.lineWidth = Math.max(0.6, hw * 0.12);
        ctx.stroke();
        // eye
        ctx.beginPath();
        ctx.arc(face.x + fwd * hw * 0.1, face.y - hh * 0.3, Math.max(0.8, hw * 0.13), 0, Math.PI * 2);
        ctx.fillStyle = white ? "#7d8ea3" : "#05090e";
        ctx.fill();
      }
    }
  }

  function draw() {
    setupView();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var bg = ctx.createRadialGradient(W * 0.5, H * 0.4, 8, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    bg.addColorStop(0, "rgba(26,48,64,0.85)");
    bg.addColorStop(1, "rgba(5,8,12,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    drawBoardBox();

    var f, r, sq;
    var kingSq = E.kingSquare(state.board, state.turn);
    var inChk = E.inCheck(state, state.turn);

    quads = [];
    for (r = 7; r >= 0; r--) {
      for (f = 0; f < 8; f++) {
        sq = E.sqOf(f, r);
        var light = (f + r) % 2 === 1;
        var base = light ? "#dbe6f1" : "#27374b";
        var corners = squareCorners(f, r, 0.002);
        quad(corners, base);
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) quad(squareCorners(f, r, 0.004), "rgba(255,206,102,0.18)");
        if (inChk && sq === kingSq) quad(squareCorners(f, r, 0.005), "rgba(255,80,80,0.45)");
        if (sq === selected) quad(squareCorners(f, r, 0.006), "rgba(55,208,160,0.45)");
        var poly = corners.map(function (p) { return project(p); });
        if (poly.every(Boolean)) quads.push({ sq: sq, poly: poly, depth: poly.reduce(function (a, p) { return a + p.z; }, 0) / 4 });
      }
    }

    // legal-move markers
    for (var i = 0; i < legalForSel.length; i++) {
      var m = legalForSel[i];
      if (m.from !== selected) continue;
      var c = { x: cellX(E.fileOf(m.to)), z: cellZ(E.rankOf(m.to)) };
      var p = project([c.x, 0.02, c.z]);
      if (!p) continue;
      var capture = state.board[m.to] !== "." || m.ep;
      ctx.beginPath();
      if (capture) {
        ctx.arc(p.x, p.y, Math.max(3, p.s * 0.3), 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,110,110,0.9)";
        ctx.lineWidth = Math.max(2, p.s * 0.06);
        ctx.stroke();
      } else {
        ctx.arc(p.x, p.y, Math.max(2, p.s * 0.14), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(55,208,160,0.85)";
        ctx.fill();
      }
    }

    // pieces, far to near, with the moving piece interpolated
    var animPos = null;
    if (anim) {
      var k = Math.min(1, (performance.now() - anim.t0) / anim.dur);
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      animPos = {
        sq: anim.toSq,
        x: anim.fromX + (anim.toX - anim.fromX) * e,
        z: anim.fromZ + (anim.toZ - anim.fromZ) * e,
        lift: Math.sin(k * Math.PI) * 0.42
      };
      if (k >= 1) anim = null;
    }
    var list = [];
    for (var s = 0; s < 64; s++) {
      var piece = state.board[s];
      if (piece === ".") continue;
      var px = cellX(E.fileOf(s)), pz = cellZ(E.rankOf(s)), lift = 0;
      if (animPos && animPos.sq === s) { px = animPos.x; pz = animPos.z; lift = animPos.lift; }
      var pb = project([px, 0, pz]);
      if (!pb) continue;
      list.push({ piece: piece, x: px, z: pz, lift: lift, depth: pb.z });
    }
    list.sort(function (a, b) { return b.depth - a.depth; });
    for (var k2 = 0; k2 < list.length; k2++) drawPiece(list[k2]);

    // coordinates
    ctx.font = Math.max(9, W * 0.028) + "px GT America, system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.42)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var files = "abcdefgh";
    for (f = 0; f < 8; f++) {
      var pf = project([cellX(f), 0.01, 4.74]);
      if (pf) ctx.fillText(files[f], pf.x, pf.y);
      var prn = project([-4.74, 0.01, cellZ(f)]);
      if (prn) ctx.fillText(String(f + 1), prn.x, prn.y);
    }
  }

  function pointInPoly(x, y, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function hitSquare(x, y) {
    var best = -1, bestDepth = 1e9;
    for (var i = 0; i < quads.length; i++) {
      if (pointInPoly(x, y, quads[i].poly) && quads[i].depth < bestDepth) { bestDepth = quads[i].depth; best = quads[i].sq; }
    }
    return best;
  }

  var FULL = { P: 8, N: 2, B: 2, R: 2, Q: 1, K: 1 };
  function renderCaptures() {
    var counts = { w: {}, b: {} };
    for (var i = 0; i < 64; i++) {
      var p = state.board[i];
      if (p === ".") continue;
      var col = E.colorOf(p), t = p.toUpperCase();
      counts[col][t] = (counts[col][t] || 0) + 1;
    }
    function missing(col) {
      var out = "";
      ["Q", "R", "B", "N", "P"].forEach(function (t) {
        var n = FULL[t] - (counts[col][t] || 0);
        for (var k = 0; k < n; k++) out += GLYPH[t];
      });
      return out;
    }
    capsTop.textContent = missing("b");
    capsBot.textContent = missing("w");
    capsTop.className = "ch-caps";
    capsBot.className = "ch-caps is-white";
  }

  function renderLog() {
    logEl.innerHTML = "";
    for (var i = 0; i < logItems.length; i++) {
      var d = document.createElement("span");
      d.className = "ch-move" + (i === 0 ? " is-new" : "");
      d.textContent = logItems[i];
      logEl.appendChild(d);
    }
  }

  function setStatus(text, tone) {
    statusEl.textContent = text;
    statusEl.className = "ch-status" + (tone ? " is-" + tone : "");
  }

  function updateTurn() {
    turnDot.className = "ch-dot" + (state.turn === "b" ? " is-black" : "");
    turnText.textContent = "دور " + AR[state.turn];
  }

  function evaluate() {
    var st = E.status(state);
    var key = E.positionKey(state);
    repCount[key] = (repCount[key] || 0) + 1;
    if (st.over) {
      finish(st);
      return;
    }
    if (repCount[key] >= 3) { finish({ over: true, result: "repetition", winner: null }); return; }
    if (st.check) setStatus("كش على " + AR[state.turn] + "!", "warn");
    else setStatus("دور " + AR[state.turn] + " — المس القطعة واختار مكانها");
  }

  function finish(st) {
    gameEnd = st;
    var title = "خلصت اللعبة", line = "";
    if (st.result === "checkmate") {
      title = "كش مات";
      line = AR[st.winner] + " كسب. مفيش نقلة تانية قدام " + AR[E.other(st.winner)] + ".";
    } else if (st.result === "stalemate") {
      title = "تعادل";
      line = "الملك مش في كش بس مفيش نقلة قانونية.";
    } else if (st.result === "fifty") {
      title = "تعادل";
      line = "٥٠ نقلة من غير أكل ولا حركة بيدق.";
    } else if (st.result === "material") {
      title = "تعادل";
      line = "القطع اللي فاضلة مش كفاية لكش مات.";
    } else if (st.result === "repetition") {
      title = "تعادل";
      line = "نفس الوضع اتكرر ٣ مرات.";
    }
    endTitle.textContent = title;
    endLine.textContent = line;
    endModal.hidden = false;
    setStatus(title + (line ? " — " + line : ""), "good");
  }

  function applyMove(move) {
    var before = state;
    var no = state.fullmove;
    var wasWhite = state.turn === "w";
    var text = E.notation(state, move);
    var label = no + ". " + (wasWhite ? "" : "… ") + text;
    state = E.makeMove(state, move);
    lastMove = move;
    logItems.unshift(label);
    if (logItems.length > 14) logItems.pop();
    renderLog();
    renderCaptures();
    selected = -1;
    legalForSel = [];
    updateTurn();
    evaluate();
    dirty = true;
    if (!gameEnd) {
      if (autoFlip && mode.kind === "pvp") cam.taz += Math.PI;
      maybeBot();
    }
  }

  function tryMove(from, to) {
    var options = [], i;
    for (i = 0; i < legalForSel.length; i++) {
      if (legalForSel[i].from === from && legalForSel[i].to === to) options.push(legalForSel[i]);
    }
    if (!options.length) return false;
    if (options.length > 1 && options[0].promo) {
      pendingPromo = { from: from, to: to, options: options };
      showPromo();
      return true;
    }
    applyMove(options[0]);
    return true;
  }

  function showPromo() {
    promoBtns.innerHTML = "";
    pendingPromo.options.forEach(function (m) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = "<span>" + GLYPH[m.promo] + "</span>";
      b.setAttribute("aria-label", AR[m.promo]);
      b.addEventListener("click", function () {
        promoModal.hidden = true;
        var mv = pendingPromo.options.filter(function (x) { return x.promo === m.promo; })[0];
        pendingPromo = null;
        if (mv) applyMove(mv);
      });
      promoBtns.appendChild(b);
    });
    promoModal.hidden = false;
  }

  function onTap(x, y) {
    if (gameEnd || pendingPromo || !started || thinking) return;
    if (mode.kind === "bot" && state.turn === "b") return;
    var sq = hitSquare(x, y);
    if (sq < 0) { selected = -1; legalForSel = []; return; }
    if (selected >= 0 && tryMove(selected, sq)) return;
    var piece = state.board[sq];
    if (piece !== "." && E.colorOf(piece) === state.turn) {
      selected = sq;
      legalForSel = E.legalMoves(state, state.turn).filter(function (m) { return m.from === sq; });
      setStatus("اخترت " + sqName(sq) + " — المس المكان الجديد", null);
    } else {
      selected = -1;
      legalForSel = [];
      setStatus("دور " + AR[state.turn] + " — المس القطعة واختار مكانها");
    }
  }

  var ptr = { down: false, x: 0, y: 0, x0: 0, y0: 0, moved: false, t0: 0 };
  canvas.addEventListener("pointerdown", function (ev) {
    ptr.down = true; ptr.moved = false; ptr.t0 = Date.now();
    ptr.x = ptr.x0 = ev.clientX; ptr.y = ptr.y0 = ev.clientY;
    canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener("pointermove", function (ev) {
    if (!ptr.down) return;
    var dx = ev.clientX - ptr.x, dy = ev.clientY - ptr.y;
    ptr.x = ev.clientX; ptr.y = ev.clientY;
    if (!ptr.moved && Math.hypot(ptr.x - ptr.x0, ptr.y - ptr.y0) > 7) ptr.moved = true;
    if (ptr.moved) {
      cam.taz -= dx * 0.0075;
      cam.tel = Math.max(0.34, Math.min(1.48, cam.tel - dy * 0.005));
    }
  });
  canvas.addEventListener("pointerup", function (ev) {
    if (!ptr.down) return;
    ptr.down = false;
    if (!ptr.moved && Date.now() - ptr.t0 < 800) {
      var rect = canvas.getBoundingClientRect();
      dirty = true;
      onTap(ev.clientX - rect.left, ev.clientY - rect.top);
    }
  });
  canvas.addEventListener("pointercancel", function () { ptr.down = false; });

  document.getElementById("newGame").addEventListener("click", newGame);
  document.getElementById("endNew").addEventListener("click", newGame);
  var topBtn = document.getElementById("viewBtn");
  topBtn.addEventListener("click", function () {
    if (cam.tel > 1.2) { cam.tel = 0.74; topBtn.textContent = "من فوق"; }
    else { cam.tel = 1.34; topBtn.textContent = "من الجنب"; }
  });
  var camBtn = document.getElementById("camBtn");
  if (camBtn) camBtn.addEventListener("click", function () { cam.taz = 0; cam.tel = cam.tel > 1.2 ? 1.46 : 1.12; });

  function maybeBot() {
    if (mode.kind !== "bot" || gameEnd || pendingPromo || !started) return;
    if (state.turn !== "b") return;
    thinking = true;
    setStatus("الكمبيوتر (" + window.ChessAI.nameOf(mode.level) + ") بيفكر…", null);
    setTimeout(function () {
      var mv = window.ChessAI.bestMove(state, mode.level);
      thinking = false;
      if (!mv || gameEnd) return;
      applyMove(mv);
      if (!gameEnd) setStatus("دورك — المس القطعة واختار مكانها", null);
    }, 150);
  }

  function chooseMode(kind, level) {
    mode.kind = kind === "bot" ? "bot" : "pvp";
    mode.level = level || 2;
    started = true;
    if (modeModal) modeModal.hidden = true;
    if (modeTag) {
      modeTag.hidden = false;
      modeTag.textContent = mode.kind === "bot" ? "الكمبيوتر: " + window.ChessAI.nameOf(mode.level) : "لاعبين";
    }
    newGame();
    setStatus(mode.kind === "bot" ? "انت الأبيض — ابدأ" : "الأبيض يبدأ — المس القطعة واختار مكانها", null);
    dirty = true;
  }

  function newGame() {
    state = E.fromFEN(E.START);
    selected = -1; legalForSel = []; lastMove = null; gameEnd = null; pendingPromo = null;
    repCount = {}; logItems = []; anim = null; thinking = false; dirty = true;
    promoModal.hidden = true; endModal.hidden = true;
    renderLog(); renderCaptures(); updateTurn();
    setStatus("لعبة جديدة — دور الأبيض", null);
  }

  if (modeModal) {
    modeModal.addEventListener("click", function (ev) {
      var t = ev.target;
      while (t && t !== modeModal && !t.getAttribute) t = t.parentNode;
      var b = t && t.getAttribute ? t.closest("[data-mode]") : null;
      if (!b) return;
      chooseMode(b.getAttribute("data-mode"), parseInt(b.getAttribute("data-level") || "0", 10));
    });
  }
  if (flipBtn) flipBtn.addEventListener("click", function () { cam.taz += Math.PI; dirty = true; });
  if (autoFlipBtn) autoFlipBtn.addEventListener("click", function () {
    autoFlip = !autoFlip;
    autoFlipBtn.classList.toggle("is-on", autoFlip);
    autoFlipBtn.textContent = autoFlip ? "القلب التلقائي: شغال" : "القلب التلقائي";
  });
  var changeModeBtn = document.getElementById("changeMode");
  if (changeModeBtn) changeModeBtn.addEventListener("click", function () { if (modeModal) modeModal.hidden = false; });

  window.addEventListener("resize", function () { resize(); dirty = true; });
  window.addEventListener("orientationchange", function () { setTimeout(resize, 120); });

  function loop() {
    var moving = Math.abs(cam.taz - cam.az) + Math.abs(cam.tel - cam.el) > 0.0008;
    cam.az += (cam.taz - cam.az) * 0.18;
    cam.el += (cam.tel - cam.el) * 0.18;
    if (moving || anim || dirty) { draw(); dirty = false; }
    requestAnimationFrame(loop);
  }

  resize();
  updateTurn();
  renderLog();
  renderCaptures();
  setStatus("اسحب على اللوح تلفّه • المس القطعة وبعدين المس مكانها");
  requestAnimationFrame(loop);

  // debug / self-test surface
  window.chessApp = {
    state: function () { return state; },
    moves: function () { return E.legalMoves(state, state.turn); },
    play: function (fromName, toName, promo) {
      var from = E.sqFromName(fromName), to = E.sqFromName(toName);
      var list = E.legalMoves(state, state.turn);
      for (var i = 0; i < list.length; i++) {
        if (list[i].from === from && list[i].to === to && (!promo || list[i].promo === promo)) {
          legalForSel = list; applyMove(list[i]); return true;
        }
      }
      return false;
    },
    reset: newGame,
    mode: chooseMode,
    autoflip: function () { autoFlip = !autoFlip; },
    thinking: function () { return thinking; },
    end: function () { return gameEnd; }
  };

  if (location.hash === "#bottest") {
    setTimeout(function () {
      chooseMode("bot", 3);
      var played = window.chessApp.play("e2", "e4");
      setTimeout(function () {
        var fen = E.toFEN(state);
        var botMoved = state.fullmove >= 2 && state.turn === "w";
        document.title = "BOTTEST " + (played && botMoved ? "OK" : "FAIL") + " " + fen;
        console.log("[bot-autotest]", played, botMoved, fen);
      }, 3000);
    }, 500);
  }

  if (location.hash === "#autotest") {
    setTimeout(function () {
      var seq = [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"], ["g8", "f6"], ["f3", "g5"], ["d7", "d5"]];
      var ok = 0;
      for (var i = 0; i < seq.length; i++) if (window.chessApp.play(seq[i][0], seq[i][1])) ok++;
      var fen = E.toFEN(state);
      document.title = "CHESSAUTOTEST " + (ok === seq.length ? "OK" : "FAIL") + " " + ok + "/" + seq.length + " " + fen;
      console.log("[chess-autotest]", ok + "/" + seq.length, fen);
    }, 400);
  }
})();
