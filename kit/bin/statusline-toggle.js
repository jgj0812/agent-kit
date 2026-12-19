#!/usr/bin/env node
// 지휘자별 키트 상태줄 켜기·끄기·상태 확인 (ak statusline)
//   ak statusline [status] [claude|codex|agy|copilot|all]
//   ak statusline on|off [claude|codex|agy|copilot|all]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
const ENGINES = ['claude', 'codex', 'agy', 'copilot'];
const LABEL = { claude: 'ak claude', codex: 'ak codex', agy: 'ak agy', copilot: 'ak copilot' };

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) {
  console.log('사용법: ak statusline [status|on|off] [claude|codex|agy|copilot|all]');
  console.log('  ak statusline              네 지휘자 상태줄 켜짐/꺼짐 확인');
  console.log('  ak statusline off copilot  ak copilot 상태줄 끄기');
  console.log('  ak statusline on all       네 지휘자 상태줄 모두 켜기');
  process.exit(0);
}

let action = 'status';
let target = 'all';
if (args.length === 1) {
  if (['status', 'on', 'off'].includes(args[0])) action = args[0];
  else if ([...ENGINES, 'all'].includes(args[0])) target = args[0];
  else { console.error(`알 수 없는 인자: ${args[0]} (사용법: ak statusline [status|on|off] [claude|codex|agy|copilot|all])`); process.exit(2); }
} else if (args.length === 2) {
  action = args[0];
  target = args[1];
  if (!['status', 'on', 'off'].includes(action) || ![...ENGINES, 'all'].includes(target)) {
    console.error('사용법: ak statusline [status|on|off] [claude|codex|agy|copilot|all]');
    process.exit(2);
  }
} else if (args.length > 2) {
  console.error('사용법: ak statusline [status|on|off] [claude|codex|agy|copilot|all]');
  process.exit(2);
}

const list = target === 'all' ? ENGINES : [target];
for (const e of list) {
  const file = path.join(KIT, 'state', `${e}-statusline.off`);
  if (action === 'on') fs.rmSync(file, { force: true });
  else if (action === 'off') { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
  const off = fs.existsSync(file);
  console.log(`${off ? '○' : '✔'} ${LABEL[e]} 상태줄: ${off ? '꺼짐' : '켜짐'}`);
}
