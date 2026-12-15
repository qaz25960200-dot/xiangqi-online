/* 真人連線象棋伺服器：純 Node.js 內建模組，零外部相依。
 * 對局存伺服器記憶體（Map）：伺服器重啟 / 休眠喚醒後，進行中的對局會清空。
 * 啟動：node server.js（讀 process.env.PORT，預設 8080）
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Rules = require('./rules');

const PORT = process.env.PORT || 8080;
const PUBLIC_DIR = path.join(__dirname, 'public');

/* ---------------- 對局狀態 ---------------- */
const games = new Map(); // code -> game
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 避開 0/O/1/I

function newCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  } while (games.has(code));
  return code;
}
function newToken() { return crypto.randomBytes(16).toString('hex'); }

function createGame(name, side) {
  const code = newCode();
  const token = newToken();
  const game = {
    code,
    board: Rules.initialBoard(),
    turn: 'r',
    status: 'waiting', // waiting | playing | finished
    players: { r: null, b: null }, // { name, token }
    spectators: new Set(),
    moves: [], // { n, color, text, from, to }
    winner: null, // 'r' | 'b' | 'draw'
    endReason: null, // checkmate | stalemate | resign | draw
    drawOfferBy: null, // 'r' | 'b' | null
    rematchCode: null,
    chat: [], // { name, color, text, ts }
    names: new Map(), // token -> 顯示名稱（含觀戰者，聊天與找回用）
    createdAt: Date.now()
  };
  game.players[side] = { name: name || '玩家', token };
  game.names.set(token, name || '玩家');
  games.set(code, game);
  return { game, token, color: side };
}

function seatOf(game, token) {
  if (!token) return null;
  if (game.players.r && game.players.r.token === token) return 'r';
  if (game.players.b && game.players.b.token === token) return 'b';
  if (game.spectators.has(token)) return 'spectator';
  return null;
}

function moveText(board, color, from, to) {
  const p = board[from[0]][from[1]];
  const name = p ? Rules.PIECE_NAMES[p.c][p.t] : '?';
  const sq = (sq) => `${sq[1] + 1},${10 - sq[0]}`;
  return `${name} (${sq(from)}) → (${sq(to)})`;
}

function publicState(game, token) {
  const seat = seatOf(game, token);
  return {
    ok: true,
    code: game.code,
    status: game.status,
    board: game.board,
    turn: game.turn,
    players: {
      r: game.players.r ? game.players.r.name : null,
      b: game.players.b ? game.players.b.name : null
    },
    you: seat, // 'r' | 'b' | 'spectator' | null
    moves: game.moves,
    inCheck: game.status === 'playing' ? Rules.isInCheck(game.board, game.turn) : false,
    winner: game.winner,
    endReason: game.endReason,
    drawOfferBy: game.drawOfferBy,
    rematchCode: game.rematchCode,
    chat: game.chat,
    spectatorCount: game.spectators.size
  };
}

function seatName(game, token, seat) {
  if (seat === 'r' || seat === 'b') return game.players[seat].name;
  return game.names.get(token) || '觀戰者';
}

/* ---------------- API ---------------- */
function err(res, status, msg) { sendJson(res, status, { ok: false, error: msg }); }

const api = {
  '/api/create': (body) => {
    const name = String(body.name || '玩家').slice(0, 20);
    const side = body.side === 'b' ? 'b' : 'r';
    const { game, token, color } = createGame(name, side);
    return { status: 200, data: { ok: true, code: game.code, token, color, state: publicState(game, token) } };
  },

  '/api/join': (body) => {
    const code = String(body.code || '').toUpperCase().trim();
    const game = games.get(code);
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼，請確認代碼是否正確。' } };
    const name = String(body.name || '玩家').slice(0, 20);
    // 找回座位：名字與已就座的某一方完全相同（且不是預設名、不是雙方同名）→ 視為原玩家回來，直接還他座位。
    // 這讓「在加入欄位輸入代碼」這個最自然的動作也能找回對局，不必找到專門的找回欄位。
    if (name && name !== '玩家') {
      const matches = ['r', 'b'].filter((s) => game.players[s] && game.players[s].name === name);
      if (matches.length === 1) {
        const seat = matches[0];
        const seatToken = game.players[seat].token;
        return { status: 200, data: { ok: true, code, token: seatToken, color: seat, resumed: true, state: publicState(game, seatToken) } };
      }
    }
    const token = newToken();
    game.names.set(token, name);
    let color = null;
    if (!game.players.r) { game.players.r = { name, token }; color = 'r'; }
    else if (!game.players.b) { game.players.b = { name, token }; color = 'b'; }
    else { game.spectators.add(token); color = 'spectator'; }
    if (color !== 'spectator' && game.players.r && game.players.b && game.status === 'waiting') {
      game.status = 'playing';
    }
    return { status: 200, data: { ok: true, code, token, color, state: publicState(game, token) } };
  },

  '/api/state': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    return { status: 200, data: publicState(game, body.token) };
  },

  '/api/move': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    const seat = seatOf(game, body.token);
    if (!seat || seat === 'spectator') return { status: 403, data: { ok: false, error: '你沒有座位，不能落子。' } };
    if (game.status !== 'playing') return { status: 400, data: { ok: false, error: '對局尚未開始或已結束。' } };
    if (game.turn !== seat) return { status: 400, data: { ok: false, error: '還沒輪到你。' } };
    const from = body.from, to = body.to;
    if (!Rules.isLegalMove(game.board, seat, from, to)) {
      return { status: 400, data: { ok: false, error: '這一步不符合象棋規則。' } };
    }
    const text = moveText(game.board, seat, from, to);
    game.board = Rules.applyMove(game.board, from, to);
    game.moves.push({ n: game.moves.length + 1, color: seat, text, from, to });
    game.drawOfferBy = null;
    const next = Rules.other(seat);
    game.turn = next;
    if (Rules.allLegalMoves(game.board, next).length === 0) {
      game.status = 'finished';
      game.winner = seat;
      game.endReason = Rules.isInCheck(game.board, next) ? 'checkmate' : 'stalemate';
    }
    return { status: 200, data: publicState(game, body.token) };
  },

  '/api/resign': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    const seat = seatOf(game, body.token);
    if (!seat || seat === 'spectator') return { status: 403, data: { ok: false, error: '你沒有座位。' } };
    if (game.status === 'finished') return { status: 400, data: { ok: false, error: '對局已結束。' } };
    game.status = 'finished';
    game.winner = Rules.other(seat);
    game.endReason = 'resign';
    return { status: 200, data: publicState(game, body.token) };
  },

  '/api/draw': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    const seat = seatOf(game, body.token);
    if (!seat || seat === 'spectator') return { status: 403, data: { ok: false, error: '你沒有座位。' } };
    if (game.status !== 'playing') return { status: 400, data: { ok: false, error: '對局尚未開始或已結束。' } };
    if (game.drawOfferBy && game.drawOfferBy !== seat) {
      game.status = 'finished';
      game.winner = 'draw';
      game.endReason = 'draw';
      game.drawOfferBy = null;
    } else {
      game.drawOfferBy = seat; // 提出和棋，等對方同意
    }
    return { status: 200, data: publicState(game, body.token) };
  },

  '/api/rematch': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    const seat = seatOf(game, body.token);
    if (!seat || seat === 'spectator') return { status: 403, data: { ok: false, error: '你沒有座位。' } };
    if (game.rematchCode && games.has(game.rematchCode)) {
      return { status: 200, data: { ok: true, code: game.rematchCode, state: publicState(games.get(game.rematchCode), body.token) } };
    }
    if (game.status !== 'finished') return { status: 400, data: { ok: false, error: '對局還沒結束。' } };
    if (!game.players.r || !game.players.b) return { status: 400, data: { ok: false, error: '對手不在，無法再來一局。' } };
    // 換邊：沿用同一組 token，座位對調
    const code = newCode();
    const ng = {
      code,
      board: Rules.initialBoard(),
      turn: 'r',
      status: 'playing',
      players: { r: game.players.b, b: game.players.r },
      spectators: new Set(),
      moves: [],
      winner: null,
      endReason: null,
      drawOfferBy: null,
      rematchCode: null,
      chat: [],
      names: new Map(game.names),
      createdAt: Date.now()
    };
    games.set(code, ng);
    game.rematchCode = code;
    return { status: 200, data: { ok: true, code, state: publicState(ng, body.token) } };
  },

  '/api/chat': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼。' } };
    const seat = seatOf(game, body.token);
    if (!seat) return { status: 403, data: { ok: false, error: '你不在這個對局裡。' } };
    const text = String(body.text || '').trim().slice(0, 200);
    if (!text) return { status: 400, data: { ok: false, error: '訊息是空的。' } };
    game.chat.push({ name: seatName(game, body.token, seat), color: seat, text, ts: Date.now() });
    if (game.chat.length > 100) game.chat.splice(0, game.chat.length - 100);
    return { status: 200, data: publicState(game, body.token) };
  },

  '/api/resume': (body) => {
    const game = games.get(String(body.code || '').toUpperCase().trim());
    if (!game) return { status: 404, data: { ok: false, error: '找不到這個對局代碼（伺服器休眠或重啟後，舊對局會消失）。' } };
    const name = String(body.name || '').trim();
    if (!name) return { status: 400, data: { ok: false, error: '請先在上面填你的名字，要跟建立或加入對局時用的名字一模一樣。' } };
    const matches = ['r', 'b'].filter((s) => game.players[s] && game.players[s].name === name);
    if (matches.length === 0) return { status: 404, data: { ok: false, error: '這個對局裡沒有用這個名字的玩家，請確認名字和代碼都正確。' } };
    if (matches.length > 1) return { status: 409, data: { ok: false, error: '紅黑雙方用了相同的名字，無法分辨是誰，請改用原本開啟對局的裝置或網址回到對局。' } };
    const seat = matches[0];
    const token = game.players[seat].token;
    return { status: 200, data: { ok: true, code: game.code, token, color: seat, state: publicState(game, token) } };
  }
};

/* ---------------- HTTP ---------------- */
function sendJson(res, status, data) {
  const s = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(s);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    if (req.method === 'GET' && pathname === '/api/state') {
      const result = api['/api/state']({ code: url.searchParams.get('code'), token: url.searchParams.get('token') });
      return sendJson(res, result.status, result.data);
    }
    if (req.method !== 'POST') return err(res, 405, 'Method Not Allowed');
    let raw = '';
    req.on('data', (ch) => { raw += ch; if (raw.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { return err(res, 400, 'JSON 格式錯誤'); }
      const handler = api[pathname];
      if (!handler) return err(res, 404, 'API 不存在');
      const result = handler(body);
      sendJson(res, result.status, result.data);
    });
    return;
  }

  // 靜態檔案
  let file;
  if (pathname === '/') file = path.join(PUBLIC_DIR, 'index.html');
  else if (pathname === '/rules.js') file = path.join(__dirname, 'rules.js');
  else file = path.join(PUBLIC_DIR, pathname);
  if (!file.startsWith(PUBLIC_DIR) && pathname !== '/rules.js') { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (e, data) => {
    if (e) { res.writeHead(404); return res.end('Not Found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`象棋連線伺服器已啟動：http://localhost:${PORT}`);
});
