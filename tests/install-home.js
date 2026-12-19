'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const { prepare } = require('../kit/bin/install-home');
for (const mode of ['fresh', 'legacy', 'update', 'conflict', 'foreign', 'locked']) {
  const home = fs.mkdtempSync(path.join(path.resolve(process.argv[2]), '이전 시험 '));
  const old = path.join(home, '.agent-kit'), next = path.join(home, '.aigongbang');
  const files = ['agents.conf', 'LOCAL.md', 'state/sessions/test', 'cache/example', 'android-release.keystore'];
  if (mode !== 'fresh') {
    for (const name of files) {
      fs.mkdirSync(path.dirname(path.join(old, name)), { recursive: true });
      fs.writeFileSync(path.join(old, name), name);
    }
    if (mode !== 'foreign') {
      fs.mkdirSync(path.join(old, 'bin'));
      fs.writeFileSync(path.join(old, 'bin', 'ak'), 'ak');
      fs.writeFileSync(path.join(old, 'VERSION'), '1.109.0');
    }
  }
  if (mode === 'conflict') fs.mkdirSync(next);
  if (mode === 'locked') fs.mkdirSync(path.join(old, 'state/update/lock'), { recursive: true });
  if (['conflict', 'foreign', 'locked'].includes(mode)) {
    assert.throws(() => prepare(home));
    assert.ok(fs.lstatSync(old).isDirectory());
    assert.equal(fs.existsSync(next), mode === 'conflict');
  } else {
    if (mode === 'update') {
      prepare(home, true);
      prepare(home, true);
      assert.ok(fs.lstatSync(old).isDirectory());
      assert.equal(fs.realpathSync(next), fs.realpathSync(old));
    }
    prepare(home);
    prepare(home);
    assert.ok(fs.lstatSync(next).isDirectory());
    assert.ok(fs.lstatSync(old).isSymbolicLink());
    assert.equal(fs.realpathSync(old), fs.realpathSync(next));
  }
  if (mode !== 'fresh') for (const name of files)
    assert.equal(fs.readFileSync(path.join(old, name), 'utf8'), name);
}
