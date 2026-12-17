/* chess-ai.js — bot for the لمه chess game: negamax + alpha-beta, four levels. */
(function (root) {
  "use strict";
  var E = root.ChessEngine || (typeof require === "function" ? require("./chess-engine.js") : null);

  var VAL = { P: 100, N: 320, B: 335, R: 500, Q: 950, K: 0 };

  // piece-square tables, written from white's point of view, a1 first.
  var PST = {
    P: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, -20, -20, 10, 10, 5,
      5, -5, -10, 0, 0, -10, -5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, 5, 10, 25, 25, 10, 5, 5,
      10, 10, 20, 30, 30, 20, 10, 10,
      50, 50, 50, 50, 50, 50, 50, 50,
      0, 0, 0, 0, 0, 0, 0, 0
    ],
    N: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50
    ],
    B: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -20, -10, -10, -10, -10, -10, -10, -20
    ],
    R: [
      0, 0, 0, 5, 5, 0, 0, 0,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      5, 10, 10, 10, 10, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0
    ],
    Q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -10, 5, 5, 5, 5, 5, 0, -10,
      0, 0, 5, 5, 5, 5, 0, -5,
      -5, 0, 5, 5, 5, 5, 0, -5,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20
    ],
    K: [
      20, 30, 10, 0, 0, 10, 30, 20,
      20, 20, 0, 0, 0, 0, 20, 20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30
    ]
  };

  var LEVELS = {
    1: { name: "مبتدئ", depth: 1, noise: 90, blunder: 0.4, quiesce: false, budget: 400 },
    2: { name: "متوسط", depth: 2, noise: 40, blunder: 0.12, quiesce: false, budget: 900 },
    3: { name: "محترف", depth: 3, noise: 0, blunder: 0, quiesce: true, budget: 1800 },
    4: { name: "خبير", depth: 4, noise: 0, blunder: 0, quiesce: true, budget: 3200 }
  };

  var nodes = 0;
  var deadline = 0;
  var aborted = false;

  function isWhite(p) { return p >= "A" && p <= "Z"; }

  function evaluate(st) {
    var score = 0;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (p === ".") continue;
      var w = isWhite(p);
      var t = p.toUpperCase();
      var v = (VAL[t] || 0) + (PST[t] ? PST[t][w ? sq : (sq ^ 56)] : 0);
      score += w ? v : -v;
    }
    return st.turn === "w" ? score : -score;
  }

  function moveScore(st, m) {
    var s = 0;
    var victim = st.board[m.to];
    if (victim !== "." && victim) s += 10 * (VAL[victim.toUpperCase()] || 0) - (VAL[(st.board[m.from] || "P").toUpperCase()] || 0);
    if (m.ep) s += 900;
    if (m.promo) s += 800 + (VAL[m.promo] || 0);
    if (m.castle) s += 60;
    return s;
  }

  function order(st, moves) {
    var scored = [];
    for (var i = 0; i < moves.length; i++) scored.push({ m: moves[i], s: moveScore(st, moves[i]) });
    scored.sort(function (a, b) { return b.s - a.s; });
    var out = [];
    for (var j = 0; j < scored.length; j++) out.push(scored[j].m);
    return out;
  }

  function outOfTime() {
    if (aborted) return true;
    if ((nodes & 511) === 0 && Date.now() > deadline) { aborted = true; return true; }
    return false;
  }

  function quiesce(st, alpha, beta, depth) {
    if (outOfTime()) return evaluate(st);
    nodes++;
    var stand = evaluate(st);
    if (depth <= 0) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    var moves = E.legalMoves(st, st.turn), caps = [];
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (st.board[m.to] !== "." || m.ep || m.promo) caps.push(m);
    }
    caps = order(st, caps);
    for (var k = 0; k < caps.length; k++) {
      var sc = -quiesce(E.makeMove(st, caps[k]), -beta, -alpha, depth - 1);
      if (aborted) return stand;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return alpha;
  }

  function negamax(st, depth, alpha, beta, ply, useQ) {
    if (outOfTime()) return evaluate(st);
    nodes++;
    var moves = E.legalMoves(st, st.turn);
    if (!moves.length) {
      if (E.inCheck(st, st.turn)) return -100000 + ply * 10;
      return 0;
    }
    if (depth <= 0) return useQ ? quiesce(st, alpha, beta, 4) : evaluate(st);
    moves = order(st, moves);
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var sc = -negamax(E.makeMove(st, moves[i]), depth - 1, -beta, -alpha, ply + 1, useQ);
      if (aborted) return best === -Infinity ? evaluate(st) : best;
      if (sc > best) best = sc;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function rootScores(st, depth, useQ) {
    var moves = order(st, E.legalMoves(st, st.turn));
    var out = [];
    for (var i = 0; i < moves.length; i++) {
      var sc = -negamax(E.makeMove(st, moves[i]), depth - 1, -Infinity, Infinity, 1, useQ);
      if (aborted && out.length) break;
      out.push({ m: moves[i], s: aborted ? -Infinity : sc });
    }
    return out;
  }

  function bestMove(st, level) {
    var cfg = LEVELS[level] || LEVELS[2];
    var moves = E.legalMoves(st, st.turn);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];

    nodes = 0;
    aborted = false;
    deadline = Date.now() + cfg.budget;

    if (cfg.blunder && Math.random() < cfg.blunder) {
      // a beginner miss: play a legal move without searching
      return moves[Math.floor(Math.random() * moves.length)];
    }

    var scored = [];
    for (var d = 1; d <= cfg.depth; d++) {
      var pass = rootScores(st, d, cfg.quiesce && d >= 2);
      if (pass.length) scored = pass;
      if (aborted) break;
    }
    if (!scored.length) return moves[Math.floor(Math.random() * moves.length)];

    scored.sort(function (a, b) { return b.s - a.s; });
    var top = scored[0].s;
    var pool = scored.filter(function (x) { return x.s >= top - cfg.noise; });
    var pick = pool[Math.floor(Math.random() * pool.length)] || scored[0];
    return pick.m;
  }

  root.ChessAI = {
    bestMove: bestMove,
    evaluate: evaluate,
    levels: LEVELS,
    nameOf: function (level) { return (LEVELS[level] || LEVELS[2]).name; }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.ChessAI;
})(typeof window !== "undefined" ? window : globalThis);
