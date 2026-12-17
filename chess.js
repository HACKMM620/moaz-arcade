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

  var cam = { az: 0, el: 1.12, taz: 0, tel: 1.12 };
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

    // auto-fit: fit the frame horizontally and the frame plus the coordinate
    // labels vertically, so nothing gets clipped at the edges.
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    var i, sx, sz, half, pts;
    for (var pass = 0; pass < 2; pass++) {
      half = pass === 0 ? 4.55 : 5.15;
      pts = [];
      for (i = 0; i < 4; i++) {
        sx = (i & 1) ? half : -half;
        sz = (i & 2) ? half : -half;
        pts.push([sx, 0, sz], [sx, 1.25, sz]);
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
    var focal = Math.min((W * 0.94) / fw, (H * 0.96) / fh);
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

  function draw() {
    setupView();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var f, r, sq;

    // base shadow under the board
    quad([[-5.1, -0.7, -5.1], [5.1, -0.7, -5.1], [5.1, -0.7, 5.1], [-5.1, -0.7, 5.1]], "rgba(0,0,0,0.55)");
    // frame sides (a shallow box)
    quad([[-4.5, -0.55, -4.5], [4.5, -0.55, -4.5], [4.5, -0.55, 4.5], [-4.5, -0.55, 4.5]], "#0d1620");
    // frame top
    quad([[-4.5, 0, -4.5], [4.5, 0, -4.5], [4.5, 0, 4.5], [-4.5, 0, 4.5]], "#16222f", "rgba(55,208,160,0.35)");

    var kingSq = E.kingSquare(state.board, state.turn);
    var inChk = E.inCheck(state, state.turn);

    quads = [];
    for (r = 7; r >= 0; r--) {
      for (f = 0; f < 8; f++) {
        sq = E.sqOf(f, r);
        var light = (f + r) % 2 === 1;
        var base = light ? "#d3dfec" : "#243348";
        var corners = squareCorners(f, r, 0.001);
        quad(corners, base);
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) quad(squareCorners(f, r, 0.002), "rgba(255,206,102,0.16)");
        if (inChk && sq === kingSq) quad(squareCorners(f, r, 0.003), "rgba(255,80,80,0.42)");
        if (sq === selected) quad(squareCorners(f, r, 0.004), "rgba(55,208,160,0.42)");
        var poly = corners.map(function (p) { return project(p); });
        if (poly.every(Boolean)) quads.push({ sq: sq, poly: poly, depth: poly.reduce(function (a, p) { return a + p.z; }, 0) / 4 });
      }
    }

    // move markers
    for (var i = 0; i < legalForSel.length; i++) {
      var m = legalForSel[i];
      if (m.from !== selected) continue;
      var c = { x: cellX(E.fileOf(m.to)), z: cellZ(E.rankOf(m.to)) };
      var p = project([c.x, 0.02, c.z]);
      if (!p) continue;
      var capture = state.board[m.to] !== "." || m.ep;
      ctx.beginPath();
      if (capture) {
        ctx.arc(p.x, p.y, p.s * 0.34, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,110,110,0.85)";
        ctx.lineWidth = Math.max(2, p.s * 0.06);
        ctx.stroke();
      } else {
        ctx.arc(p.x, p.y, p.s * 0.15, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(55,208,160,0.8)";
        ctx.fill();
      }
    }

    // pieces far -> near
    var list = [];
    for (var s = 0; s < 64; s++) {
      var piece = state.board[s];
      if (piece === ".") continue;
      var pr = project([cellX(E.fileOf(s)), 0.02, cellZ(E.rankOf(s))]);
      if (!pr) continue;
      list.push({ piece: piece, p: pr, sq: s });
    }
    list.sort(function (a, b) { return b.p.z - a.p.z; });
    for (var k = 0; k < list.length; k++) {
      var it = list[k];
      var white = E.colorOf(it.piece) === "w";
      var size = it.p.s * 1.02;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(it.p.x, it.p.y, size * 0.3, size * 0.11, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(it.p.x, it.p.y - size * 0.03, size * 0.22, size * 0.08, 0, 0, Math.PI * 2);
      ctx.fillStyle = white ? "rgba(240,244,250,0.9)" : "rgba(12,18,26,0.95)";
      ctx.fill();
      ctx.font = size + "px \"Segoe UI Symbol\", \"Apple Symbols\", \"Noto Sans Symbols\", serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(1.2, size * 0.055);
      ctx.strokeStyle = white ? "rgba(10,16,24,0.85)" : "rgba(160,180,200,0.8)";
      ctx.fillStyle = white ? "#f7fafd" : "#0d141d";
      var glyph = GLYPH[it.piece.toUpperCase()];
      ctx.strokeText(glyph, it.p.x, it.p.y - size * 0.06);
      ctx.fillText(glyph, it.p.x, it.p.y - size * 0.06);
      ctx.restore();
    }

    // coordinates
    ctx.font = Math.max(9, W * 0.028) + "px GT America, system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.42)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var files = "abcdefgh";
    for (f = 0; f < 8; f++) {
      var pf = project([cellX(f), 0.01, 4.92]);
      if (pf) ctx.fillText(files[f], pf.x, pf.y);
      var prn = project([-4.92, 0.01, cellZ(f)]);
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
    if (gameEnd || pendingPromo) return;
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
      onTap(ev.clientX - rect.left, ev.clientY - rect.top);
    }
  });
  canvas.addEventListener("pointercancel", function () { ptr.down = false; });

  document.getElementById("newGame").addEventListener("click", newGame);
  document.getElementById("endNew").addEventListener("click", newGame);
  var topBtn = document.getElementById("viewBtn");
  topBtn.addEventListener("click", function () {
    if (cam.tel > 1.2) { cam.tel = 1.12; topBtn.textContent = "من فوق"; }
    else { cam.tel = 1.46; topBtn.textContent = "من الجنب"; }
  });
  document.getElementById("camBtn").addEventListener("click", function () { cam.taz = 0; cam.tel = cam.tel > 1.2 ? 1.46 : 1.12; });

  function newGame() {
    state = E.fromFEN(E.START);
    selected = -1; legalForSel = []; lastMove = null; gameEnd = null; pendingPromo = null;
    repCount = {}; logItems = [];
    promoModal.hidden = true; endModal.hidden = true;
    renderLog(); renderCaptures(); updateTurn();
    setStatus("لعبة جديدة — دور الأبيض", null);
  }

  window.addEventListener("resize", function () { resize(); });
  window.addEventListener("orientationchange", function () { setTimeout(resize, 120); });

  function loop() {
    cam.az += (cam.taz - cam.az) * 0.18;
    cam.el += (cam.tel - cam.el) * 0.18;
    draw();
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
    end: function () { return gameEnd; }
  };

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
