/* chess-engine.js — rules engine for the أركيد chess game (no DOM, no deps). */
var ChessEngine = (function () {
  "use strict";
  var START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  var FILES = "abcdefgh";

  function isWhite(p) { return p >= "A" && p <= "Z"; }
  function colorOf(p) { if (!p || p === ".") return null; return isWhite(p) ? "w" : "b"; }
  function other(c) { return c === "w" ? "b" : "w"; }
  function fileOf(sq) { return sq & 7; }
  function rankOf(sq) { return sq >> 3; }
  function sqOf(f, r) { return r * 8 + f; }
  function onBoard(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }
  function nameOf(sq) { return FILES[fileOf(sq)] + (rankOf(sq) + 1); }
  function sqFromName(n) { return sqOf(FILES.indexOf(n[0]), parseInt(n[1], 10) - 1); }

  function fromFEN(fen) {
    fen = fen || START;
    var parts = String(fen).trim().split(/\s+/);
    var rows = parts[0].split("/");
    var board = new Array(64).fill(".");
    for (var r = 0; r < 8; r++) {
      var rank = 7 - r, f = 0, row = rows[r] || "8";
      for (var k = 0; k < row.length; k++) {
        var ch = row[k];
        if (ch >= "1" && ch <= "8") f += parseInt(ch, 10);
        else { if (onBoard(f, rank)) board[sqOf(f, rank)] = ch; f++; }
      }
    }
    var castling = { K: false, Q: false, k: false, q: false };
    if (parts[2] && parts[2] !== "-") {
      for (var i = 0; i < parts[2].length; i++) if (castling.hasOwnProperty(parts[2][i])) castling[parts[2][i]] = true;
    }
    return {
      board: board,
      turn: parts[1] === "b" ? "b" : "w",
      castling: castling,
      ep: parts[3] && parts[3] !== "-" ? sqFromName(parts[3]) : -1,
      halfmove: parseInt(parts[4] || "0", 10) || 0,
      fullmove: parseInt(parts[5] || "1", 10) || 1
    };
  }

  function toFEN(s) {
    var rows = [];
    for (var r = 7; r >= 0; r--) {
      var row = "", empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = s.board[sqOf(f, r)];
        if (p === ".") empty++;
        else { if (empty) { row += empty; empty = 0; } row += p; }
      }
      if (empty) row += empty;
      rows.push(row);
    }
    var c = "";
    if (s.castling.K) c += "K";
    if (s.castling.Q) c += "Q";
    if (s.castling.k) c += "k";
    if (s.castling.q) c += "q";
    return rows.join("/") + " " + s.turn + " " + (c || "-") + " " + (s.ep >= 0 ? nameOf(s.ep) : "-") + " " + s.halfmove + " " + s.fullmove;
  }

  function clone(s) {
    return {
      board: s.board.slice(),
      turn: s.turn,
      castling: { K: s.castling.K, Q: s.castling.Q, k: s.castling.k, q: s.castling.q },
      ep: s.ep, halfmove: s.halfmove, fullmove: s.fullmove
    };
  }

  var KNIGHT_D = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var KING_D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  var BISHOP_D = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var ROOK_D = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function attacked(board, sq, by) {
    var f = fileOf(sq), r = rankOf(sq), i, nf, nr, t;
    // pawns
    var pr = by === "w" ? r - 1 : r + 1;
    var pawn = by === "w" ? "P" : "p";
    if (onBoard(f - 1, pr) && board[sqOf(f - 1, pr)] === pawn) return true;
    if (onBoard(f + 1, pr) && board[sqOf(f + 1, pr)] === pawn) return true;
    // knights
    var kn = by === "w" ? "N" : "n";
    for (i = 0; i < 8; i++) {
      nf = f + KNIGHT_D[i][0]; nr = r + KNIGHT_D[i][1];
      if (onBoard(nf, nr) && board[sqOf(nf, nr)] === kn) return true;
    }
    // king
    var kg = by === "w" ? "K" : "k";
    for (i = 0; i < 8; i++) {
      nf = f + KING_D[i][0]; nr = r + KING_D[i][1];
      if (onBoard(nf, nr) && board[sqOf(nf, nr)] === kg) return true;
    }
    // sliding
    var bi = by === "w" ? "B" : "b", ro = by === "w" ? "R" : "r", qu = by === "w" ? "Q" : "q";
    for (i = 0; i < 4; i++) {
      nf = f + BISHOP_D[i][0]; nr = r + BISHOP_D[i][1];
      while (onBoard(nf, nr)) {
        t = board[sqOf(nf, nr)];
        if (t !== ".") { if (t === bi || t === qu) return true; break; }
        nf += BISHOP_D[i][0]; nr += BISHOP_D[i][1];
      }
    }
    for (i = 0; i < 4; i++) {
      nf = f + ROOK_D[i][0]; nr = r + ROOK_D[i][1];
      while (onBoard(nf, nr)) {
        t = board[sqOf(nf, nr)];
        if (t !== ".") { if (t === ro || t === qu) return true; break; }
        nf += ROOK_D[i][0]; nr += ROOK_D[i][1];
      }
    }
    return false;
  }

  function kingSquare(board, color) {
    var k = color === "w" ? "K" : "k";
    for (var i = 0; i < 64; i++) if (board[i] === k) return i;
    return -1;
  }

  function inCheck(s, color) {
    var k = kingSquare(s.board, color);
    return k >= 0 && attacked(s.board, k, other(color));
  }

  function mv(from, to, extra) {
    var m = { from: from, to: to, promo: null, castle: null, ep: false, double: false };
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }

  function pseudoMoves(s, color) {
    var out = [], b = s.board, i, p, f, r, nf, nr, t, sq, target;
    for (i = 0; i < 64; i++) {
      p = b[i];
      if (p === "." || colorOf(p) !== color) continue;
      f = fileOf(i); r = rankOf(i);
      var type = p.toUpperCase();
      if (type === "P") {
        var dir = color === "w" ? 1 : -1;
        var startRank = color === "w" ? 1 : 6;
        var lastRank = color === "w" ? 7 : 0;
        nr = r + dir;
        if (onBoard(f, nr) && b[sqOf(f, nr)] === ".") {
          if (nr === lastRank) {
            ["Q", "R", "B", "N"].forEach(function (pp) { out.push(mv(i, sqOf(f, nr), { promo: pp })); });
          } else {
            out.push(mv(i, sqOf(f, nr)));
            if (r === startRank && b[sqOf(f, r + 2 * dir)] === ".") out.push(mv(i, sqOf(f, r + 2 * dir), { double: true }));
          }
        }
        [-1, 1].forEach(function (df) {
          nf = f + df;
          if (!onBoard(nf, nr)) return;
          sq = sqOf(nf, nr);
          target = b[sq];
          if (target !== "." && colorOf(target) !== color) {
            if (nr === lastRank) ["Q", "R", "B", "N"].forEach(function (pp) { out.push(mv(i, sq, { promo: pp })); });
            else out.push(mv(i, sq));
          } else if (sq === s.ep) {
            out.push(mv(i, sq, { ep: true }));
          }
        });
      } else if (type === "N" || type === "K") {
        var deltas = type === "N" ? KNIGHT_D : KING_D;
        for (var d = 0; d < 8; d++) {
          nf = f + deltas[d][0]; nr = r + deltas[d][1];
          if (!onBoard(nf, nr)) continue;
          sq = sqOf(nf, nr); target = b[sq];
          if (target === "." || colorOf(target) !== color) out.push(mv(i, sq));
        }
        if (type === "K") {
          var rights = color === "w" ? s.castling : { K: s.castling.k, Q: s.castling.q };
          var homeRank = color === "w" ? 0 : 7;
          if (i === sqOf(4, homeRank) && !attacked(b, i, other(color))) {
            var rook = color === "w" ? "R" : "r";
            if (rights.K && b[sqOf(7, homeRank)] === rook && b[sqOf(5, homeRank)] === "." && b[sqOf(6, homeRank)] === "." &&
                !attacked(b, sqOf(5, homeRank), other(color)) && !attacked(b, sqOf(6, homeRank), other(color))) {
              out.push(mv(i, sqOf(6, homeRank), { castle: "K" }));
            }
            if (rights.Q && b[sqOf(0, homeRank)] === rook && b[sqOf(1, homeRank)] === "." && b[sqOf(2, homeRank)] === "." && b[sqOf(3, homeRank)] === "." &&
                !attacked(b, sqOf(3, homeRank), other(color)) && !attacked(b, sqOf(2, homeRank), other(color))) {
              out.push(mv(i, sqOf(2, homeRank), { castle: "Q" }));
            }
          }
        }
      } else {
        var dirs = type === "B" ? BISHOP_D : type === "R" ? ROOK_D : BISHOP_D.concat(ROOK_D);
        for (var dd = 0; dd < dirs.length; dd++) {
          nf = f + dirs[dd][0]; nr = r + dirs[dd][1];
          while (onBoard(nf, nr)) {
            sq = sqOf(nf, nr); target = b[sq];
            if (target === ".") out.push(mv(i, sq));
            else { if (colorOf(target) !== color) out.push(mv(i, sq)); break; }
            nf += dirs[dd][0]; nr += dirs[dd][1];
          }
        }
      }
    }
    return out;
  }

  function makeMove(s, m) {
    var n = clone(s), b = n.board;
    var piece = b[m.from], color = colorOf(piece), type = piece.toUpperCase();
    b[m.from] = ".";
    if (m.ep) {
      var capSq = sqOf(fileOf(m.to), rankOf(m.from));
      b[capSq] = ".";
    }
    b[m.to] = m.promo ? (color === "w" ? m.promo : m.promo.toLowerCase()) : piece;
    if (m.castle) {
      var homeRank = color === "w" ? 0 : 7;
      if (m.castle === "K") { b[sqOf(5, homeRank)] = b[sqOf(7, homeRank)]; b[sqOf(7, homeRank)] = "."; }
      else { b[sqOf(3, homeRank)] = b[sqOf(0, homeRank)]; b[sqOf(0, homeRank)] = "."; }
    }
    // castling rights
    if (type === "K") {
      if (color === "w") { n.castling.K = false; n.castling.Q = false; }
      else { n.castling.k = false; n.castling.q = false; }
    }
    if (type === "R") {
      if (m.from === 0) n.castling.Q = false;
      if (m.from === 7) n.castling.K = false;
      if (m.from === 56) n.castling.q = false;
      if (m.from === 63) n.castling.k = false;
    }
    if (m.to === 0) n.castling.Q = false;
    if (m.to === 7) n.castling.K = false;
    if (m.to === 56) n.castling.q = false;
    if (m.to === 63) n.castling.k = false;

    n.ep = m.double ? sqOf(fileOf(m.from), (rankOf(m.from) + rankOf(m.to)) / 2) : -1;
    var captured = s.board[m.to] !== "." || m.ep;
    n.halfmove = (type === "P" || captured) ? 0 : s.halfmove + 1;
    if (s.turn === "b") n.fullmove = s.fullmove + 1;
    n.turn = other(s.turn);
    return n;
  }

  function legalMoves(s, color) {
    color = color || s.turn;
    var moves = pseudoMoves(s, color), out = [];
    for (var i = 0; i < moves.length; i++) {
      var n = makeMove(s, moves[i]);
      if (!inCheck(n, color)) out.push(moves[i]);
    }
    return out;
  }

  function insufficient(s) {
    var pieces = [];
    for (var i = 0; i < 64; i++) {
      var p = s.board[i];
      if (p !== "." && p.toUpperCase() !== "K") pieces.push({ p: p.toUpperCase(), color: colorOf(p), sq: i });
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0].p === "N" || pieces[0].p === "B")) return true;
    if (pieces.length === 2 && pieces[0].p === "B" && pieces[1].p === "B" && pieces[0].color !== pieces[1].color) {
      var c1 = (fileOf(pieces[0].sq) + rankOf(pieces[0].sq)) % 2;
      var c2 = (fileOf(pieces[1].sq) + rankOf(pieces[1].sq)) % 2;
      if (c1 === c2) return true;
    }
    return false;
  }

  function status(s) {
    var moves = legalMoves(s, s.turn);
    var check = inCheck(s, s.turn);
    if (moves.length === 0) {
      return { over: true, check: check, result: check ? "checkmate" : "stalemate", winner: check ? other(s.turn) : null };
    }
    if (s.halfmove >= 100) return { over: true, check: check, result: "fifty", winner: null };
    if (insufficient(s)) return { over: true, check: check, result: "material", winner: null };
    return { over: false, check: check, result: null, winner: null, moves: moves };
  }

  function positionKey(s) {
    return s.board.join("") + s.turn + (s.castling.K ? "K" : "") + (s.castling.Q ? "Q" : "") +
      (s.castling.k ? "k" : "") + (s.castling.q ? "q" : "") + (s.ep >= 0 ? nameOf(s.ep) : "-");
  }

  function notation(s, m) {
    if (m.castle === "K") return "O-O";
    if (m.castle === "Q") return "O-O-O";
    var txt = nameOf(m.from) + (s.board[m.to] !== "." || m.ep ? "x" : "-") + nameOf(m.to);
    if (m.promo) txt += "=" + m.promo;
    return txt;
  }

  function findMove(s, from, to, promo) {
    var moves = legalMoves(s, s.turn);
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (m.from === from && m.to === to && (!promo || m.promo === promo)) return m;
    }
    return null;
  }

  function perft(s, depth) {
    if (depth === 0) return 1;
    var moves = legalMoves(s, s.turn), n = 0;
    for (var i = 0; i < moves.length; i++) n += perft(makeMove(s, moves[i]), depth - 1);
    return n;
  }

  return {
    START: START,
    fromFEN: fromFEN, toFEN: toFEN, clone: clone,
    legalMoves: legalMoves, pseudoMoves: pseudoMoves, makeMove: makeMove,
    inCheck: inCheck, status: status, positionKey: positionKey,
    nameOf: nameOf, sqFromName: sqFromName, fileOf: fileOf, rankOf: rankOf, sqOf: sqOf,
    colorOf: colorOf, other: other, notation: notation, findMove: findMove, perft: perft,
    kingSquare: kingSquare, attacked: attacked
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = ChessEngine;
