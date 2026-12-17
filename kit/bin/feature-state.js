'use strict';
// 메인 체크아웃에서 스펙과 Git 상태를 한 번 읽어 네 명령에서 같은 기준으로 판정한다.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// 상태값 → 진행 단계 번호는 dev 플레이북(reference/playbooks/dev/playbook.json)의 step 에서 읽는다.
const playbooks = require('./playbook');
const start = playbooks.steps('dev');
// no-change(검토 결과 바꿀 것 없음)도 끝난 기능으로 다룬다.
const closed = status => status === 'done' || status === 'no-change';
const read = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { windowsHide: true, encoding: 'utf8' });
const unquote = s => s.trim().replace(/^(['"])(.*)\1$/, '$2');
const normKey = p => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };

// 템플릿의 인라인 목록과 줄마다 -로 쓴 의존성 목록을 지원한다.
function spec(id) {
  const dir = path.join('specs', id);
  const header = read(path.join(dir, 'spec.md')).match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!header) throw Error(id + ' — spec.md 머리말을 확인하세요.');
  const fields = new Map();
  let list = false;
  for (const raw of header[1].split('\n')) {
    const line = raw.replace(/(?:^|\s+)#.*$/, '').trimEnd();
    if (!line) continue;
    if (list && /^\s*-\s+/.test(line)) {
      fields.get('depends_on').push(unquote(line.replace(/^\s*-\s+/, '')));
      continue;
    }
    list = false;
    const m = line.match(/^(id|status|type|playbook|parallel_safe|depends_on):\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    if (fields.has(key)) throw Error(id + ' — 중복 항목 ' + key);
    if (key !== 'depends_on') fields.set(key, unquote(value));
    else {
      list = !value;
      if (value && !/^\[.*\]$/.test(value)) throw Error(id + ' — depends_on 목록 형식 오류');
      const inner = value.slice(1, -1).trim();
      fields.set(key, inner ? inner.split(',').map(unquote) : []);
    }
  }
  const status = fields.get('status'), type = fields.get('type') || 'feature';
  const dependencies = fields.get('depends_on') || [];
  // 머리말에 playbook 이 없으면 dev. 키트가 모르는 플레이북은 모르는 흐름으로 진행하지 않게 멈춘다
  const playbook = fields.has('playbook') ? fields.get('playbook') : 'dev';
  if (playbook !== 'dev') {
    if (!playbooks.builtinNames().includes(playbook)) throw Error(id + " — '" + playbook + "' 플레이북 작업은 이 키트 버전에서 진행할 수 없습니다. ak update 로 키트를 올리세요.");
    const known = playbooks.load(playbook).stages.map(s => s.status);
    if (!known.includes(status) || (fields.has('id') && fields.get('id') !== id) || !dependencies.every(d => idPattern.test(d)))
      throw Error(id + ' — 작업 ID·상태·의존성을 확인하세요 (' + playbook + ' 단계: ' + known.join(' ') + ').');
    // 개발이 아닌 작업: 종류 칸에 플레이북 이름, worktree·병렬 구현은 쓰지 않는다
    return { id, status, type: playbook, playbook, dependencies, parallelSafe: false, pendingChange: false };
  }
  if (!start.has(status) || (fields.has('id') && fields.get('id') !== id) ||
      !dependencies.every(d => idPattern.test(d)) || !['bug', 'feature'].includes(type))
    throw Error(id + ' — 스펙 ID·상태·종류·의존성을 확인하세요.');
  const changes = path.join(dir, 'changes.md');
  const pendingChange = fs.existsSync(changes) && /^- 결정: *(?:\(승인 후 기록\))?[ \t]*$/m.test(read(changes));
  return { id, status, type, playbook, dependencies, parallelSafe: fields.get('parallel_safe') === 'true', pendingChange };
}

function inspect(requested = [], mode = 'plan') {
  const root = process.cwd(), wtRoot = root + '.worktrees';
  const all = new Map(), selected = [...new Set(requested)];
  const ids = !fs.existsSync('specs') ? [] : fs.readdirSync('specs', { withFileTypes: true })
    .filter(e => e.isDirectory() && idPattern.test(e.name) && fs.existsSync(path.join('specs', e.name, 'spec.md')))
    .map(e => e.name).sort();
  function get(id) {
    if (!all.has(id) && ids.includes(id)) all.set(id, spec(id));
    return all.get(id);
  }
  const dirty = new Set(git('status', '--porcelain', '-z', '--untracked-files=all', '--', 'specs')
    .split('\0').map(s => s.match(/^...specs\/([^/]+)\/spec\.md$/)?.[1]));
  const trees = new Map();
  for (const entry of git('worktree', 'list', '--porcelain', '-z').split('\0\0')) {
    const [location, ...info] = entry.split('\0');
    if (location.startsWith('worktree ')) trees.set(normKey(location.slice(9)),
      info.find(x => x.startsWith('branch '))?.slice('branch refs/heads/'.length) || 'HEAD');
  }

  const global = [];
  if (fs.existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD').trim())) global.push('병합 진행 중 — 충돌과 테스트 결과 확인');
  if (fs.existsSync('.agents/upgrade')) global.push('업그레이드 충돌 — /upgrade-project 확인');
  if (!['queue','run'].includes(mode) && fs.existsSync('.agents/autopilot/current.env')) global.push('자리 비움 기록 확인 필요 — ak autopilot status');
  const active = new Set((process.env.AK_ACTIVE_RUNS || '').split('\n'));
  const targets = selected.length ? selected : ids;
  const cycles = new Map(), index = new Map(), low = new Map(), open = new Set(), stack = [];
  function visit(id) {
    if (index.has(id)) return;
    index.set(id, index.size);
    low.set(id, index.get(id));
    stack.push(id);
    open.add(id);
    const deps = get(id)?.dependencies || [];
    for (const dep of deps) {
      if (!index.has(dep)) {
        visit(dep);
        low.set(id, Math.min(low.get(id), low.get(dep)));
      } else if (open.has(dep)) low.set(id, Math.min(low.get(id), index.get(dep)));
    }
    if (low.get(id) !== index.get(id)) return;
    const group = new Set();
    do {
      const node = stack.pop();
      open.delete(node);
      group.add(node);
    } while (!group.has(id));
    if (group.size === 1 && !deps.includes(id)) return;
    for (const member of group) {
      const seen = new Set();
      function pathToStart(node) {
        seen.add(node);
        for (const next of get(node).dependencies) {
          if (next === member) return [node, member];
          if (!group.has(next) || seen.has(next)) continue;
          const tail = pathToStart(next);
          if (tail) return [node, ...tail];
        }
      }
      cycles.set(member, '의존성 순환 ' + pathToStart(member).join(' → ') + ' — depends_on 확인');
    }
  }
  targets.forEach(visit);
  return targets.map(id => {
    const f = get(id);
    if (!f) throw Error('기능을 찾지 못했습니다: ' + id);
    const blockers = [...global];
    const specDirty = dirty.has(id);
    if (specDirty) blockers.push('스펙 미커밋 — 상태 확인');
    if (f.pendingChange) blockers.push('설계 변경 승인 대기');
    if (cycles.has(id)) blockers.push(cycles.get(id));
    for (const dep of f.dependencies) {
      const other = get(dep);
      if (!other) blockers.push(dep + ' 스펙 없음');
      else if (!closed(other.status) || dirty.has(dep) || other.pendingChange || cycles.has(dep)) blockers.push(dep + ' 완료 대기');
    }
    const roles = f.playbook === 'dev' ? ['test-writer', 'implementer', 'reviewer', 'doc-writer', 'design-reviewer', 'spec-reader', 'simplifier'] : playbooks.load(f.playbook).roles;
    for (const role of roles) {
      if (active.has(id + '-' + role)) blockers.push(role + ' 실행 중 — ak progress 로 확인');
    }
    // 개발이 아닌 작업은 메인 체크아웃에서 진행한다 (worktree 를 쓰지 않음)
    if (f.playbook !== 'dev') return { ...f, specDirty, changes: 0, blockers, worktree: '사용 안 함', branch: null };
    const wt = path.join(wtRoot, id), branch = trees.get(normKey(wt));
    let worktree = '없음', changes = 0;
    if (branch && fs.existsSync(path.join(wt, '.git'))) {
      changes = git('-C', wt, 'status', '--porcelain').split('\n').filter(Boolean).length;
      const expected = ['implementing', 'in-review', 'review-passed', 'review-skipped', 'documented', 'ready', 'pushed'].includes(f.status) ? 'impl/' : 'tests/';
      if (!closed(f.status) && branch !== expected + id) {
        worktree = '브랜치 확인'; blockers.push('예상 브랜치 ' + expected + id + ' · 현재 ' + branch);
      } else worktree = '재사용';
      if (changes && (f.status === 'tests-approved' || mode === 'queue')) blockers.push('worktree 미커밋 변경 — ak resume 확인');
      if (fs.existsSync(git('-C', wt, 'rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD').trim()))
        blockers.push('worktree 병합 진행 중 — 충돌 확인');
    } else if (branch || fs.existsSync(wt)) {
      worktree = '경로 충돌'; blockers.push('worktree 경로 확인');
    } else if (['draft', 'approved'].includes(f.status)) worktree = '생성';
    else if (!closed(f.status)) { worktree = '복구 확인'; blockers.push('기존 worktree 누락 — 브랜치와 경로 확인'); }
    if (['tests-approved','implementing','in-review'].includes(f.status) && worktree==='재사용') {
      try {
        const progress=require('./steps').inspect(id,wt,branch);
        if (progress) {
          f.progress=progress;
          if(mode==='queue'&&progress.rows.some(row=>row.phase==='진행'||row.phase==='실패'))
            blockers.push('병렬 작업 실행·실패 기록 확인 — ak steps');
          if (f.status==='in-review' && progress.completed!==progress.rows.length)
            blockers.push('리뷰 전 미완료 구현 작업 확인');
        }
      } catch (error) {
        blockers.push('구현 계획 확인 — '+(error.code || error.status ? '테스트 기준과 브랜치 확인' : error.message));
      }
    }
    return { ...f, specDirty, changes, blockers, worktree, branch: branch || null };
  });
}

module.exports = { inspect, start, spec, closed };
if (require.main === module) {
  const [mode, target] = process.argv.slice(2);
  try {
    const rows = inspect(target ? [target] : [], mode);
    const order = ['review-passed', 'review-skipped', 'in-review', 'implementing', 'tests-approved'];
    if (mode === 'queue') rows.sort((a,b) => order.indexOf(a.status) - order.indexOf(b.status));
    for (const f of rows) {
      const { id, status, type, branch, changes, blockers } = f;
      const reason = blockers.join(' · ') || '-';
      if (mode === 'queue') {
        if (!order.includes(status) || f.playbook !== 'dev') continue;   // 자리 비움 구현 대기열은 개발 작업만
        if (blockers.length) console.error('⚠ ' + id + ' 보류 — ' + reason);
        else console.log([id, status, type].join('\t'));
      } else if (mode === 'resume') {
        console.log([id, status, type, branch || '-', changes, Number(f.specDirty), reason].join('\t'));
      } else if (mode === 'state') {
        const branches = git('branch', '--list', 'tests/' + id, 'impl/' + id, '--format=%(refname:short)').trim().replace(/\r?\n/g, ' ');
        console.log('| ' + [id, type, status, branch ? '있음' : '없음', branches || '-', branch ? changes + '개' : '-', reason].join(' | ') + ' |');
      }
    }
  } catch (e) { console.error('상태 확인 실패: ' + e.message); process.exitCode = 1; }
}
