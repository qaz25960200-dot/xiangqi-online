/* 象棋規則模組：前後端共用（Node 用 require，瀏覽器用 window.XiangqiRules）
 * 盤面：10 列(row) x 9 行(col)。row 0 = 黑方底線（上方），row 9 = 紅方底線（下方）。
 * 棋子：{ c: 'r'|'b', t: 'R'|'N'|'B'|'A'|'K'|'C'|'P' }
 *   R=車 N=馬 B=象/相 A=士/仕 K=將/帥 C=炮 P=兵/卒
 */
(function (global) {
  'use strict';

  var PIECE_NAMES = {
    r: { R: '俥', N: '傌', B: '相', A: '仕', K: '帥', C: '炮', P: '兵' },
    b: { R: '車', N: '馬', B: '象', A: '士', K: '將', C: '炮', P: '卒' }
  };

  function initialBoard() {
    var board = [];
    for (var r = 0; r < 10; r++) { board.push(new Array(9).fill(null)); }
    var back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
    for (var c = 0; c < 9; c++) {
      board[0][c] = { c: 'b', t: back[c] };
      board[9][c] = { c: 'r', t: back[c] };
    }
    board[2][1] = { c: 'b', t: 'C' }; board[2][7] = { c: 'b', t: 'C' };
    board[7][1] = { c: 'r', t: 'C' }; board[7][7] = { c: 'r', t: 'C' };
    [0, 2, 4, 6, 8].forEach(function (cc) {
      board[3][cc] = { c: 'b', t: 'P' };
      board[6][cc] = { c: 'r', t: 'P' };
    });
    return board;
  }

  function cloneBoard(board) {
    return board.map(function (row) {
      return row.map(function (p) { return p ? { c: p.c, t: p.t } : null; });
    });
  }

  function inBoard(r, c) { return r >= 0 && r < 10 && c >= 0 && c < 9; }
  function other(color) { return color === 'r' ? 'b' : 'r'; }

  function inPalace(color, r, c) {
    if (c < 3 || c > 5) return false;
    return color === 'r' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }
  function crossedRiver(color, r) { return color === 'r' ? r <= 4 : r >= 5; }

  /* 產生某格棋子的 pseudo-legal 目標（不含「走完不能被將軍」過濾） */
  function pseudoMoves(board, r, c) {
    var p = board[r][c];
    if (!p) return [];
    var moves = [];
    function tryAdd(nr, nc) {
      if (!inBoard(nr, nc)) return;
      var t = board[nr][nc];
      if (!t || t.c !== p.c) moves.push([nr, nc]);
    }
    var i, nr, nc, blocked;
    if (p.t === 'R') {
      var dirsR = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      dirsR.forEach(function (d) {
        var rr = r + d[0], cc = c + d[1];
        while (inBoard(rr, cc)) {
          if (!board[rr][cc]) moves.push([rr, cc]);
          else { if (board[rr][cc].c !== p.c) moves.push([rr, cc]); break; }
          rr += d[0]; cc += d[1];
        }
      });
    } else if (p.t === 'C') {
      var dirsC = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      dirsC.forEach(function (d) {
        var rr = r + d[0], cc = c + d[1], jumped = false;
        while (inBoard(rr, cc)) {
          var cell = board[rr][cc];
          if (!jumped) {
            if (!cell) moves.push([rr, cc]);
            else jumped = true; // 遇到炮架
          } else {
            if (cell) { if (cell.c !== p.c) moves.push([rr, cc]); break; }
          }
          rr += d[0]; cc += d[1];
        }
      });
    } else if (p.t === 'N') {
      // 馬：日字走法，蹩馬腿
      var steps = [
        { d: [-2, -1], leg: [-1, 0] }, { d: [-2, 1], leg: [-1, 0] },
        { d: [2, -1], leg: [1, 0] }, { d: [2, 1], leg: [1, 0] },
        { d: [-1, -2], leg: [0, -1] }, { d: [1, -2], leg: [0, -1] },
        { d: [-1, 2], leg: [0, 1] }, { d: [1, 2], leg: [0, 1] }
      ];
      steps.forEach(function (s) {
        var lr = r + s.leg[0], lc = c + s.leg[1];
        if (inBoard(lr, lc) && board[lr][lc]) return; // 馬腿被蹩
        tryAdd(r + s.d[0], c + s.d[1]);
      });
    } else if (p.t === 'B') {
      // 象：田字，塞象眼，不能過河
      var diag = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
      diag.forEach(function (d) {
        nr = r + d[0]; nc = c + d[1];
        if (!inBoard(nr, nc)) return;
        if (p.c === 'r' && nr < 5) return;
        if (p.c === 'b' && nr > 4) return;
        if (board[r + d[0] / 2][c + d[1] / 2]) return; // 象眼被塞
        tryAdd(nr, nc);
      });
    } else if (p.t === 'A') {
      [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (d) {
        nr = r + d[0]; nc = c + d[1];
        if (inPalace(p.c, nr, nc)) tryAdd(nr, nc);
      });
    } else if (p.t === 'K') {
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d) {
        nr = r + d[0]; nc = c + d[1];
        if (inPalace(p.c, nr, nc)) tryAdd(nr, nc);
      });
    } else if (p.t === 'P') {
      var fwd = p.c === 'r' ? -1 : 1;
      tryAdd(r + fwd, c);
      if (crossedRiver(p.c, r)) { tryAdd(r, c - 1); tryAdd(r, c + 1); }
    }
    return moves;
  }

  function findKing(board, color) {
    for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
      var p = board[r][c];
      if (p && p.t === 'K' && p.c === color) return [r, c];
    }
    return null;
  }

  /* 將帥照面視為被將軍 */
  function kingsFacing(board) {
    var rk = findKing(board, 'r'), bk = findKing(board, 'b');
    if (!rk || !bk || rk[1] !== bk[1]) return false;
    var col = rk[1];
    for (var r = bk[0] + 1; r < rk[0]; r++) if (board[r][col]) return false;
    return true;
  }

  function isInCheck(board, color) {
    if (kingsFacing(board)) return true;
    var k = findKing(board, color);
    if (!k) return true;
    var enemy = other(color);
    for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
      var p = board[r][c];
      if (p && p.c === enemy) {
        var ms = pseudoMoves(board, r, c);
        for (var i = 0; i < ms.length; i++) {
          if (ms[i][0] === k[0] && ms[i][1] === k[1]) return true;
        }
      }
    }
    return false;
  }

  function applyMove(board, from, to) {
    var nb = cloneBoard(board);
    nb[to[0]][to[1]] = nb[from[0]][from[1]];
    nb[from[0]][from[1]] = null;
    return nb;
  }

  function legalMovesFrom(board, r, c) {
    var p = board[r][c];
    if (!p) return [];
    return pseudoMoves(board, r, c).filter(function (to) {
      var nb = applyMove(board, [r, c], to);
      return !isInCheck(nb, p.c);
    });
  }

  function allLegalMoves(board, color) {
    var out = [];
    for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
      var p = board[r][c];
      if (p && p.c === color) {
        legalMovesFrom(board, r, c).forEach(function (to) {
          out.push({ from: [r, c], to: to });
        });
      }
    }
    return out;
  }

  function isLegalMove(board, color, from, to) {
    if (!from || !to) return false;
    var p = board[from[0]] && board[from[0]][from[1]];
    if (!p || p.c !== color) return false;
    return legalMovesFrom(board, from[0], from[1]).some(function (m) {
      return m[0] === to[0] && m[1] === to[1];
    });
  }

  var api = {
    PIECE_NAMES: PIECE_NAMES,
    initialBoard: initialBoard,
    cloneBoard: cloneBoard,
    pseudoMoves: pseudoMoves,
    legalMovesFrom: legalMovesFrom,
    allLegalMoves: allLegalMoves,
    isLegalMove: isLegalMove,
    applyMove: applyMove,
    isInCheck: isInCheck,
    findKing: findKing,
    other: other
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.XiangqiRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
