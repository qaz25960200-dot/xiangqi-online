'use strict';
/* 棋盤線條：以 SVG 畫出交點式棋盤（橫直線、九宮斜線、楚河漢界、炮兵位置記號）。
 * 座標系 viewBox 880x980，交點 x=40+100*c（c=0..8）、y=40+100*r（r=0..9）。
 * app.js 的棋子定位使用同一組座標換算，兩邊必須一致。
 */
window.BoardSVG = function boardSVG() {
  const X = (c) => 40 + c * 100;
  const Y = (r) => 40 + r * 100;
  const stroke = '#6a4a26';
  let s = '';
  // 橫線（10 條，全寬）
  for (let r = 0; r < 10; r++) {
    s += `<line x1="${X(0)}" y1="${Y(r)}" x2="${X(8)}" y2="${Y(r)}"/>`;
  }
  // 直線：兩側邊線全高，中間 7 條在河界斷開
  for (let c = 0; c < 9; c++) {
    if (c === 0 || c === 8) {
      s += `<line x1="${X(c)}" y1="${Y(0)}" x2="${X(c)}" y2="${Y(9)}"/>`;
    } else {
      s += `<line x1="${X(c)}" y1="${Y(0)}" x2="${X(c)}" y2="${Y(4)}"/>`;
      s += `<line x1="${X(c)}" y1="${Y(5)}" x2="${X(c)}" y2="${Y(9)}"/>`;
    }
  }
  // 九宮斜線
  s += `<line x1="${X(3)}" y1="${Y(0)}" x2="${X(5)}" y2="${Y(2)}"/>`;
  s += `<line x1="${X(5)}" y1="${Y(0)}" x2="${X(3)}" y2="${Y(2)}"/>`;
  s += `<line x1="${X(3)}" y1="${Y(7)}" x2="${X(5)}" y2="${Y(9)}"/>`;
  s += `<line x1="${X(5)}" y1="${Y(7)}" x2="${X(3)}" y2="${Y(9)}"/>`;
  // 炮、兵（卒）位置記號：交點四角的小括號，靠邊的只畫內側
  const marks = [[2, 1], [2, 7], [7, 1], [7, 7],
    [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
    [6, 0], [6, 2], [6, 4], [6, 6], [6, 8]];
  let paths = '';
  for (const [r, c] of marks) {
    const x = X(c), y = Y(r), g = 7, len = 20;
    for (const sx of [-1, 1]) {
      if (c === 0 && sx < 0) continue;
      if (c === 8 && sx > 0) continue;
      for (const sy of [-1, 1]) {
        paths += `M${x + sx * g} ${y + sy * (g + len)}L${x + sx * g} ${y + sy * g}L${x + sx * (g + len)} ${y + sy * g}`;
      }
    }
  }
  s += `<path d="${paths}" fill="none"/>`;
  // 外框（較粗）
  s += `<rect x="${X(0)}" y="${Y(0)}" width="800" height="900" fill="none" stroke-width="7"/>`;
  // 楚河漢界
  const fontFam = `font-family="PingFang TC, Microsoft JhengHei, Noto Sans CJK TC, sans-serif"`;
  s += `<text x="240" y="${Y(4) + 62}" text-anchor="middle" font-size="58" letter-spacing="18" fill="${stroke}" stroke="none" font-weight="bold" ${fontFam}>楚河</text>`;
  s += `<text x="640" y="${Y(4) + 62}" text-anchor="middle" font-size="58" letter-spacing="18" fill="${stroke}" stroke="none" font-weight="bold" ${fontFam}>漢界</text>`;
  return `<svg viewBox="0 0 880 980" xmlns="http://www.w3.org/2000/svg" ` +
    `stroke="${stroke}" stroke-width="3">${s}</svg>`;
};
