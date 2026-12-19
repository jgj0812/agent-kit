#!/usr/bin/env node
// Claude Code 훅 (SubagentStart / SubagentStop) — 서브에이전트가 무엇을 하는지 볼 수 있게 기록하고,
// Herdr 안이면 외부 엔진처럼 옆 칸에 진행 화면(subwatch.js)을 띄운다.
//   기록: <프로젝트>/.agents/runs/subagents/<agent_id>.json  {id, type, label, start, end, status, transcript, last}
//   설정 (~/.aigongbang/agents.conf): SUBAGENT_WATCH="kit"(키트 역할만, 기본) | "all" | "off"
//                                     SUBAGENT_PANES="on"(Herdr 에 칸 띄움, 기본) | "off"
// 훅은 어떤 경우에도 0 으로 끝나고 아무것도 출력하지 않는다 (Claude Code 동작에 끼어들지 않게).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync, spawn } = require('child_process');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
const KIT_ROLES = ['test-writer', 'implementer', 'reviewer', 'doc-writer', 'design-reviewer', 'spec-reader', 'simplifier', 'github', 'ak-worker', 'ak-worker-readonly'];

function conf() {
  const c = {};
  try {
    for (const l of fs.readFileSync(path.join(KIT, 'agents.conf'), 'utf8').split(/\r?\n/)) {
      const m = l.match(/^([A-Z_]+)=["']?([^"'#]*)["']?\s*(#.*)?$/); if (m) c[m[1]] = m[2].trim();
    }
  } catch (e) {}
  return c;
}
function projectRoot(dir) {   // worktree 에서도 메인 체크아웃을 돌려준다 (ak stats 와 같은 경로에 기록)
  let d = path.resolve(dir || '.');
  try {
    const common = execFileSync('git', ['-C', d, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const main = path.dirname(common);
    if (fs.existsSync(path.join(main, '.agents', 'project.conf'))) return main;
  } catch (_) {}
  for (let i = 0; i < 30; i++) { if (fs.existsSync(path.join(d, '.agents', 'project.conf'))) return d; const p = path.dirname(d); if (p === d) break; d = p; }
  return null;
}
const shQ = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
function subTranscript(tp, id) {   // ~/.claude/projects/<p>/<session>.jsonl → ~/.claude/projects/<p>/<session>/subagents/agent-<id>.jsonl
  if (!tp || !id) return '';
  return path.join(tp.replace(/\.jsonl$/, ''), 'subagents', `agent-${id}.jsonl`);
}
// 역할 이름표는 지침 머리말 label. 범용 서브에이전트(ak-worker·ak-worker-readonly)는 지침 파일이 없어 여기서 정한다
const WORKER_LABEL = { 'ak-worker': '작업자', 'ak-worker-readonly': '검토자' };
const roleLabel = (r) => WORKER_LABEL[r] || require('./role-meta').label(r);

function main(input) {
  let h; try { h = JSON.parse(input || '{}'); } catch (e) { return; }
  const ev = h.hook_event_name, id = String(h.agent_id || ''), type = (h.agent_type || '').replace(/^.*:/, '');
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id) || id === '.' || id === '..' || (ev !== 'SubagentStart' && ev !== 'SubagentStop')) return;
  const c = conf(), mode = c.SUBAGENT_WATCH || 'kit';
  if (mode === 'off') return;
  if (mode === 'kit' && !KIT_ROLES.includes(type)) return;
  const root = projectRoot(h.cwd || process.cwd()); if (!root) return;
  const dir = path.join(root, '.agents', 'runs', 'subagents'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${id}.json`);
  let m = {}; try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}

  if (ev === 'SubagentStart') {
    // 같은 서브에이전트에 훅이 두 번 불려도(1.25.0 이전 프로젝트 settings.json 의 훅 + ak claude 플러그인 훅) 한 번만 — Herdr 칸이 두 개 뜨지 않게
    try { fs.writeFileSync(path.join(dir, `${id}.started`), '', { flag: 'wx' }); } catch (e) { return; }
    m = { id, type, label: roleLabel(type) || type, start: Date.now(), status: 'running', transcript: subTranscript(h.transcript_path, id), cwd: h.cwd || root, session: h.session_id || '' };
    fs.writeFileSync(f, JSON.stringify(m, null, 1));
    // 오래된 기록 정리 (7일)
    try { for (const x of fs.readdirSync(dir)) { const p = path.join(dir, x); if (Date.now() - fs.statSync(p).mtimeMs > 7 * 864e5) fs.unlinkSync(p); } } catch (e) {}
    if ((c.SUBAGENT_PANES || 'on') !== 'off' && ((process.env.HERDR_ENV === '1' && process.env.HERDR_PANE_ID) || process.env.HC_TERMINAL_ID)) {   // Herdr 안일 때만
      // delegate.sh 의 Herdr 칸 배치(smart·agents 탭·5분 유지)를 그대로 쓴다. 엔진 대신 subwatch.js 를 띄우는 'watch' 모드
      const runs = path.join(root, '.agents', 'runs');
      const prompt = path.join(dir, `${id}.prompt.md`); fs.writeFileSync(prompt, `ROLE: ${type}\n`);
      const out = path.join(runs, `sub-${type}-${id.slice(0, 8)}.out.md`);
      const cmd = `node ${shQ(path.join(KIT, 'bin', 'subwatch.js'))} follow ${shQ(id)} --root ${shQ(root)}`;
      try {
        const p = spawn(require('./gitbash')(), [path.join(KIT, 'bin', 'delegate.sh'), KIT_ROLES.includes(type) ? type : 'reviewer', h.cwd || root, prompt, out],
          { detached: true, stdio: 'ignore', cwd: root, windowsHide: true, env: { ...process.env, AK_ENGINE: 'watch', AK_WATCH_CMD: cmd, AK_WATCH_LABEL: roleLabel(type) || type } });
        p.unref();
      } catch (e) {}
    }
  } else {
    m.status = 'done'; m.end = Date.now();
    if (h.last_assistant_message) m.last = String(h.last_assistant_message).slice(0, 2000);
    if (!m.transcript) m.transcript = subTranscript(h.transcript_path, id);
    m.id = id; m.type = m.type || type; m.label = m.label || roleLabel(type) || type;
    fs.writeFileSync(f, JSON.stringify(m, null, 1));
  }
}

let buf = '';
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => { try { main(buf); } catch (e) {} process.exit(0); });
setTimeout(() => process.exit(0), 4000).unref();
