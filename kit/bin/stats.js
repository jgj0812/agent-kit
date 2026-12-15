'use strict';
// 현재 저장소의 외부 위임 통계. worktree에서도 메인 체크아웃의 기록을 읽는다.
const fs = require('fs'), path = require('path'), readline = require('readline');
const { execFileSync } = require('child_process');
const help = '사용법: ak stats [기능-id] [--days 일수] [--engine 엔진] [--json] [--export 파일.json|파일.csv]';
const key = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const count = n => Number.isSafeInteger(n) && n >= 0;
function options(args) {
  const result = { days: null, engine: null, feature: null, json: false };
  while (args.length) {
    const arg = args.shift(), next = args[0];
    if (arg === '--help' || arg === '-h') { console.log(help); process.exit(0); }
    else if (arg === '--json') result.json = true;
    else if (arg === '--export' && !result.exportFile && next && !next.startsWith('-') && /\.(json|csv)$/i.test(next))
      result.exportFile = args.shift();
    else if (arg === '--days' && /^[1-9]\d*$/.test(next) && count(Number(next))) result.days = Number(args.shift());
    else if (arg === '--engine' && next && key.test(next)) result.engine = args.shift();
    else if (!result.feature && key.test(arg)) result.feature = arg;
    else { console.error(help); process.exit(2); }
  }
  return result;
}
function empty() {
  return { attempts: 0, success: 0, failed: 0, skipped: 0, retries: 0, replacements: 0,
    seconds: 0, tokenReports: 0, input: null, output: null, costUsd: null, premiumRequests: null,
    files: null, codes: {} };
}
function add(s, row) {
  s.attempts++;
  s.codes[row.code] = (s.codes[row.code] || 0) + 1;
  if (row.code === 0) s.success++;
  else if ([3, 8, 11].includes(row.code)) s.skipped++;
  else s.failed++;
  if (row.attempt > 1) s.retries++;
  if (row.engine !== row.assigned) s.replacements++;
  s.seconds += row.seconds;
  if (count(row.input) && count(row.output)) {
    s.tokenReports++;
    s.input = (s.input || 0) + row.input;
    s.output = (s.output || 0) + row.output;
  }
  for (const k of ['costUsd', 'premiumRequests', 'files']) {
    if (Number.isFinite(row[k]) && row[k] >= 0) s[k] = (s[k] || 0) + row[k];
  }
}
function finish(s) {
  const measured = s.success + s.failed;
  s.successRate = measured ? Math.round(1000 * s.success / measured) / 10 : null;
  s.averageSeconds = s.attempts ? Math.round(s.seconds * 10 / s.attempts) / 10 : null;
  if (s.costUsd !== null) s.costUsd = Number(s.costUsd.toFixed(8));
  return s;
}
// 기존 Claude 훅은 종료 시각만 보장한다. 위임 성공률과 섞거나 기능 ID를 추측하지 않는다.
function subagents(dir, cutoff) {
  const folder = path.join(dir, 'subagents'), rows = new Map();
  if (!fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    let m;
    try { m = JSON.parse(fs.readFileSync(path.join(folder, entry.name), 'utf8')); } catch { continue; }
    if (m?.status !== 'done' || !count(m.start) || !count(m.end) || m.end < m.start ||
        m.end < cutoff * 1000 || typeof m.type !== 'string' || !key.test(m.type)) continue;
    const r = rows.get(m.type) || { role: m.type, completed: 0, seconds: 0 };
    r.completed++;
    r.seconds += (m.end - m.start) / 1000;
    rows.set(m.type, r);
  }
  return Array.from(rows.values(), r => ({ ...r, seconds: Math.round(r.seconds) }));
}
async function report(filters) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const root = path.dirname(common), dir = path.join(root, '.agents', 'runs');
  const file = path.join(dir, 'stats.jsonl');
  const total = empty(), groups = { engines: new Map(), roles: new Map(), features: new Map(), versions: new Map() };
  const cutoff = filters.days ? Date.now() / 1000 - filters.days * 86400 : 0;
  const cohorts=new Map(), samples=new Map();
  const implementations=require('./implementation').history(root,filters,cutoff);
  const delegated=new Map(implementations.filter(i=>i.method==='delegate'&&i.tokens==null)
    .map(i=>[i.id,{item:i,count:0,complete:true,tokens:0}]));
  if (filters.pairs) groups.pairs = new Map();
  let invalid = 0;
  const target = fs.lstatSync(file, { throwIfNoEntry: false });
  if (target && !target.isFile()) throw Error('통계 파일 경로를 확인하세요.');
  if (target) {
    const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { invalid++; continue; }
      if (!row || ![row.engine, row.role, row.assigned].every(x => typeof x === 'string' && key.test(x)) ||
          !(row.feature === null || (typeof row.feature === 'string' && key.test(row.feature))) ||
          ![row.ended, row.seconds, row.code, row.attempt].every(count) || !row.attempt) { invalid++; continue; }
      if (row.ended < cutoff || (filters.engine && filters.engine !== row.engine) ||
          (filters.feature && filters.feature !== row.feature)) continue;
      add(total, row);
      const measurement=delegated.get(row.feature);
      if(measurement&&row.role==='implementer'&&![3,8,11].includes(row.code)&&
         row.ended>=Math.floor(measurement.item.started/1000)&&row.ended<=measurement.item.ended/1000){
        measurement.count++;
        if(count(row.input)&&count(row.output)) measurement.tokens+=row.input+row.output;
        else measurement.complete=false;
      }
      const version = typeof row.kitVersion==='string' && /^\d+\.\d+\.\d+$/.test(row.kitVersion) ? row.kitVersion : '미기록';
      if (!groups.versions.has(version)) groups.versions.set(version,empty());
      add(groups.versions.get(version),row);
      if(groups.pairs && row.feature && ![3,8,11].includes(row.code)){
        if(!cohorts.has(row.feature)) cohorts.set(row.feature,require('./advice').completed(row.feature));
        const kind=cohorts.get(row.feature);
        const model=typeof row.model==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(row.model)&&require('./evidence').redact(row.model)===row.model&&!/^sk-/i.test(row.model)?row.model:'';
        if(kind){
          const name=[row.role,row.engine,model,kind].join('/');
          if(!groups.pairs.has(name)){groups.pairs.set(name,empty());samples.set(name,new Set());}
          samples.get(name).add(row.feature);
          add(groups.pairs.get(name),row);
        }
      }
      for (const [map, name] of [[groups.engines, row.engine], [groups.roles, row.role], [groups.features, row.feature || '기타']]) {
        if (!map.has(name)) map.set(name, empty());
        add(map.get(name), row);
      }
    }
  }
  const result = { project: path.basename(root), filters, invalid, total: finish(total) };
  for(const m of delegated.values()) if(m.count&&m.complete) m.item.tokens=m.tokens;
  result.implementations=implementations;
  result.reviews = require('./review-stats')(root,filters,cutoff);
  result.claudeSubagents = !filters.feature && (!filters.engine || filters.engine === 'claude') ? subagents(dir, cutoff) : [];
  for (const [name, map] of Object.entries(groups))
    result[name] = Array.from(map, ([name, data]) => ({ name, ...finish(data) })).sort((a, b) => b.attempts - a.attempts);
  if(filters.pairs) for(const row of result.pairs) row.samples=samples.get(row.name).size;
  return result;
}
const number = n => n == null ? '—' : n.toLocaleString('ko-KR');
function show(p) {
  const s = p.total, f = p.filters;
  console.log([p.project, f.days ? '최근 ' + f.days + '일' : '전체 기간', f.feature, f.engine].filter(Boolean).join(' · '));
  if (p.invalid) console.log('⚠ 읽을 수 없는 기록 ' + p.invalid + '건 제외');
  if (p.claudeSubagents.length) {
    console.log('Claude 서브에이전트 · 보관 중인 종료 기록 (성공률 제외)');
    for (const r of p.claudeSubagents) console.log('  ' + r.role + ' · 종료 ' + r.completed + '회 · ' + r.seconds + '초');
  }
  for(const i of p.implementations) console.log(i.id+' · '+i.method+' · 경과 '+i.seconds+'초 · 수정 '+i.fixes+'회 · 최초 테스트 '+i.first+' · 토큰 '+(i.tokens??'미측정'));
  const r=p.reviews;
  if (r.rounds) {
    console.log('리뷰 '+r.features+'개 작업 · '+r.rounds+'회 · 확인된 결함 '+r.confirmed+' · 오탐 '+r.falsePositive+
      ' · 중복 '+r.duplicate+' · 철회 '+r.withdrawn+' · 평균 수정 회차 '+r.averageFixRounds+
      ' · 오탐률 '+(r.falsePositiveRate===null?'—':r.falsePositiveRate+'%'));
    for (const [key,n] of Object.entries(r.causes)) if (n>=2) console.log('반복 분류 '+key+' '+n+'건');
  } else console.log('분류된 리뷰 기록 없음');
  if (!s.attempts) { console.log('해당 외부 위임 통계가 없습니다. 이전 실행 로그는 ak runs 로 확인하세요.'); return; }
  console.log('외부 위임');
  console.log('시도 ' + s.attempts + '회 · 성공 ' + s.success + ' · 실패 ' + s.failed + ' · 미실행 ' + s.skipped +
    ' · 성공률 ' + (s.successRate === null ? '—' : s.successRate + '%') +
    ' · 자동 재시도 ' + s.retries + ' · 엔진 대체 ' + s.replacements);
  const reasons = { 1: '실행 오류', 2: '설정 오류', 3: '서브에이전트 전환', 4: '권한 경고', 5: '리뷰 중 수정', 6: '문서 범위 위반', 7: '시간 초과', 8: '사용량 제한', 11: '기능 예산 소진', 130: '중단' };
  if (s.failed || s.skipped) console.log(Object.entries(s.codes).filter(([rc]) => rc !== '0')
    .map(([rc, n]) => (reasons[rc] || '종료코드 ' + rc) + ' ' + n + '회').join(' · '));
  console.log('누적 ' + number(s.seconds) + '초 · 입력 ' + number(s.input) + ' / 출력 ' + number(s.output) +
    ' 토큰 (보고 ' + s.tokenReports + '/' + s.attempts + '회)');
  if (s.costUsd !== null) console.log('보고된 비용 합계 $' + s.costUsd);
  if (s.premiumRequests !== null) console.log('프리미엄 요청 ' + number(s.premiumRequests) + '회');
  for (const [title, rows] of [['엔진', p.engines], ['역할', p.roles], ['기능', p.features], ['키트 버전', p.versions]]) {
    console.log('\n' + title + ' | 시도 | 성공률 | 누적 초 | 평균 초 | 재시도 | 대체 | 입력 / 출력 토큰 | 보고 횟수 | 변경 파일');
    for (const r of rows) console.log([r.name, r.attempts, r.successRate === null ? '—' : r.successRate + '%',
      r.seconds, r.averageSeconds, r.retries, r.replacements, number(r.input) + ' / ' + number(r.output), r.tokenReports, number(r.files)].join(' | '));
  }
  console.log('\n성공률은 실제 위임의 종료코드 기준입니다. — 는 미보고, 변경 파일은 시도별 Git 상태 변화 건수입니다.');
}
function csv(p) {
  const columns = ['group', 'name', ...Object.keys(finish(empty())), 'completed', 'features','rounds','changes','confirmed','falsePositive','duplicate','withdrawn','averageFixRounds','falsePositiveRate','method','first','fixes','tokens'];
  const rows = [columns.join(',')];
  for (const group of ['total', 'engines', 'roles', 'features', 'versions', 'claudeSubagents']) {
    for (const item of group === 'total' ? [p.total] : p[group]) {
      const row = { group, name: item.role, ...item, codes: JSON.stringify(item.codes) };
      rows.push(columns.map(k => '"' + String(row[k] ?? '').replace(/"/g, '""') + '"').join(','));
    }
  }
  for(const i of p.implementations){
    const row={group:'implementations',name:i.id,...i};
    rows.push(columns.map(k=>row[k]??'').join(','));
  }
  if (p.reviews.rounds) rows.push(columns.map(k=>k==='group'?'reviews':p.reviews[k]??'').join(','));
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}
module.exports = { report };
if (require.main === module) {
const { exportFile, ...filters } = options(process.argv.slice(2));
report(filters).then(p => {
  if (exportFile) {
    const data = /\.csv$/i.test(exportFile) ? csv(p) : JSON.stringify(p, null, 2) + '\n';
    fs.writeFileSync(exportFile, data, { flag: 'wx', mode: 0o600 });
  }
  if (filters.json) console.log(JSON.stringify(p, null, 2));
  else show(p);
})
  .catch(e => { console.error('통계 조회 실패 — ' + (e.status === 128 ? 'Git 저장소에서 실행하세요.' : e.message)); process.exitCode = 1; });

}
