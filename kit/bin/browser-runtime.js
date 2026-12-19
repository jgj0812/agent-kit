'use strict';
const fs=require('fs'), path=require('path'), os=require('os');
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = (s) => (Array.isArray(s) ? s : s ? [s] : []).map((x) => (typeof x === 'string' ? { [x]: true } : x));

function loadPlaywright() {
  const tries = [path.join(process.cwd(), 'package.json'), path.join(process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang'), 'cache', 'shots', 'package.json')];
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
      case 'goto': { const r = shot?.diagnostic
          ? await page.goto(BASE + String(v), {waitUntil:'load',timeout:TIMEOUT})
          : await page.goto(BASE + String(v), { waitUntil: 'networkidle', timeout: TIMEOUT }).catch(async () => page.goto(BASE + String(v), { timeout: TIMEOUT }));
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

async function openContext(browser,options={}) {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: Number(process.env.SHOT_SCALE || 1), locale: process.env.SHOT_LOCALE || 'ko-KR', ...options, colorScheme: process.env.SHOT_COLOR_SCHEME || 'no-preference' });
    if (DRIVER === 'webview') {
      const mock = process.env.SHOT_MOCK;
      if (mock && fs.existsSync(mock)) await ctx.addInitScript({ path: path.resolve(mock) });
      else console.log(`⚠ webview 인데 가짜 응답 스크립트(SHOT_MOCK)가 없습니다${mock ? ': ' + mock : ''} — 데스크톱 기능을 부르는 화면은 오류가 날 수 있습니다`);
    }
    return ctx;
}
module.exports={parseYaml,loadPlaywright,launchBrowser,openContext,loc,runSteps,steps,sleep,BASE,DRIVER,TIMEOUT,VW,VH};
