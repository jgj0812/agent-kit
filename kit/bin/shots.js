#!/usr/bin/env node
// 매뉴얼 스크린샷 자동 캡처. shots.sh 가 앱을 띄운 뒤 부른다 (직접 부르지 않아도 된다).
//   node shots.js --manifest docs/manual/shots.yml --out-root docs/manual [--only id,id] [--screens S-03,L-05] [--missing] [--app 이름]
// 환경 변수(shots.sh 가 넘김): SHOT_DRIVER, SHOT_URL, SHOT_MOCK, SHOT_VIEWPORT, SHOT_BROWSER, SHOT_TIMEOUT
// 캡처 방식(driver):
//   web      웹 앱: Playwright 로 주소를 열고 steps 를 실행한 뒤 캡처
//   webview  Tauri·Electron 같은 웹 기술 데스크톱 앱: 프론트엔드를 브라우저로 열고, SHOT_MOCK(js) 로 데스크톱 기능을 가짜로 채움
//   terminal CLI: run 명령의 출력을 SVG 로 그림
//   window   네이티브 데스크톱 앱: 실행해서 창을 캡처 (Windows: PrintWindow, macOS: screencapture)
//   android  에뮬레이터·기기: adb 로 실행·탭·캡처
//   ios      시뮬레이터: xcrun simctl 로 실행·캡처
// 목록 형식은 kit/templates/project/docs/manual/shots.yml 의 설명을 본다.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawn, spawnSync } = require('child_process');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const MANIFEST = opt('--manifest', 'docs/manual/shots.yml');
const OUT_ROOT = opt('--out-root', path.dirname(MANIFEST));
const ONLY = (opt('--only', '') || '').split(',').filter(Boolean);
const SCREENS = (opt('--screens', '') || '').split(',').filter(Boolean);
const APP = opt('--app', '');
const MISSING = has('--missing');
const DRIVER = process.env.SHOT_DRIVER || 'web';
const BASE = (process.env.SHOT_URL || '').replace(/\/$/, '');
const TIMEOUT = Number(process.env.SHOT_TIMEOUT || 20000);
const [VW, VH] = (process.env.SHOT_VIEWPORT || '1280x800').split('x').map(Number);

// ---- 작은 YAML 읽기 (목록 형식에 필요한 만큼만: 맵, 목록, 인라인 [a, b], 따옴표 문자열, 주석) -----------------
function parseYaml(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n').map((raw) => {
    let s = raw, q = null, esc = false, out = '';
    for (let i = 0; i < s.length; i++) { const c = s[i];
      if (q) {
        out += c;
        if (q === '"') { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = null; }
        else if (c === "'") { if (s[i + 1] === "'") { out += s[++i]; } else q = null; }
        continue;
      }
      if (c === '"' || c === "'") { q = c; out += c; continue; }
      if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) break;
      out += c; }
    return out.replace(/\s+$/, '');
  }).filter((l) => l.trim() !== '' && l.trim() !== '---');
  const indentOf = (l) => l.match(/^ */)[0].length;
  const scalar = (v) => {
    v = v.trim();
    if (v === '') return null;
    if (/^".*"$/.test(v)) {   // YAML 큰따옴표: \e \xNN \0NN(8진) 도 받는다
      const m = { n: '\n', t: '\t', r: '\r', e: '\x1b', '"': '"', '\\': '\\', '/': '/', '0': '\0' };
      return v.slice(1, -1).replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|0[0-7]{1,3}|.)/g, (_, c) =>
        c[0] === 'x' || c[0] === 'u' ? String.fromCharCode(parseInt(c.slice(1), 16)) : c.length > 1 && c[0] === '0' ? String.fromCharCode(parseInt(c, 8)) : (m[c] ?? c)); }
    if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
    if (v.startsWith('[') && v.endsWith(']')) return splitTop(v.slice(1, -1)).map(scalar);
    if (v.startsWith('{') && v.endsWith('}')) { const o = {}; for (const p of splitTop(v.slice(1, -1))) { const k = p.indexOf(':'); o[p.slice(0, k).trim()] = scalar(p.slice(k + 1)); } return o; }
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v === 'true' || v === 'false') return v === 'true';
    return v;
  };
  function splitTop(s) { const out = []; let d = 0, q = null, cur = '';
    for (const c of s) { if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if ('[{'.includes(c)) d++; if (']}'.includes(c)) d--;
      if (c === ',' && d === 0) { out.push(cur); cur = ''; continue; } cur += c; }
    if (cur.trim()) out.push(cur); return out.map((x) => x.trim()); }
  let i = 0;
  function block(ind) {
    if (i >= lines.length) return null;
    if (lines[i].trim().startsWith('- ')) { const arr = [];
      while (i < lines.length && indentOf(lines[i]) === ind && lines[i].trim().startsWith('- ')) {
        const rest = lines[i].trim().slice(2); const itemInd = ind + 2;
        if (/^[^"'\[{][^:]*:(\s|$)/.test(rest)) { lines[i] = ' '.repeat(itemInd) + rest; arr.push(map(itemInd)); }
        else { i++; arr.push(scalar(rest)); } }
      return arr; }
    return map(ind);
  }
  function map(ind) { const o = {};
    while (i < lines.length && indentOf(lines[i]) === ind && !lines[i].trim().startsWith('- ')) {
      const l = lines[i].trim(); const k = l.indexOf(':');
      if (k < 0) { i++; continue; }
      const key = l.slice(0, k).trim(); const v = l.slice(k + 1); i++;
      if (v.trim() === '') { o[key] = i < lines.length && indentOf(lines[i]) > ind ? block(indentOf(lines[i])) : (i < lines.length && indentOf(lines[i]) === ind && lines[i].trim().startsWith('- ') ? block(ind) : null); }
      else o[key] = scalar(v); }
    return o; }
  return block(indentOf(lines[0] || ''));
}

// ---- 공통 --------------------------------------------------------------------------------------
const report = [];
const note = (shot, status, msg) => { report.push({ id: shot.id, file: shot.file, status, msg: msg || '' }); console.log(`${status === 'ok' ? '✔' : status === 'warn' ? '⚠' : status === 'skip' ? '·' : '✖'} ${shot.id} → ${shot.file}${msg ? ' — ' + msg : ''}`); };
const outPath = (shot) => {
  const p = path.resolve(OUT_ROOT, shot.file);
  if (DRIVER === 'terminal' && !/\.svg$/i.test(p)) return p.replace(/\.[a-z]+$/i, '') + '.svg';
  return p;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = (s) => (Array.isArray(s) ? s : s ? [s] : []).map((x) => (typeof x === 'string' ? { [x]: true } : x));

function loadPlaywright() {
  const tries = [path.join(process.cwd(), 'package.json'), path.join(process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit'), 'cache', 'shots', 'package.json')];
  for (const t of tries) { try { return require(require('module').createRequire(t).resolve('playwright')); } catch (_) {} }
  try { return require('playwright'); } catch (_) {}
  return null;
}
async function launchBrowser(pw) {
  // 브라우저를 따로 내려받지 않아도 되게, 설치된 Edge·Chrome 을 먼저 쓴다
  const order = process.env.SHOT_BROWSER ? [process.env.SHOT_BROWSER] : process.platform === 'win32' ? ['msedge', 'chrome', 'chromium'] : ['chromium', 'chrome', 'msedge'];
  let last;
  for (const ch of order) {
    try { return await pw.chromium.launch(ch === 'chromium' ? { headless: true } : { headless: true, channel: ch }); } catch (e) { last = e; }
  }
  throw new Error(`브라우저를 띄우지 못했습니다 (${order.join(', ')}): ${String(last && last.message).split('\n')[0]}`);
}
// 대상 고르기: "#id", ".class", "[attr]", "css=button.primary" 은 CSS 선택자, 그 밖의 글은 화면에 보이는 글자로 찾는다
const loc = (page, t) => { t = String(t);
  if (t.startsWith('css=')) return page.locator(t.slice(4)).first();
  if (/^[#.\[]/.test(t)) return page.locator(t).first();
  // 보이는 것 중에서 고른다 (같은 글자가 숨겨진 대화상자 안에도 있을 수 있어서). 버튼·링크 이름이 정확히 같으면 그것을 먼저
  const vis = (l) => (typeof l.filter === 'function' ? l.filter({ visible: true }) : l);
  return vis(page.getByRole('button', { name: t, exact: true }))
    .or(vis(page.getByRole('link', { name: t, exact: true })))
    .or(vis(page.getByText(t, { exact: false }))).first(); };

async function runSteps(page, list, shot) {
  for (const st of steps(list)) {
    const [k, v] = Object.entries(st)[0];
    switch (k) {
      case 'goto': { const r = await page.goto(BASE + String(v), { waitUntil: 'networkidle', timeout: TIMEOUT }).catch(async () => page.goto(BASE + String(v), { timeout: TIMEOUT }));
        if (r && r.status() >= 400) throw new Error(`${v} 응답 ${r.status()}`); break; }
      case 'click': await loc(page, v).click({ timeout: TIMEOUT }); break;
      case 'dblclick': await loc(page, v).dblclick({ timeout: TIMEOUT }); break;
      case 'hover': await loc(page, v).hover({ timeout: TIMEOUT }); break;
      case 'fill': { const [sel, val] = v; await loc(page, sel).fill(String(val), { timeout: TIMEOUT }); break; }
      case 'select': { const [sel, val] = v; await loc(page, sel).selectOption(String(val), { timeout: TIMEOUT }); break; }
      case 'press': await page.keyboard.press(String(v)); break;
      case 'scroll': await loc(page, v).scrollIntoViewIfNeeded({ timeout: TIMEOUT }); break;
      case 'wait': if (typeof v === 'number') await sleep(v); else await loc(page, v).waitFor({ state: 'visible', timeout: TIMEOUT }); break;
      case 'wait_hidden': await loc(page, v).waitFor({ state: 'hidden', timeout: TIMEOUT }); break;
      case 'viewport': { const [w, h] = String(v).split('x').map(Number); await page.setViewportSize({ width: w, height: h }); break; }
      default: throw new Error(`모르는 단계: ${k}`);
    }
  }
}

async function browserDriver(list, setup) {
  const pw = loadPlaywright();
  if (!pw) throw new Error('Playwright 가 없습니다 — /shots setup 으로 설치하세요 (bash ~/.agent-kit/bin/shots.sh install)');
  if (!BASE) throw new Error('SHOT_URL 이 비어 있습니다 (.agents/project.conf)');
  const browser = await launchBrowser(pw);
  try {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: Number(process.env.SHOT_SCALE || 1), locale: process.env.SHOT_LOCALE || 'ko-KR', colorScheme: process.env.SHOT_COLOR_SCHEME || 'no-preference' });
    if (DRIVER === 'webview') {
      const mock = process.env.SHOT_MOCK;
      if (mock && fs.existsSync(mock)) await ctx.addInitScript({ path: path.resolve(mock) });
      else console.log(`⚠ webview 인데 가짜 응답 스크립트(SHOT_MOCK)가 없습니다${mock ? ': ' + mock : ''} — 데스크톱 기능을 부르는 화면은 오류가 날 수 있습니다`);
    }
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).split('\n')[0]));
    if (setup && steps(setup).length) { try { await runSteps(page, setup); } catch (e) { throw new Error(`setup 실패: ${e.message.split('\n')[0]}`); } }
    for (const shot of list) {
      errors.length = 0;
      try {
        await page.setViewportSize({ width: shot.viewport ? Number(String(shot.viewport).split('x')[0]) : VW, height: shot.viewport ? Number(String(shot.viewport).split('x')[1]) : VH });
        if (shot.target) await runSteps(page, [{ goto: shot.target }]);
        await runSteps(page, shot.steps, shot);
        await sleep(Number(shot.settle || 300));
        const file = outPath(shot); fs.mkdirSync(path.dirname(file), { recursive: true });
        const mask = (shot.mask || []).map((m) => page.locator(m));
        const o = { path: file, fullPage: !!shot.full_page, mask, maskColor: '#7f7f7f', animations: 'disabled' };
        if (shot.element) await loc(page, shot.element).screenshot(o); else await page.screenshot(o);
        // 빈 화면·오류 화면 확인
        const text = (await page.evaluate(() => document.body ? document.body.innerText : '')).trim();
        const errText = /(application error|internal server error|unhandled runtime error|something went wrong|404|not found|오류가 발생)/i.exec(text.slice(0, 2000));
        if (text.length < 5) note(shot, 'warn', '화면에 글자가 거의 없음 (빈 화면?)');
        else if (/\uFFFD|[\u00EA-\u00ED][\u0080-\u00BF]/.test(text)) note(shot, 'warn', '글자가 깨져 보임 (페이지의 <meta charset="utf-8"> 확인)');
        else if (errText) note(shot, 'warn', `오류 화면일 수 있음: "${errText[0]}"`);
        else if (errors.length) note(shot, 'warn', `페이지 스크립트 오류 ${errors.length}개: ${errors[0]}`);
        else note(shot, 'ok');
      } catch (e) { note(shot, 'fail', String(e.message).split('\n')[0]); }
    }
  } finally { await browser.close(); }
}

// ---- terminal: 명령 출력 → SVG ------------------------------------------------------------------
const ANSI = { 30: '#2e3436', 31: '#cc0000', 32: '#4e9a06', 33: '#c4a000', 34: '#3465a4', 35: '#75507b', 36: '#06989a', 37: '#d3d7cf', 90: '#555753', 91: '#ef2929', 92: '#8ae234', 93: '#fce94f', 94: '#729fcf', 95: '#ad7fa8', 96: '#34e2e2', 97: '#eeeeec' };
function terminalSvg(cmd, out) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // SGR(\x1b[...m) 외의 ESC 시퀀스·XML 1.0 금지 제어 문자 제거
  const cleanCtrl = (s) => s.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[A-LN-Za-ln-z]/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1a\x1c-\x1f\x7f]/g, '');
  const shown = cleanCtrl(String(cmd)).replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0];
  const rows = [`$ ${shown.length > 90 ? shown.slice(0, 89) + '…' : shown}`, ...cleanCtrl(out).replace(/\r/g, '').split('\n')].slice(0, 200);
  const w = Math.min(160, Math.max(40, ...rows.map((r) => r.replace(/\x1b\[[0-9;]*m/g, '').length))) * 8.4 + 32;
  const body = rows.map((r, n) => {
    let color = n === 0 ? '#8ae234' : '#eeeeec', bold = false, spans = '';
    for (const part of r.split(/(\x1b\[[0-9;]*m)/)) {
      const m = /^\x1b\[([0-9;]*)m$/.exec(part);
      if (m) { for (const c of (m[1] || '0').split(';').map(Number)) { if (c === 0) { color = '#eeeeec'; bold = false; } else if (c === 1) bold = true; else if (ANSI[c]) color = ANSI[c]; } continue; }
      const txt = part.replace(/\x1b/g, '');
      if (txt) spans += `<tspan fill="${color}"${bold ? ' font-weight="bold"' : ''}>${esc(txt)}</tspan>`;
    }
    return `<text x="16" y="${34 + n * 18}" xml:space="preserve">${spans}</text>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${rows.length * 18 + 36}" font-family="Consolas, 'D2Coding', 'Courier New', monospace" font-size="14">
<rect width="100%" height="100%" rx="8" fill="#1e1e1e"/>
${body}
</svg>\n`;
}
function terminalDriver(list) {
  for (const shot of list) {
    try {
      const cmd = shot.run || shot.target; if (!cmd) throw new Error('run 이 없음');
      const r = spawnSync(require('./gitbash')(), ['-c', cmd], { windowsHide: true, encoding: 'utf8', timeout: TIMEOUT, env: { ...process.env, FORCE_COLOR: '1', CLICOLOR_FORCE: '1', COLUMNS: '100' } });
      const out = (r.stdout || '') + (r.stderr || '');
      let file = outPath(shot); if (!/\.svg$/i.test(file)) { file = file.replace(/\.[a-z]+$/i, '') + '.svg'; shot.file = shot.file.replace(/\.[a-z]+$/i, '') + '.svg'; }
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, terminalSvg(shot.show || cmd, out));
      note(shot, r.status === 0 || shot.expect_fail ? 'ok' : 'warn', r.status === 0 ? '' : `명령 종료 코드 ${r.status}`);
    } catch (e) { note(shot, 'fail', e.message); }
  }
}

// ---- window: 네이티브 창 캡처 -------------------------------------------------------------------
async function windowDriver(list) {
  for (const shot of list) {
    const file = outPath(shot); fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      if (process.platform === 'win32') {
        const ps = `
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
 public struct RECT { public int L, T, R, B; } }
'@
$title = $env:SHOT_WIN_TITLE; $proc = $env:SHOT_WIN_PROC
$deadline = (Get-Date).AddSeconds([int]$env:SHOT_WIN_WAIT)
do { $p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ((-not $proc) -or $_.ProcessName -like $proc) -and ((-not $title) -or $_.MainWindowTitle -like "*$title*") } | Select-Object -First 1; if (-not $p) { Start-Sleep -Milliseconds 500 } } while (-not $p -and (Get-Date) -lt $deadline)
if (-not $p) { Write-Error "창을 찾지 못함"; exit 3 }
Start-Sleep -Milliseconds ([int]$env:SHOT_WIN_SETTLE)
$r = New-Object W+RECT; [W]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
$bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T); $g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc(); [W]::PrintWindow($p.MainWindowHandle, $dc, 2) | Out-Null; $g.ReleaseHdc($dc)
$bmp.Save($env:SHOT_FILE, [System.Drawing.Imaging.ImageFormat]::Png)`;
        execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, env: { ...process.env, SHOT_FILE: file, SHOT_WIN_TITLE: shot.window_title || '', SHOT_WIN_PROC: shot.process || '', SHOT_WIN_WAIT: String(shot.wait || 20), SHOT_WIN_SETTLE: String(shot.settle || 1500) }, stdio: ['ignore', 'pipe', 'pipe'] });
      } else if (process.platform === 'darwin') {
        await sleep(Number(shot.settle || 1500));
        execFileSync('screencapture', ['-x', '-o', file], { windowsHide: true });
      } else throw new Error('window 방식은 Windows·macOS 만 지원');
      note(shot, fs.existsSync(file) ? 'ok' : 'fail', shot.steps ? 'window 방식은 steps(클릭 등)를 지원하지 않아 첫 화면만 찍음' : '');
    } catch (e) { note(shot, 'fail', String(e.stderr || e.message).split('\n')[0]); }
  }
}

// ---- android / ios -----------------------------------------------------------------------------
async function mobileDriver(list, kind) {
  const runBin = (bin, args) => execFileSync(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: TIMEOUT }).toString();
  const shEsc = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  for (const shot of list) {
    const file = outPath(shot); fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      for (const st of steps(shot.steps)) { const [k, v] = Object.entries(st)[0];
        if (kind === 'android') {
          if (k === 'launch') runBin('adb', ['shell', 'am', 'start', '-n', shEsc(v)]);
          else if (k === 'deeplink') runBin('adb', ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', shEsc(v)]);
          else if (k === 'tap') { const xy = String(v).split(/[,\s]+/).filter(Boolean); runBin('adb', ['shell', 'input', 'tap', ...xy]); }
          else if (k === 'text') runBin('adb', ['shell', 'input', 'text', shEsc(String(v).replace(/ /g, '%s'))]);
          else if (k === 'key') runBin('adb', ['shell', 'input', 'keyevent', String(v)]);
          else if (k === 'wait') await sleep(Number(v));
          else throw new Error(`android 에서 모르는 단계: ${k}`);
        } else {
          if (k === 'launch') runBin('xcrun', ['simctl', 'launch', 'booted', String(v)]);
          else if (k === 'deeplink') runBin('xcrun', ['simctl', 'openurl', 'booted', String(v)]);
          else if (k === 'wait') await sleep(Number(v));
          else throw new Error(`ios 에서 모르는 단계: ${k} (launch, deeplink, wait 만)`);
        } }
      await sleep(Number(shot.settle || 1000));
      if (kind === 'android') fs.writeFileSync(file, execFileSync('adb', ['exec-out', 'screencap', '-p'], { windowsHide: true, maxBuffer: 64 << 20 }));
      else runBin('xcrun', ['simctl', 'io', 'booted', 'screenshot', file]);
      note(shot, 'ok');
    } catch (e) { note(shot, 'fail', String(e.stderr || e.message).split('\n')[0]); }
  }
}

(async () => {
  if (!fs.existsSync(MANIFEST)) { console.error(`캡처 목록이 없습니다: ${MANIFEST}`); process.exit(2); }
  let doc; try { doc = parseYaml(fs.readFileSync(MANIFEST, 'utf8')); } catch (e) { console.error(`캡처 목록을 읽지 못함 (${MANIFEST}): ${e.message}`); process.exit(2); }
  if (has('--dump')) { console.log(JSON.stringify(doc, null, 2)); return; }
  const all = Array.isArray(doc) ? doc : (doc && doc.shots) || [];
  const setup = Array.isArray(doc) ? null : doc && doc.setup;
  let list = all.filter((s) => s && s.id && s.file);
  // app 이 없는 항목은 첫 번째 앱(SHOT_APPS 의 맨 앞, 또는 default) 몫
  const FIRST = opt('--first-app', 'default');
  if (APP) list = list.filter((s) => (s.app || FIRST) === APP);
  if (ONLY.length) list = list.filter((s) => ONLY.includes(s.id));
  if (SCREENS.length) list = list.filter((s) => SCREENS.includes(String(s.screen || '')));
  if (MISSING) list = list.filter((s) => !fs.existsSync(outPath(s)));
  if (has('--count')) { console.log(list.length); return; }
  if (!list.length) { console.log('찍을 것 없음'); return; }
  console.log(`캡처 ${list.length}개 (방식: ${DRIVER}${BASE && /^web/.test(DRIVER) ? ', ' + BASE : ''})`);
  try {
    if (DRIVER === 'web' || DRIVER === 'webview') await browserDriver(list, setup);
    else if (DRIVER === 'terminal') terminalDriver(list);
    else if (DRIVER === 'window') await windowDriver(list);
    else if (DRIVER === 'android' || DRIVER === 'ios') await mobileDriver(list, DRIVER);
    else throw new Error(`모르는 방식: ${DRIVER}`);
  } catch (e) { console.error(`✖ ${e.message}`); for (const s of list) if (!report.find((r) => r.id === s.id)) note(s, 'fail', '실행 전 실패'); }
  const rep = opt('--report', '');
  if (rep) fs.writeFileSync(rep, JSON.stringify(report, null, 2));
  const fails = report.filter((r) => r.status === 'fail').length, warns = report.filter((r) => r.status === 'warn').length;
  console.log(`결과: 성공 ${report.filter((r) => r.status === 'ok').length}, 확인 필요 ${warns}, 실패 ${fails}`);
  process.exit(fails ? 1 : warns ? 10 : 0);
})();
