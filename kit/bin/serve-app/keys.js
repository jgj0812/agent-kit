'use strict';
// 키 입력 나누기와 키 방식 따라가기. 칸 나누기 화면(mux.js)과 서버(sessions.js)가 쓴다.
//
// 바깥 터미널이 보내는 키는 세 모양 중 하나다:
//   보통(VT)     : 글자, ESC[A 같은 방향키
//   Win32 키 입력: ESC[Vk;Sc;Uc;Kd;Cs;Rc_  — ConPTY 가 ESC[?9001h 로 켜 달라고 한다 (누름·뗌이 따로 옴)
//   kitty 키보드 : ESC[코드;수식키u          — Claude Code 처럼 ESC[>1u 로 켜는 엔진 아래에서 (뗌은 :3)
// tokenize 는 입력을 키 하나씩 나눠 { raw(원래 글자), key(알아본 이름 또는 null), up(뗌), id(누름·뗌 짝) } 로 돌려준다.
// key 이름: 글자 그대로('z', '1', '\x1d'), 'up'·'down'·'left'·'right'·'pgup'·'pgdn'·'home'·'end'·'esc'·'paste', 수식키만 누름 = null
//   'mouse' = 마우스 (SGR 방식 ESC[<b;x;yM/m) → mouse: { b, x, y, release } (x·y 는 1부터)

const CSI_RE = /^\x1b\[([0-9;:?<>=]*)([ -\/]*)([@-~])/;
const W32_RE = /^\x1b\[([0-9;]*)_/;
const SS3_RE = /^\x1bO([@-~])/;
const MOUSE_RE = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/;
const ARROW = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
const TILDE = { 1: 'home', 4: 'end', 5: 'pgup', 6: 'pgdn', 7: 'home', 8: 'end' };
const VK = { 33: 'pgup', 34: 'pgdn', 35: 'end', 36: 'home', 37: 'left', 38: 'up', 39: 'right', 40: 'down', 27: 'esc', 9: '\t', 13: '\r' };
const MODIFIER_VK = new Set([16, 17, 18, 20, 91, 92, 93, 144, 145, 160, 161, 162, 163, 164, 165]);

// 두벌식 한글 자모를 같은 자리의 영문 키로 읽는다. AI공방 명령을 고를 때만 사용한다.
const HANGUL_SHORTCUTS = new Map([...'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ'].map((ch, i) => [ch.normalize('NFKC'), 'qwertyuiopasdfghjklzxcvbnm'[i]]));
const CONTROL_SHORTCUTS = new Set('hjklzxcwbdrgqufy');
function shortcutKey(t) {
  // Windows 한글 입력기가 글자를 조합 중이면 글자가 터미널까지 오지 않을 수 있다.
  // Ctrl 을 계속 누른 채 영문 단축키 자리를 눌러도 같은 명령으로 읽는다.
  const code = t.key?.length === 1 ? t.key.charCodeAt(0) : 0;
  if (code >= 1 && code <= 26) {
    const letter = String.fromCharCode(code + 96);
    if (CONTROL_SHORTCUTS.has(letter)) return t.shift ? letter.toUpperCase() : letter;
  }
  const letter = t.key && HANGUL_SHORTCUTS.get(t.key.normalize('NFKC'));
  return letter ? (t.shift ? letter.toUpperCase() : letter) : t.key;
}

function w32Token(raw, fields) {
  const f = fields.split(';');
  const vk = +f[0] || 0, uc = +f[2] || 0, down = (f[3] || '0') === '1', cs = +f[4] || 0;
  const id = 'w' + vk;
  if (!down) return { raw, key: null, up: true, id };
  let key = null;
  if (uc === 29 || (vk === 221 && (cs & 0x0c))) key = '\x1d';      // Ctrl+]
  else if (vk >= 65 && vk <= 90 && (cs & 0x0c) && !(cs & 0x03)) key = String.fromCharCode(vk - 64);
  else if (VK[vk] && !(vk === 9 && (cs & 0x10))) key = VK[vk];
  else if (MODIFIER_VK.has(vk)) key = null;
  else if (uc > 0) key = String.fromCharCode(uc);
  return { raw, key, up: false, id, shift: !!(cs & 0x10) };
}

function csiToken(raw, params, final) {
  if (final === 'u' && !/^[<>=?]/.test(params)) {        // kitty 키: 코드[:…];수식키[:이벤트]
    const [a, b = ''] = params.split(';');
    const cp = +a.split(':')[0] || 0;
    const [mods, ev] = b.split(':');
    const m = (+mods || 1) - 1;
    const id = 'k' + cp;
    if (ev === '3') return { raw, key: null, up: true, id };
    let key;
    if (m & 4) key = cp === 93 ? '\x1d' : cp >= 97 && cp <= 122 ? String.fromCharCode(cp - 96) : null;   // Ctrl+글자 → 제어 글자
    else if (cp === 27) key = 'esc';
    else if (cp === 9) key = '\t';
    else if (cp === 13) key = '\r';
    else if (cp >= 57441 && cp <= 57452) key = null;      // 수식키만
    else key = cp > 0 ? String.fromCodePoint(cp) : null;
    return { raw, key, up: false, id, shift: !!(m & 1) };
  }
  const p = params.split(';');
  const ev = (p[1] || '').split(':')[1];
  if (ev === '3') return { raw, key: null, up: true, id: 'c' + final + p[0] };
  if (ARROW[final]) return { raw, key: ARROW[final], up: false, id: 'c' + final };
  if (final === '~' && TILDE[p[0]]) return { raw, key: TILDE[p[0]], up: false, id: 'c~' + p[0] };
  if (final === 'Z') return { raw, key: 'backtab', up: false, id: 'cZ' };
  return { raw, key: null, up: false, id: 'c' + final };
}

// 입력 문자열 → 키 목록. 붙여넣기(ESC[200~ … ESC[201~)는 통째로 하나 (안의 Ctrl+] 를 명령으로 읽지 않게)
function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if (rest.startsWith('\x1b[200~')) {
      const end = rest.indexOf('\x1b[201~');
      const raw = end < 0 ? rest : rest.slice(0, end + 6);
      out.push({ raw, key: 'paste', up: false, id: 'paste' }); i += raw.length; continue;
    }
    if ((m = MOUSE_RE.exec(rest))) { out.push({ raw: m[0], key: 'mouse', up: false, id: 'mouse', mouse: { b: +m[1], x: +m[2], y: +m[3], release: m[4] === 'm' } }); i += m[0].length; continue; }
    if ((m = W32_RE.exec(rest))) { out.push(w32Token(m[0], m[1])); i += m[0].length; continue; }
    if ((m = CSI_RE.exec(rest))) { out.push(csiToken(m[0], m[1], m[3])); i += m[0].length; continue; }
    if ((m = SS3_RE.exec(rest))) { out.push({ raw: m[0], key: ARROW[m[1]] || null, up: false, id: 'o' + m[1] }); i += m[0].length; continue; }
    if (rest[0] === '\x1b') {
      if (rest.length === 1) { out.push({ raw: '\x1b', key: 'esc', up: false, id: 'esc' }); i += 1; continue; }
      const ch = String.fromCodePoint(rest.codePointAt(1));
      out.push({ raw: '\x1b' + ch, key: null, up: false, id: 'alt' }); i += 1 + ch.length; continue;   // Alt+글자
    }
    const ch = String.fromCodePoint(rest.codePointAt(0));
    out.push({ raw: ch, key: ch, up: false, id: 'ch' }); i += ch.length;
  }
  return out;
}

// 엔진이 켜고 끄는 키 방식을 따라간다: Win32 키 입력(ESC[?9001h/l), kitty 키보드 깃발 (ESC[>f u 넣기, ESC[<n u 빼기, ESC[=f;m u 바꾸기)
const MODE_RE = /\x1b\[\?9001([hl])|\x1b\[([<>=])(\d*)(?:;(\d*))?u/g;
function trackModes(st, text) {
  if (text.indexOf('\x1b[') < 0) return false;
  const before = st.win32 + ':' + st.kitty.join(',');
  MODE_RE.lastIndex = 0;
  let m;
  while ((m = MODE_RE.exec(text))) {
    if (m[1]) { st.win32 = m[1] === 'h'; continue; }
    const n = m[3] === '' ? null : +m[3];
    if (m[2] === '>') { st.kitty.push(n || 0); if (st.kitty.length > 16) st.kitty.shift(); }
    else if (m[2] === '<') st.kitty.splice(Math.max(0, st.kitty.length - (n || 1)));
    else {
      const cur = st.kitty.length ? st.kitty[st.kitty.length - 1] : 0, mode = +m[4] || 1, f = n || 0;
      const next = mode === 2 ? cur | f : mode === 3 ? cur & ~f : f;
      if (st.kitty.length) st.kitty[st.kitty.length - 1] = next; else st.kitty.push(next);
    }
  }
  return before !== st.win32 + ':' + st.kitty.join(',');
}
const newModes = (m) => ({ win32: !!(m && m.win32), kitty: m && Array.isArray(m.kitty) ? m.kitty.slice(-16).map((x) => +x || 0) : [] });
const kittyFlags = (st) => (st.kitty.length ? st.kitty[st.kitty.length - 1] : 0);

module.exports = { tokenize, shortcutKey, trackModes, newModes, kittyFlags };
