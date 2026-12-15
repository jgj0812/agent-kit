'use strict';
// delegate.sh가 외부 실행 한 번이 끝날 때 호출한다. 원문·파일명·작업 경로를 저장하지 않는다.
const fs = require('fs'), path = require('path'), readline = require('readline');
const { execFileSync } = require('child_process');
const [dir, cwd, out, role, assigned, engine, start, end, attempt, code, retention, model] = process.argv.slice(2);
const rc = Number(code);
const valid = n => Number.isFinite(n) && n >= 0;

async function usage() {
  const result = { input: null, output: null, costUsd: null, premiumRequests: null };
  const file = out + '.jsonl';
  // 서브에이전트 전환·인자 오류 등은 직전 실행 파일이 남아 있을 수 있다.
  const source = fs.lstatSync(file, { throwIfNoEntry: false });
  if ([2, 3, 8, 11].includes(rc) || !source?.isFile() || source.mtimeMs < Number(start) * 1000) return result;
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

// 병렬 위임 중 정리와 추가 기록이 겹치지 않도록 모든 작성자가 같은 잠금을 사용한다.
async function append(file, row) {
  const lock = file + '.lock', tmp = file + '.' + process.pid + '.tmp';
  const owner = process.pid + "\n" + Date.now() + "\n" + require("crypto").randomUUID();
  for (let n = 0; ; n++) {
    try { fs.writeFileSync(lock, owner, { flag: 'wx', mode: 0o600 }); break; }
    catch (e) {
      // 비정상 종료로 남은 오래된 잠금(30초 초과)은 회수한다
      if (e.code === 'EEXIST') {
        try {
          const st = fs.statSync(lock);
          if (Date.now() - st.mtimeMs > 30000) {
            const old = fs.readFileSync(lock, 'utf8'), pid = Number(old.split('\n')[0]);
            if (Number.isSafeInteger(pid) && pid > 0) {
              try { process.kill(pid, 0); }
              catch (err) {
                if (err.code === 'ESRCH' && fs.readFileSync(lock, 'utf8') === old) { fs.unlinkSync(lock); continue; }
              }
            }
          }
        } catch (_) {}
      }
      // Windows에서는 다른 작성자가 잠금을 삭제하는 순간 EPERM이 발생할 수 있다.
      if (n >= 100 || !(e.code === 'EEXIST' || (process.platform === 'win32' && e.code === 'EPERM'))) throw e;
      await new Promise(resolve => setTimeout(resolve, 20 + Math.random() * 20));
    }
  }
  try {
    fs.appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600 });
    if (!/^[1-9]\d*$/.test(retention) || !Number.isSafeInteger(Number(retention))) return;
    const cutoff = row.ended - Number(retention) * 86400;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const keep = lines.filter(line => {
      try {
        const r = JSON.parse(line);
        return !(Number.isSafeInteger(r?.ended) && r.ended >= 0 && r.ended < cutoff && typeof r.engine === 'string');
      } catch { return true; }
    });
    if (keep.length === lines.length) return;
    fs.writeFileSync(tmp, keep.join('\n'), { flag: 'wx', mode: 0o600 });
    try { fs.renameSync(tmp, file); }
    catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
  } finally { try { if (fs.readFileSync(lock, "utf8") === owner) fs.unlinkSync(lock); } catch (_) {} }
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
    model: model && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(model)&&require('./evidence').redact(model)===model&&!/^sk-/i.test(model)?model:null,
    kitVersion: fs.readFileSync(path.join(__dirname,'../VERSION'),'utf8').trim(),
    feature: /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) ? id : null, role, assigned, engine,
    ended: Number(end), seconds: Math.max(0, Number(end) - Number(start)),
    attempt: Number(attempt), code: rc, files: changed(before), ...await usage()
  };
  fs.mkdirSync(dir, { recursive: true });
  await append(file, row);
}
main().catch(() => { process.exitCode = 1; });
