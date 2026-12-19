'use strict';
// 세션 화면 상태 — 서버가 세션마다 터미널 화면을 그대로 들고 있다 (xterm headless, MIT).
// 새로 붙는 화면(웹·터미널·나중의 앱·칸 나누기)은 지난 출력을 처음부터 다시 받는 대신 지금 화면 한 장(스냅숏)을 받는다.
//   - 크기가 다른 기기가 붙어도 덜 깨지고, 출력이 많았던 세션도 바로 열린다.
//   - 엔진이 보내는 질의(커서 위치 등)에는 답하지 않는다 — 붙은 화면(브라우저 xterm·터미널)이 답한다.
// 준비물(@xterm/headless·@xterm/addon-serialize)이 없으면 서버는 예전처럼 출력 기록(Ring)을 다시 보낸다 (sessions.js).
function screenFactory(mods, opts = {}) {
  const { Terminal, SerializeAddon, Unicode11Addon } = mods;
  const scrollback = opts.scrollback || 3000;
  const DEC_MODE_RE = /\x1b\[\?([0-9;]+)([hl])/g;
  return (cols, rows) => {
    const term = new Terminal({ cols: cols || 100, rows: rows || 30, scrollback, allowProposedApi: true });
    // 한글·이모지 폭을 요즘 터미널(Windows Terminal 등)과 같게
    if (Unicode11Addon) { try { term.loadAddon(new Unicode11Addon()); term.unicode.activeVersion = '11'; } catch (_) {} }
    const ser = new SerializeAddon(); term.loadAddon(ser);
    let sgrMouse = false;
    return {
      write(d) {
        if (typeof d === 'string' && d.indexOf('\x1b[?') >= 0) {
          DEC_MODE_RE.lastIndex = 0;
          let m;
          while ((m = DEC_MODE_RE.exec(d))) {
            if (m[1].split(';').includes('1006')) sgrMouse = m[2] === 'h';
          }
        }
        term.write(d);
      },
      resize(c, r) { try { term.resize(c, r); } catch (_) {} },
      bracketedPaste() { return !!term.modes.bracketedPasteMode; },
      applicationCursorKeys() { return !!term.modes.applicationCursorKeysMode; },
      // 지금까지 쓴 출력을 모두 반영한 화면 한 장. 요청한 뒤에 쓴 출력은 들어가지 않는다 (xterm 은 쓴 순서대로 처리)
      // SerializeAddon 이 SGR 마우스 확장(?1006h)을 빠뜨리므로, 마우스 추적 중이면 함께 복원해 새로고침 후에도 휠이 동작하게 한다.
      snapshot(cb) {
        term.write('', () => {
          let s = ''; try { s = ser.serialize({ scrollback }); } catch (_) {}
          if (sgrMouse && term.modes.mouseTrackingMode !== 'none' && !s.includes('\x1b[?1006h')) s += '\x1b[?1006h';
          cb(s);
        });
      },
      // 스크롤 기록은 제외하고 지금 화면에 있는 줄만 읽는다. 출력을 모두 처리한 뒤 읽어야 재그리기가 반영된다.
      visibleLines(cb) {
        term.write('', () => {
          const lines = [];
          try {
            const buf = term.buffer.active;
            for (let row = 0; row < term.rows; row++) {
              const line = buf.getLine(buf.baseY + row);
              lines.push(line ? line.translateToString(true) : '');
            }
          } catch (_) {}
          cb(lines);
        });
      },
      // 닫힌 작업자 기록 저장용: 스크롤백 포함 전체 텍스트를 동기 추출한다.
      plainText() {
        const lines = [];
        try {
          const buf = term.buffer.active;
          for (let i = 0; i < buf.length; i++) {
            const line = buf.getLine(i);
            lines.push(line ? line.translateToString(true) : '');
          }
        } catch (_) {}
        while (lines.length && !lines.at(-1).trim()) lines.pop();
        return lines.join('\n');
      },
      dispose() { try { term.dispose(); } catch (_) {} },
    };
  };
}

// 준비물 폴더에서 불러오기. 없으면 null (이유는 why 로)
function loadScreen(req, opts) {
  try {
    const { Terminal } = req('@xterm/headless');
    const { SerializeAddon } = req('@xterm/addon-serialize');
    let Unicode11Addon = null; try { ({ Unicode11Addon } = req('@xterm/addon-unicode11')); } catch (_) {}
    return { make: screenFactory({ Terminal, SerializeAddon, Unicode11Addon }, opts), why: null };
  } catch (e) { return { make: null, why: String(e.message || e).split('\n')[0] }; }
}

module.exports = { screenFactory, loadScreen };
