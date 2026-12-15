'use strict';
/* 前端邏輯：大廳 / 等待 / 對弈；每 2 秒向伺服器輪詢同步。
 * 玩家 token 與代碼存 localStorage，重整可續局。
 */
const R = window.XiangqiRules;
const LS_KEY = 'xiangqi-online-session';

let session = null; // { code, token, color }
/* 依序找回上次的對局身分：網址參數 → localStorage → cookie。
 * 不同瀏覽器／App 內建瀏覽器的 localStorage 互不相通，所以多留幾條路。 */
function loadSession() {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('g') && q.get('t')) return { code: q.get('g').toUpperCase(), token: q.get('t'), color: null };
  } catch { /* ignore */ }
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (s && s.code && s.token) return s;
  } catch { /* ignore */ }
  try {
    const m = document.cookie.match(/(?:^|;\s*)xqsession=([^;]*)/);
    if (m) {
      const s = JSON.parse(decodeURIComponent(m[1]));
      if (s && s.code && s.token) return s;
    }
  } catch { /* ignore */ }
  return null;
}
session = loadSession();

/* 記住使用者名字與最後一局代碼（localStorage + cookie 雙備份），回來時自動帶入，
 * 讓「找回對局」不必重新打字、名字也更容易與原座位完全一致。 */
const PROFILE_KEY = 'xiangqi-online-profile';
function readCookieJson(key) {
  try {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + key + '=([^;]*)'));
    if (m) return JSON.parse(decodeURIComponent(m[1]));
  } catch { /* ignore */ }
  return null;
}
let profile = { name: '', code: '' };
try { profile = { ...profile, ...(JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}')) }; } catch { /* ignore */ }
if (!profile.name || !profile.code) {
  const fromCookie = readCookieJson('xqprofile');
  if (fromCookie) profile = { name: profile.name || fromCookie.name || '', code: profile.code || fromCookie.code || '' };
}
function saveProfile() {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* ignore */ }
  try {
    document.cookie = 'xqprofile=' + encodeURIComponent(JSON.stringify(profile)) +
      '; max-age=2592000; path=/; SameSite=Lax';
  } catch { /* ignore */ }
}
function rememberMe(code) {
  profile.name = $('name').value.trim() || profile.name;
  if (code) profile.code = code;
  saveProfile();
}
let state = null;
let selected = null; // [r, c]
let createSide = 'r';
let pollTimer = null;

const $ = (id) => document.getElementById(id);

async function post(apiPath, body) {
  const res = await fetch(apiPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '伺服器錯誤');
  return data;
}

function saveSession() {
  if (session) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(session)); } catch { /* ignore */ }
    try {
      document.cookie = 'xqsession=' + encodeURIComponent(JSON.stringify(session)) +
        '; max-age=2592000; path=/; SameSite=Lax';
    } catch { /* ignore */ }
    // 把對局寫進網址：複製這個網址或加書籤，之後用它回來就能直接續局
    try {
      const u = new URL(location.href);
      u.searchParams.set('g', session.code);
      u.searchParams.set('t', session.token);
      history.replaceState(null, '', u);
    } catch { /* ignore */ }
  } else {
    try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
    try { document.cookie = 'xqsession=; max-age=0; path=/; SameSite=Lax'; } catch { /* ignore */ }
    try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ }
  }
}

function show(section) {
  ['lobby', 'waiting', 'game'].forEach((s) => $(s).classList.toggle('hidden', s !== section));
}

/* ---------- 大廳 ---------- */
$('side-r').onclick = () => { createSide = 'r'; $('side-r').classList.add('active'); $('side-b').classList.remove('active'); };
$('side-b').onclick = () => { createSide = 'b'; $('side-b').classList.add('active'); $('side-r').classList.remove('active'); };
$('join-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });

function lobbyError(msg) { $('lobby-error').textContent = msg || ''; }

$('btn-create').onclick = async () => {
  lobbyError('');
  try {
    const data = await post('/api/create', { name: $('name').value.trim(), side: createSide });
    session = { code: data.code, token: data.token, color: data.color };
    saveSession();
    rememberMe(data.code);
    startPolling();
  } catch (e) { lobbyError(e.message); }
};

$('btn-join').onclick = async () => {
  lobbyError('');
  const code = $('join-code').value.trim().toUpperCase();
  if (code.length !== 6) { lobbyError('請輸入 6 碼代碼。'); return; }
  try {
    const data = await post('/api/join', { name: $('name').value.trim(), code });
    session = { code: data.code, token: data.token, color: data.color };
    saveSession();
    rememberMe(data.code);
    startPolling();
  } catch (e) { lobbyError(e.message); }
};

$('resume-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });
$('btn-resume').onclick = async () => {
  lobbyError('');
  const code = $('resume-code').value.trim().toUpperCase();
  if (code.length !== 6) { lobbyError('請輸入 6 碼代碼。'); return; }
  try {
    const data = await post('/api/resume', { name: $('name').value.trim(), code });
    session = { code: data.code, token: data.token, color: data.color };
    saveSession();
    rememberMe(data.code);
    startPolling();
  } catch (e) { lobbyError(e.message); }
};

/* ---------- 聊天 ---------- */
let lastChatKey = '';
function renderChat() {
  const list = $('chat-list');
  if (!list || !state || !state.chat) return;
  const key = state.chat.length + ':' + (state.chat.length ? state.chat[state.chat.length - 1].ts : 0);
  if (key === lastChatKey) return;
  lastChatKey = key;
  list.innerHTML = '';
  state.chat.forEach((m) => {
    const div = document.createElement('div');
    div.className = 'chat-msg';
    const who = document.createElement('span');
    who.className = 'who ' + (m.color === 'r' ? 'r' : m.color === 'b' ? 'b' : 's');
    who.textContent = m.name + '：';
    div.appendChild(who);
    div.appendChild(document.createTextNode(m.text));
    list.appendChild(div);
  });
  list.scrollTop = list.scrollHeight;
}

async function sendChat() {
  const input = $('chat-input');
  const text = input.value.trim();
  if (!text || !session) return;
  input.value = '';
  try {
    state = await post('/api/chat', { code: session.code, token: session.token, text });
    lastChatKey = '';
    render();
  } catch (e) { $('game-error').textContent = e.message; }
}
$('btn-chat-send').onclick = sendChat;
$('chat-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });

/* ---------- 對局 ---------- */
function copyCode() {
  if (!session) return;
  if (navigator.clipboard) navigator.clipboard.writeText(session.code).catch(() => {});
}
$('btn-copy').onclick = copyCode;
$('btn-copy2').onclick = copyCode;

function leave() {
  session = null; state = null; selected = null; lastChatKey = '';
  saveSession();
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  show('lobby');
}
$('btn-leave').onclick = leave;
$('btn-leave-wait').onclick = leave;

$('btn-resign').onclick = async () => {
  if (!session || !confirm('確定要認輸嗎？')) return;
  try { state = await post('/api/resign', session); render(); }
  catch (e) { $('game-error').textContent = e.message; }
};
$('btn-draw').onclick = async () => {
  if (!session) return;
  try { state = await post('/api/draw', session); render(); }
  catch (e) { $('game-error').textContent = e.message; }
};
$('btn-rematch').onclick = async () => {
  if (!session) return;
  try {
    const data = await post('/api/rematch', session);
    session.code = data.code;
    saveSession();
    rememberMe(data.code);
    selected = null;
    await refresh();
  } catch (e) { $('game-error').textContent = e.message; }
};

async function refresh() {
  if (!session) return;
  try {
    const data = await post('/api/state', session);
    // 再來一局已由對方發起：自動切換到新局
    if (data.rematchCode && data.status === 'finished') {
      session.code = data.rematchCode;
      saveSession();
      rememberMe(session.code);
      selected = null;
      state = await post('/api/state', session);
    } else {
      state = data;
    }
    render();
  } catch (e) {
    // 對局不存在（伺服器重啟）→ 回大廳
    leave();
    lobbyError('對局已不存在（伺服器可能重啟），請重新建立或加入。');
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  refresh();
  pollTimer = setInterval(refresh, 2000);
}

const COLOR_NAME = { r: '紅方', b: '黑方' };
const END_TEXT = { checkmate: '絕殺', stalemate: '困斃', resign: '認輸', draw: '和棋' };

function render() {
  if (!state || !session) { show('lobby'); return; }
  if (state.status === 'waiting') {
    show('waiting');
    $('wait-code').textContent = state.code;
    $('wait-side').textContent = `你執${state.you === 'b' ? '黑' : '紅'} · 把代碼告訴對方，他加入後自動開始`;
    return;
  }
  show('game');
  $('game-code').textContent = state.code;
  const you = state.you;
  const youText = you === 'spectator' ? '觀戰中' : `你執${you === 'b' ? '黑' : '紅'}`;
  $('players-line').textContent =
    `紅方：${state.players.r || '（空）'}　黑方：${state.players.b || '（空）'}　${youText}` +
    (state.spectatorCount ? `　觀戰 ${state.spectatorCount} 人` : '');

  let status;
  if (state.status === 'finished') {
    status = state.winner === 'draw'
      ? `對局結束：和棋`
      : `對局結束：${COLOR_NAME[state.winner]}勝（${END_TEXT[state.endReason] || ''}）`;
  } else if (state.turn === you) {
    status = `輪到你走${state.inCheck ? '（被將軍！）' : ''}`;
  } else {
    status = you === 'spectator'
      ? `進行中：輪到${COLOR_NAME[state.turn]}${state.inCheck ? '（將軍）' : ''}`
      : `等待對方走棋…${state.inCheck ? '（對方被將軍）' : ''}`;
  }
  $('status-line').textContent = status;

  $('btn-rematch').classList.toggle('hidden', state.status !== 'finished' || you === 'spectator');
  $('btn-resign').disabled = you === 'spectator' || state.status !== 'playing';
  const drawBtn = $('btn-draw');
  drawBtn.disabled = you === 'spectator' || state.status !== 'playing';
  if (state.drawOfferBy && state.drawOfferBy !== you && you !== 'spectator') {
    drawBtn.textContent = '同意和棋';
    $('draw-note').textContent = '對方提出和棋，按「同意和棋」即和局。';
  } else if (state.drawOfferBy === you) {
    drawBtn.textContent = '已提和…';
    $('draw-note').textContent = '已提出和棋，等待對方同意。';
  } else {
    drawBtn.textContent = '提和';
    $('draw-note').textContent = '';
  }
  $('game-error').textContent = '';
  renderBoard();
  renderMoves();
  renderChat();
}

function displayBoard() {
  // 黑方視角自動翻轉
  if (state && state.you === 'b') {
    const b = [];
    for (let r = 9; r >= 0; r--) b.push(state.board[r].slice().reverse());
    return b;
  }
  return state.board;
}
function toReal(dr, dc) {
  if (state && state.you === 'b') return [9 - dr, 8 - dc];
  return [dr, dc];
}

function renderBoard() {
  const boardEl = $('board');
  boardEl.innerHTML = window.BoardSVG();
  const disp = displayBoard();
  const myTurn = state.status === 'playing' && state.turn === state.you;
  let legalTargets = [];
  if (selected && myTurn) {
    legalTargets = R.legalMovesFrom(state.board, selected[0], selected[1]);
  }
  const last = state.moves[state.moves.length - 1];
  for (let dr = 0; dr < 10; dr++) {
    for (let dc = 0; dc < 9; dc++) {
      const [r, c] = toReal(dr, dc);
      const cell = document.createElement('div');
      cell.className = 'cell';
      // 與 board.js 相同座標系：交點 x=40+100c / 880、y=40+100r / 980
      cell.style.left = ((40 + dc * 100) / 880 * 100) + '%';
      cell.style.top = ((40 + dr * 100) / 980 * 100) + '%';
      const p = disp[dr][dc];
      if (selected && selected[0] === r && selected[1] === c) cell.classList.add('selected');
      if (legalTargets.some((m) => m[0] === r && m[1] === c)) cell.classList.add('legal');
      if (last && ((last.to[0] === r && last.to[1] === c) || (last.from[0] === r && last.from[1] === c))) {
        cell.classList.add('lastmove');
      }
      if (p) {
        const el = document.createElement('div');
        el.className = 'piece ' + p.c;
        el.textContent = R.PIECE_NAMES[p.c][p.t];
        cell.appendChild(el);
      }
      cell.onclick = () => onCell(r, c);
      boardEl.appendChild(cell);
    }
  }
}

async function onCell(r, c) {
  if (!state || state.status !== 'playing') return;
  if (state.turn !== state.you) return; // 沒輪到 / 觀戰
  const p = state.board[r][c];
  if (selected) {
    const isTarget = R.legalMovesFrom(state.board, selected[0], selected[1])
      .some((m) => m[0] === r && m[1] === c);
    if (isTarget) {
      const from = selected;
      selected = null;
      try {
        state = await post('/api/move', { code: session.code, token: session.token, from, to: [r, c] });
        render();
      } catch (e) {
        $('game-error').textContent = e.message;
        render();
      }
      return;
    }
  }
  if (p && p.c === state.you) { selected = [r, c]; } else { selected = null; }
  renderBoard();
}

function renderMoves() {
  const ol = $('moves');
  ol.innerHTML = '';
  state.moves.forEach((m) => {
    const li = document.createElement('li');
    li.textContent = `${m.color === 'r' ? '紅' : '黑'}：${m.text}`;
    ol.appendChild(li);
  });
  ol.scrollTop = ol.scrollHeight;
}

/* ---------- 啟動 ---------- */
if (profile.name) $('name').value = profile.name;
if (profile.code) {
  $('join-code').value = profile.code;
  $('resume-code').value = profile.code;
  if (!session) {
    $('last-game-hint').textContent =
      `你上次的對局代碼是 ${profile.code}，已幫你填好。名字確認無誤後，按下方「找回對局」就能回到座位（伺服器休眠或重啟後舊局會消失，屆時請重新建立）。`;
    $('last-game-hint').classList.remove('hidden');
  }
}
if (session && session.code && session.token) {
  startPolling();
} else {
  show('lobby');
}
