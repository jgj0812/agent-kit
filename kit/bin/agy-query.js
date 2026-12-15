'use strict';
// Auto 터미널의 cwd는 플러그인일 수 있다. 프로젝트를 추측하지 않고 명시된 경로만 조회한다.
const path = require('path');
const { spawnSync } = require('child_process');
const [project, name, ...args] = process.argv.slice(2);
const id = value => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value || '');
const params = args.filter(a => a !== '--json');
const commands = {
  stats: () => !args.includes('--export'),
  checkpoint: () => params.length <= 2 && ['list','diff'].includes(params[0]) &&
    (params.length === 1 ? params[0] === 'list' : id(params[1])),
  'design-check': () => id(args[0]) && (args.length===1 ||
    (args.length===2 && ['--guide','--json'].includes(args[1]))),
  state: () => args.length === 0
};
if (!project || !path.isAbsolute(project) || !Object.hasOwn(commands, name) || !commands[name]()) {
  console.error('사용법: node agy-query.js <프로젝트 절대 경로> stats|state|design-check <id> [--guide | --json]|checkpoint list|checkpoint diff <id>');
  process.exit(2);
}
const script = name === 'state' ? 'feature-state' : name;
const result = spawnSync(process.execPath, [path.join(__dirname, script + '.js'), ...(name === 'state' ? ['state'] : args)],
  { cwd: project, windowsHide: true, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
