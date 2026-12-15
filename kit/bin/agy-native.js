'use strict';
// ak.cmd의 허용 목록에 있는 Node 명령만 전달한다. 권한 거부 시 다른 셸로 재시도하지 않는다.
const { spawnSync } = require('child_process');
const path = require('path');
const [name, ...args] = process.argv.slice(2);
if (!['stats', 'budget', 'checkpoint', 'dashboard', 'recommend', 'pack', 'workflow', 'evidence', 'steps', 'design-check'].includes(name)) process.exit(2);
const result = spawnSync(process.execPath, [path.join(__dirname, name + '.js'), ...args],
  { windowsHide: true, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
