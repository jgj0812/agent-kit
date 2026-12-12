'use strict';
// delegate.sh가 외부 실행 한 번이 끝날 때 호출한다. 원문·파일명·작업 경로를 저장하지 않는다.
const fs = require('fs'), path = require('path'), readline = require('readline');
const { execFileSync } = require('child_process');
const [dir, cwd, out, role, assigned, engine, start, end, attempt, code] = process.argv.slice(2);
const rc = Number(code);
const valid = n => Number.isFinite(n) && n >= 0;

async function usage() {
  const result = { input: null, output: null, costUsd: null, premiumRequests: null };
  const file = out + '.jsonl';
  // 서브에이전트 전환·인자 오류 등은 직전 실행 파일이 남아 있을 수 있다.
  const source = fs.lstatSync(file, { throwIfNoEntry: false });
  if ([2, 3, 8].includes(rc) || !source?.isFile() || source.mtimeMs < Number(start) * 1000) return result;
  const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (!event) continue;
    if (engine === 'copilot' && event.type === 'session.shutdown') {
      const n = (event.data || event).totalPremiumRequests;
      if (valid(n)) result.premiumRequests = n;
    }
    const turn = engine === 'codex' && event.type === 'turn.completed';
    const final = engine === 'claude' && event.type === 'result';
    if (!turn && !final) continue;
    const u = event.usage;
    if (valid(u?.input_tokens) && valid(u?.output_tokens)) {
      result.input = (turn ? result.input || 0 : 0) + u.input_tokens;
      result.output = (turn ? result.output || 0 : 0) + u.output_tokens;
    }
    if (final && valid(event.total_cost_usd)) result.costUsd = event.total_cost_usd;
  }
  return result;
}

function changed(before) {
  if (before === '?') return null;
  try {
    const after = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'],
      { cwd, windowsHide: true, encoding: 'utf8', timeout: 5000 });
    const old = new Set(before.split(/\r?\n/));
    return after.split(/\r?\n/).filter(line => line && !old.has(line)).length;
  } catch { return null; }
}

async function main() {
  const file = path.join(dir, 'stats.jsonl');
  const target = fs.lstatSync(file, { throwIfNoEntry: false });
  if ((target && !target.isFile()) || fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('통계 경로 확인');
  let before = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) before += chunk;
  const name = path.basename(out), suffix = '-' + role + '.out.md';
  const id = name.endsWith(suffix) ? name.slice(0, -suffix.length) : '';
  const row = {
    feature: /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) ? id : null, role, assigned, engine,
    ended: Number(end), seconds: Math.max(0, Number(end) - Number(start)),
    attempt: Number(attempt), code: rc, files: changed(before), ...await usage()
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600 });
}
main().catch(() => { process.exitCode = 1; });
