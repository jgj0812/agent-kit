'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const {sync, skills} = require('../kit/bin/skill-sync');
const root = path.resolve(process.argv[2]);
const file = path.join(root, 'recommend', 'SKILL.md');
const a = 'a'.repeat(4096), b = 'b'.repeat(4096);
function update(value) { sync(root, new Map([['recommend/SKILL.md', value]])); }
if (process.send) {
  const timer = setInterval(() => {
    const value = fs.readFileSync(file, 'utf8');
    assert(value === a || value === b);
    if (value === b) process.send('read');
  }, 1);
  process.once('message', () => { clearInterval(timer); process.disconnect(); });
  process.send('ready');
} else {
  sync(root, new Map([['recommend/SKILL.md', a], ['old/SKILL.md', 'old'], ['mine', 'original']]));
  fs.writeFileSync(path.join(root, 'mine'), 'user');
  fs.utimesSync(file, 1, 1);
  const before = fs.statSync(file).mtimeMs;
  update(a);
  assert.equal(fs.statSync(file).mtimeMs, before);
  assert(!fs.existsSync(path.join(root, 'old')));
  assert.equal(fs.readFileSync(path.join(root, 'mine'), 'utf8'), 'user');
  assert.throws(() => skills(root, ['missing']));
  const rename = fs.renameSync;
  fs.renameSync = () => { throw Error('blocked'); };
  try { assert.throws(() => update(b), /blocked/); } finally { fs.renameSync = rename; }
  assert.equal(fs.readFileSync(file, 'utf8'), a);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['SKILL.md']);
  const reader = require('child_process').fork(__filename, [root], {windowsHide: true});
  const timeout = setTimeout(() => reader.kill(), 15000);
  let read = false;
  reader.on('message', msg => {
    if (msg === 'ready') {
      for (let i = 0; i < 51; i++) update(i % 2 ? a : b);
    } else if (!read) { read = true; reader.send('stop'); }
  });
  reader.on('exit', code => { clearTimeout(timeout); assert.strictEqual(code, 0); assert(read); });
}
