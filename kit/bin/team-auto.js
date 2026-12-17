// team.sh 가 읽은 현재 배정과 실행 파일 탐색 결과로 추천한다.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const engines = ['claude', 'codex', 'agy', 'copilot'];
const roles = {
  TEST_WRITER: '테스트', IMPLEMENTER: '구현', REVIEWER: '리뷰', DOC_WRITER: '문서',
  DESIGN_REVIEWER: '설계 검토', SPEC_READER: '스펙 확인', SIMPLIFIER: '정리', GITHUB: 'GitHub'
};
function read(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}

function health(root, engine, warn, now = Date.now()) {
  const cache = path.join(root, 'cache', engine);
  const recent = t => t > now - 3600000 && t <= now;
  if (recent(Number(read(cache + '-auth-failed')))) return '최근 인증 실패';
  let data;
  try { data = JSON.parse(read(cache + '-usage.json')); } catch { return '설치됨'; }
  if (!recent(data.asOf || data.saved_ms)) return '설치됨';
  const windows = engine === 'claude' ? [data.five_hour, data.seven_day] : data.windows;
  if (!Array.isArray(windows)) return '설치됨';
  const high = windows.some(w => {
    if (!w) return false;
    const t = Number(w.resetsAt || w.resets_at);
    return Number(w.used ?? w.used_percentage) >= warn && (!t || (t < 1e12 ? t * 1000 : t) > now);
  });
  return high ? '사용량 주의' : '설치됨';
}

// 사용량 기록의 창(5시간·주간·월간)을 한 모양으로 읽는다.
function windows(root, engine) {
  let data;
  try { data = JSON.parse(read(path.join(root, 'cache', engine + '-usage.json'))); } catch { return []; }
  if (!data || typeof data !== 'object') return [];
  const list = engine === 'claude' ? [['5시간', data.five_hour], ['주간', data.seven_day]]
    : Array.isArray(data.windows) ? data.windows.map(w => [w && (w.label || w.kind), w]) : [];
  return list.filter(([label, w]) => label && w).map(([label, w]) => {
    const t = Number(w.resetsAt || w.resets_at);
    return {label, used: Number(w.used ?? w.used_percentage), resets: t ? (t < 1e12 ? t * 1000 : t) : 0,
      asOf: Number(data.asOf || data.saved_ms) || 0};
  });
}

// 배정된 엔진 중 한도 기준을 넘은 창: '엔진 창이름' → 그 창이 초기화되는 시각.
function alerts(root, assigned, warn, now = Date.now()) {
  const out = {};
  for (const e of assigned) for (const w of windows(root, e)) {
    if (!(w.used >= warn)) continue;
    if (w.resets > now) out[e + ' ' + w.label] = w.resets;
    else if (!w.resets && w.asOf > now - 3600000 && w.asOf <= now) out[e + ' ' + w.label] = now + 3600000;
  }
  return out;
}

const loginHint = {
  claude: 'claude 실행 후 /login', codex: 'codex login', agy: 'agy 실행 후 로그인', copilot: 'copilot login'
};

function candidates(status) {
  const ready = engines.filter(e => status[e] === '설치됨');
  return ready.length ? ready : engines.filter(e => status[e] === '사용량 주의');
}

function recommend(current, status) {
  const pool = candidates(status);
  if (!pool.length) return null;
  const pick = (...order) => order.find(e => pool.includes(e)) || pool[0];
  const im = pick(current.IMPLEMENTER, 'agy', 'codex', 'claude');
  const other = e => pick(...[e, 'codex', 'claude', ...pool].filter(x => x !== im));
  const result = {
    TEST_WRITER: other(current.TEST_WRITER), IMPLEMENTER: im, REVIEWER: other(current.REVIEWER),
    DOC_WRITER: pick(current.DOC_WRITER, im), DESIGN_REVIEWER: other(current.DESIGN_REVIEWER),
    SPEC_READER: pick(current.SPEC_READER, 'claude'), SIMPLIFIER: pick(current.SIMPLIFIER, im),
    GITHUB: pick(current.GITHUB, 'copilot', 'claude')
  };
  for (const k of Object.keys(roles)) if (current[k] === 'custom') result[k] = 'custom';
  return result;
}

function menu(title, initial, options) {
  try {
    return execFileSync(process.execPath, [path.join(__dirname, 'ak-menu.js'), title, initial, ...options],
      {stdio:['inherit','pipe','inherit'], encoding:'utf8', windowsHide:true}).trim();
  } catch { return 'keep'; }
}

function edit(next, status) {
  const pool = candidates(status);
  const keys = Object.keys(roles).filter(k => next[k] !== 'custom');
  while (true) {
    const role = menu('담당을 바꿀 역할 선택', 'done',
      [...keys.map(k => k + '|' + roles[k] + ' · ' + next[k]), 'done|변경 내역 확인']);
    if (role === 'keep') return false;
    if (role === 'done') {
      if (pool.length > 1 && next.IMPLEMENTER !== 'custom' &&
          [next.TEST_WRITER, next.REVIEWER].includes(next.IMPLEMENTER)) {
        console.error('구현과 테스트·리뷰의 담당을 분리하세요.');
        continue;
      }
      return true;
    }
    const engine = menu(roles[role], next[role], pool.map(e => e + '|' + e));
    if (pool.includes(engine)) next[role] = engine;
  }
}

function save(file, before, next, changes) {
  if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw Error('일반 설정 파일만 변경할 수 있습니다.');
  if (read(file) !== before) throw Error('설정이 변경됐습니다. 다시 확인하세요.');
  const newline = before.includes('\r\n') ? '\r\n' : '\n';
  let body = before;
  for (const [key, engine] of Object.entries(next)) {
    // 구현자 변경 시 빈 SIMPLIFIER가 따라 바뀌어 미리보기와 달라지지 않도록 한다.
    const follows = key === 'SIMPLIFIER' && changes.includes('IMPLEMENTER') && next.SIMPLIFIER !== next.IMPLEMENTER;
    if (engine === 'custom' || (before && !changes.includes(key) && !follows)) continue;
    const re = new RegExp('^' + key + '=(?:"[^"]*"|[^#\\s]*)(?=[ \\t]*(?:#|$))', 'gm');
    if (re.test(body)) body = body.replace(re, key + '=' + engine);
    else body += (body && !body.endsWith('\n') ? newline : '') + key + '=' + engine + newline;
  }
  const tmp = file + '.tmp-' + process.pid;
  if (fs.existsSync(file)) {
    const backup = file + '.before-' + Date.now();
    fs.writeFileSync(backup, before, { flag: 'wx', mode: 0o600 });
    console.log('이전 설정 사본  ' + backup);
  }
  fs.writeFileSync(tmp, body, { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); } catch (err) { fs.unlinkSync(tmp); throw err; }
}

function main([mode, conductor, threshold, ...args]) {
  if (!engines.includes(conductor) || args.length !== 12 || !['preview','start','apply'].includes(mode)) return 2;
  if (args.slice(4).some(e => e !== 'custom' && !engines.includes(e))) {
    console.error('알 수 없는 엔진이 있습니다. ak team show 로 배정을 확인하세요.');
    return 2;
  }
  const root = path.resolve(__dirname, '..');
  const file = path.join(root, conductor === 'claude' ? 'agents.conf' : 'agents.' + conductor + '.conf');
  const before = read(file);
  const warn = Number(threshold) || 90;
  const now = Date.now();
  const status = {}, installed = {};
  for (const e of engines) {
    const s = args.shift();
    installed[e] = s === 'on' ? 'on' : s === 'off' ? 'off' : 'missing';
    status[e] = s === 'on' ? health(root, e, warn, now) : s === 'off' ? '사용 중지' : '미설치';
  }
  const current = Object.fromEntries(Object.keys(roles).map(k => [k, args.shift()]));
  const assigned = [...new Set(Object.values(current).filter(e => engines.includes(e)))];
  const state = path.join(root, 'state', 'team-auto-' + conductor + '.json');
  const over = alerts(root, assigned, warn, now);
  let prior = {installed: null, seen: {}};
  try {
    const saved = JSON.parse(read(state));
    // 이전 형식({status, current})은 설치 여부만 옮겨, 업그레이드 뒤 한 번 더 묻지 않게 한다.
    const old = saved.status && Object.fromEntries(engines.map(e =>
      [e, saved.status[e] === '사용 중지' ? 'off' : saved.status[e] === '미설치' ? 'missing' : 'on']));
    prior = {installed: saved.installed || old || null,
      seen: saved.seen && typeof saved.seen === 'object' ? saved.seen : {}};
  } catch {}
  // 고른 뒤에는 설치 여부와 이미 알린 한도 창만 기억한다. 알린 창은 초기화될 때까지 다시 알리지 않는다.
  const remember = () => {
    const seen = Object.fromEntries(Object.entries(prior.seen).filter(([, t]) => t > now));
    fs.mkdirSync(path.dirname(state), {recursive:true});
    fs.writeFileSync(state, JSON.stringify({installed, seen: {...seen, ...over}}));
  };
  if (mode === 'start') {
    for (const e of assigned) if (status[e] === '최근 인증 실패')
      console.error('ak: ' + e + ' 로그인이 필요합니다 — ' + loginHint[e]);
    const moved = !prior.installed || engines.some(e => prior.installed[e] !== installed[e]);
    const fresh = Object.keys(over).filter(k => !(prior.seen[k] > now));
    if (!moved && !fresh.length) return 0;
    for (const k of fresh) console.log('사용량 ' + warn + '% 이상 · ' + k);
  }
  const next = recommend(current, status);
  const changed = () => Object.keys(roles).filter(k => current[k] !== next[k]);
  if (next && next.TEST_WRITER === next.IMPLEMENTER && ['agy','copilot'].includes(next.IMPLEMENTER)
      && next.REVIEWER === 'custom') {
    console.error('사용자 지정 리뷰 배정을 보존하려면 테스트와 구현을 분리할 엔진이 필요합니다.');
    return 2;
  }
  console.log('팀 구성 · ' + conductor + ' 지휘 · ' + file);
  console.log(engines.map(e => e + ' ' + status[e]).join(' / '));
  console.log('설치 여부와 최근 1시간 기록 기준입니다. 로그인은 실시간으로 확인하지 않습니다.');
  if (!next) { console.error('추천할 엔진이 없습니다. 설치·로그인과 사용 중지 설정을 확인하세요.'); return 2; }
  function show() {
    for (const [k, label] of Object.entries(roles))
      console.log('  ' + label + '  ' + current[k] + (current[k] !== next[k] ? ' → ' + next[k] : ''));
    if (next.IMPLEMENTER === next.TEST_WRITER || next.IMPLEMENTER === next.REVIEWER)
      console.warn('⚠ 역할별로 별도 실행합니다. 같은 엔진은 교차 검증에 한계가 있습니다.');
    if (!changed().length) console.log('현재 배정을 유지합니다.');
  }
  show();
  if (mode === 'start' && changed().length) {
    let action = menu('팀 구성 선택', 'keep', ['apply|추천 적용', 'edit|직접 설정', 'keep|현재 설정 유지']);
    if (action === 'edit') {
      if (!edit(next, status)) { remember(); return 0; }
      show();
      action = menu('선택한 구성 저장', 'keep', ['apply|적용', 'keep|현재 설정 유지']);
    }
    if (action !== 'apply') { remember(); return 0; }
  }
  if (mode === 'preview') {
    if (changed().length) console.log('적용하려면 ak team auto ' + conductor + ' --yes');
    return 0;
  }
  if (changed().length) {
    const solo=Object.values(next).every(e=>e===conductor);
    // 단독 배정은 자동으로 따라오는 빈 역할도 확정해 다음 실행에서 같은 구성을 읽는다.
    const keys=solo?Object.keys(next):changed();
    save(file,before,{...next,AK_NEW_SOLO:solo?'"'+conductor+'"':'off'},[...keys,'AK_NEW_SOLO']);
    console.log('팀 배정을 적용했습니다.');
  }
  remember();
  return 0;
}
module.exports = {recommend, health, alerts};
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { console.error('팀 구성 확인 실패 · ' + err.message); process.exitCode = 1; }
}
