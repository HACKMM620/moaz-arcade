/* chess.js — 2D chess board for لمه: two players on one phone, or against the computer. */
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
  var FILES = "abcdefgh";

  var COL = {
    light: "#e8eef6",
    dark: "#5a7794",
    frame: "#0b1420",
    frameEdge: "rgba(255,255,255,.12)",
    coordOnLight: "rgba(28,44,60,.55)",
    coordOnDark: "rgba(236,245,253,.66)",
    whiteFill: "#fdfefe",
    whiteEdge: "#17222e",
    blackFill: "#141d27",
    blackEdge: "#a8bccf",
    last: "rgba(55,208,160,.32)",
    sel: "rgba(255,214,102,.55)",
    dot: "rgba(14,24,34,.36)",
    dotOnDark: "rgba(10,18,26,.5)",
    check: "rgba(255,86,72,.6)"
  };

  var state = E.fromFEN(E.START);
  var selected = -1;
  var legalForSel = [];
  var lastMove = null;
  var gameEnd = null;
  var pendingPromo = null;
  var repCount = {};
  var logItems = [];
  var mode = { kind: "pvp", level: 2 };
  var thinking = false;
  var autoFlip = false;
  var started = false;
  var flipped = false;
  var dirty = true;
  var anim = null;
  var B = { size: 320, sq: 40 };

  // ---------- geometry ----------
  function layout() {
    var stage = canvas.parentNode;
    var aw = stage.clientWidth || 320;
    var ah = stage.clientHeight || 320;
    var size = Math.floor(Math.min(aw, ah));
    if (size < 160) size = Math.min(aw, ah);
    if (size < 120) size = 120;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    B.size = size;
    B.sq = size / 8;
    dirty = true;
  }

  // board square index (0 = a1 .. 63 = h8) -> column/row on screen
  function colOf(sq) {
    var f = sq & 7;
    return flipped ? 7 - f : f;
  }
  function rowOf(sq) {
    var r = sq >> 3;
    return flipped ? r : 7 - r;
  }
  function sqAt(px, py) {
    var c = Math.floor(px / B.sq), r = Math.floor(py / B.sq);
    if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
    var f = flipped ? 7 - c : c;
    var rank = flipped ? r : 7 - r;
    return rank * 8 + f;
  }
  function squareName(sq) { return FILES[sq & 7] + (((sq >> 3) + 1)); }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------- drawing ----------
  function drawFrame() {
    var pad = Math.max(3, B.size * 0.016);
    var r = B.size * 0.035;
    ctx.fillStyle = COL.frame;
    roundRect(0, 0, B.size, B.size, r);
    ctx.fill();
    ctx.strokeStyle = COL.frameEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    return pad;
  }

  function drawSquares(pad) {
    var s = (B.size - pad * 2) / 8;
    for (var sq = 0; sq < 64; sq++) {
      var c = colOf(sq), r = rowOf(sq);
      var x = pad + c * s, y = pad + r * s;
      var light = ((sq & 7) + (sq >> 3)) % 2 === 1;
      ctx.fillStyle = light ? COL.light : COL.dark;
      ctx.fillRect(x, y, s + 0.6, s + 0.6);
    }
    B.grid = s;
    B.pad = pad;
  }

  function squareRect(sq) {
    var s = B.grid, pad = B.pad;
    return { x: pad + colOf(sq) * s, y: pad + rowOf(sq) * s, s: s };
  }

  function drawCoords() {
    var s = B.grid, pad = B.pad;
    ctx.font = Math.max(8, Math.round(s * 0.2)) + "px GT America, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < 8; i++) {
      var fileSq = i + (flipped ? 56 : 0);
      var fileLight = (i + (flipped ? 7 : 0)) % 2 === 1;
      var r = squareRect(fileSq);
      ctx.fillStyle = fileLight ? COL.coordOnLight : COL.coordOnDark;
      ctx.fillText(FILES[i], r.x + s * 0.84, r.y + s * 0.84);

      var rank = i + 1;
      var rankSq = (rank - 1) * 8 + (flipped ? 7 : 0);
      var rankLight = ((rank - 1) + (flipped ? 7 : 0)) % 2 === 1;
      var rr = squareRect(rankSq);
      ctx.fillStyle = rankLight ? COL.coordOnLight : COL.coordOnDark;
      ctx.fillText(String(rank), rr.x + s * 0.16, rr.y + s * 0.16);
    }
  }

  function drawHighlights() {
    var r, s = B.grid;
    if (lastMove) {
      [lastMove.from, lastMove.to].forEach(function (sq) {
        var q = squareRect(sq);
        ctx.fillStyle = COL.last;
        ctx.fillRect(q.x, q.y, s + 0.6, s + 0.6);
      });
    }
    if (gameEnd || selected >= 0) {
      var st = E.status(state);
      if (st && st.check && !gameEnd) {
        var ksq = E.kingSquare(state, state.turn);
        if (ksq >= 0) {
          var kq = squareRect(ksq);
          var g = ctx.createRadialGradient(kq.x + s / 2, kq.y + s / 2, s * 0.1, kq.x + s / 2, kq.y + s / 2, s * 0.62);
          g.addColorStop(0, COL.check);
          g.addColorStop(1, "rgba(255,86,72,0)");
          ctx.fillStyle = g;
          ctx.fillRect(kq.x, kq.y, s, s);
        }
      }
    }
    if (selected >= 0) {
      var q = squareRect(selected);
      ctx.fillStyle = COL.sel;
      ctx.fillRect(q.x, q.y, s + 0.6, s + 0.6);
      ctx.strokeStyle = "rgba(255,236,170,.95)";
      ctx.lineWidth = Math.max(2, s * 0.05);
      ctx.strokeRect(q.x + ctx.lineWidth / 2, q.y + ctx.lineWidth / 2, s - ctx.lineWidth, s - ctx.lineWidth);
    }
    if (selected >= 0 && legalForSel.length) {
      var seen = {};
      for (var i = 0; i < legalForSel.length; i++) {
        var to = legalForSel[i].to;
        if (seen[to]) continue;
        seen[to] = 1;
        var t = squareRect(to);
        var capture = state.board[to] !== "." || legalForSel[i].ep;
        if (capture) {
          ctx.beginPath();
          ctx.arc(t.x + s / 2, t.y + s / 2, s * 0.42, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(18,28,38,.42)";
          ctx.lineWidth = Math.max(3, s * 0.09);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(t.x + s / 2, t.y + s / 2, s * 0.17, 0, Math.PI * 2);
          ctx.fillStyle = COL.dot;
          ctx.fill();
        }
      }
    }
  }

  function drawPiece(piece, x, y, size, alpha) {
    var white = E.colorOf(piece) === "w";
    var glyph = GLYPH[piece.toUpperCase()];
    if (!glyph) return;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.font = Math.round(size * 0.82) + "px 'DejaVu Sans', 'Noto Sans Symbols 2', 'Segoe UI Symbol', 'Apple Symbols', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,.42)";
    ctx.shadowBlur = size * 0.1;
    ctx.shadowOffsetY = size * 0.03;
    ctx.fillStyle = white ? COL.whiteFill : COL.blackFill;
    ctx.fillText(glyph, x, y + size * 0.02);
    ctx.shadowColor = "rgba(0,0,0,0)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = Math.max(1, size * 0.028);
    ctx.strokeStyle = white ? COL.whiteEdge : COL.blackEdge;
    ctx.strokeText(glyph, x, y + size * 0.02);
    ctx.restore();
  }

  function drawPieces(skipSq) {
    var s = B.grid;
    for (var sq = 0; sq < 64; sq++) {
      var p = state.board[sq];
      if (p === "." || sq === skipSq) continue;
      var q = squareRect(sq);
      drawPiece(p, q.x + s / 2, q.y + s / 2, s);
    }
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function draw() {
    if (!B.grid || canvas.clientWidth !== B.size) layout();
    ctx.clearRect(0, 0, B.size, B.size);
    var pad = drawFrame();
    drawSquares(pad);
    drawHighlights();
    var moving = false;
    if (anim) {
      var t = (performance.now() - anim.t0) / anim.dur;
      if (t >= 1) { anim = null; }
      else {
        moving = true;
        var p = easeOut(t);
        var a = squareRect(anim.from), b = squareRect(anim.to);
        drawPieces(anim.to);
        var s = B.grid;
        drawPiece(anim.piece, a.x + (b.x - a.x) * p + s / 2, a.y + (b.y - a.y) * p + s / 2, s);
      }
    }
    if (!moving) drawPieces(-1);
    drawCoords();
  }

  // ---------- game flow ----------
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
    if (st.over) { finish(st); return; }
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
    var no = state.fullmove;
    var wasWhite = state.turn === "w";
    var text = E.notation(state, move);
    var label = no + ". " + (wasWhite ? "" : "… ") + text;
    var mover = state.board[move.from];
    state = E.makeMove(state, move);
    lastMove = move;
    anim = { from: move.from, to: move.to, piece: mover, t0: performance.now(), dur: 170 };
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
      if (autoFlip && mode.kind === "pvp") flipped = !flipped;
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

  function selectable(sq) {
    var p = state.board[sq];
    return p !== "." && E.colorOf(p) === state.turn;
  }

  function onTap(sq) {
    if (gameEnd || pendingPromo || !started || thinking) return;
    if (mode.kind === "bot" && state.turn === "b") return;
    if (sq < 0) { selected = -1; legalForSel = []; dirty = true; return; }
    if (selected >= 0 && sq === selected) {
      selected = -1; legalForSel = []; dirty = true;
      setStatus("دور " + AR[state.turn] + " — المس القطعة واختار مكانها");
      return;
    }
    if (selected >= 0 && tryMove(selected, sq)) return;
    if (selectable(sq)) {
      selected = sq;
      legalForSel = E.legalMoves(state, state.turn).filter(function (m) { return m.from === sq; });
      setStatus("اخترت " + squareName(sq) + " — المس المكان الجديد", null);
    } else {
      selected = -1;
      legalForSel = [];
      setStatus("دور " + AR[state.turn] + " — المس القطعة واختار مكانها");
    }
    dirty = true;
  }

  canvas.addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var pad = B.pad || 0;
    var px = ev.clientX - rect.left - pad;
    var py = ev.clientY - rect.top - pad;
    onTap(sqAt(px, py));
  });
  canvas.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });

  document.getElementById("newGame").addEventListener("click", newGame);
  document.getElementById("endNew").addEventListener("click", newGame);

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
    if (autoFlipBtn) autoFlipBtn.classList.toggle("is-on", autoFlip);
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
  if (flipBtn) flipBtn.addEventListener("click", function () { flipped = !flipped; dirty = true; });
  if (autoFlipBtn) autoFlipBtn.addEventListener("click", function () {
    autoFlip = !autoFlip;
    autoFlipBtn.classList.toggle("is-on", autoFlip);
    autoFlipBtn.textContent = autoFlip ? "القلب التلقائي: شغال" : "القلب التلقائي";
  });
  var changeModeBtn = document.getElementById("changeMode");
  if (changeModeBtn) changeModeBtn.addEventListener("click", function () { if (modeModal) modeModal.hidden = false; });

  window.addEventListener("resize", function () { layout(); dirty = true; });
  window.addEventListener("orientationchange", function () { setTimeout(layout, 150); });
  if (window.ResizeObserver) {
    try { new ResizeObserver(function () { layout(); }).observe(canvas.parentNode); } catch (e) {}
  }

  function loop() {
    if (dirty || anim) { draw(); dirty = false; }
    requestAnimationFrame(loop);
  }

  layout();
  updateTurn();
  renderLog();
  renderCaptures();
  setStatus("المس القطعة وبعدين المس مكانها");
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
    tap: onTap,
    reset: newGame,
    mode: chooseMode,
    flip: function () { flipped = !flipped; dirty = true; },
    autoflip: function () { autoFlip = !autoFlip; },
    flipped: function () { return flipped; },
    thinking: function () { return thinking; },
    end: function () { return gameEnd; },
    size: function () { return { size: B.size, sq: B.grid, pad: B.pad }; },
    squareCenter: function (name) {
      var sq = E.sqFromName(name);
      var r = canvas.getBoundingClientRect();
      var q = squareRect(sq);
      return { x: r.left + q.x + q.s / 2, y: r.top + q.y + q.s / 2 };
    }
  };

  if (location.hash === "#pvp") setTimeout(function () { chooseMode("pvp"); }, 60);
  if (location.hash === "#bot") setTimeout(function () { chooseMode("bot", 3); }, 60);

  if (location.hash === "#taptest") {
    setTimeout(function () {
      chooseMode("pvp");
      function tap(name) {
        var pt = window.chessApp.squareCenter(name);
        canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: pt.x, clientY: pt.y, bubbles: true, cancelable: true }));
      }
      tap("e2");
      var selOk = selected === E.sqFromName("e2");
      tap("e4");
      var moved = state.board[E.sqFromName("e4")] === "P" && state.board[E.sqFromName("e2")] === ".";
      window.chessApp.flip();
      tap("e7");
      var sel2 = selected === E.sqFromName("e7");
      tap("e5");
      var moved2 = state.board[E.sqFromName("e5")] === "p";
      var ok = selOk && moved && sel2 && moved2;
      document.title = "TAPTEST " + (ok ? "OK" : "FAIL") + " " + selOk + moved + sel2 + moved2;
      console.log("[tap-autotest]", selOk, moved, sel2, moved2, E.toFEN(state));
    }, 400);
  }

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
