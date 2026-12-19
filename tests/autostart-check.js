'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), cp = require('child_process');
const { register } = require(path.resolve(process.argv[2], 'bin/serve-app/autostart.js'));
const home = fs.mkdtempSync(path.join(path.resolve(process.argv[3]), '자동 시작 & '));
const config = path.join(home, 'config');
const node = process.execPath;
const kit = path.join(home, 'kit %h $HOME & 한글');
const plist = path.join(home, 'Library', 'LaunchAgents', 'com.aigongbang.serve.plist');
const service = path.join(config, 'systemd', 'user', 'agent-kit-serve.service');
const mac = { platform: 'darwin', home, config, kit, node, control: () => assert.fail('macOS에서 systemctl 호출') };
const calls = [];
const linux = { ...mac, platform: 'linux', control(action) { calls.push(action); return true; } };
const read = file => fs.readFileSync(file, 'utf8');
process.env.AK_TEMP_TEST = 'never-copy-this-value';
for (const [options, file] of [[mac, plist], [linux, service]]) {
  assert.equal(register('status', options), '꺼짐');
  assert.equal(fs.existsSync(path.dirname(file)), false);
  register('on', options);
  assert.match(register('status', options), /^켜짐/);
  const text = read(file);
  assert.ok(text.includes('--daemon') && text.includes('AGENT_KIT_HOME'));
  assert.ok(!text.includes(process.env.AK_TEMP_TEST));
  if (options === mac) {
    assert.match(text, /kit %h \$HOME &amp; 한글/);
    assert.match(text, /<key>RunAtLoad<\/key><true\/>/);
    if (process.platform === 'darwin') cp.execFileSync('plutil', ['-lint', file], { windowsHide: true });
  } else {
    assert.match(text, /kit %%h \$HOME & 한글/);
    assert.match(text, /ExecStart=:"[^"]+" .*"--daemon"/);
    assert.match(text, /WantedBy=default.target/);
    assert.match(text, /RemainAfterExit=yes/);
    assert.equal(register('status', { ...linux, control: () => false }), '꺼짐');
    const fail = () => { throw Error('systemctl 실패'); };
    for (const sub of ['on', 'off']) {
      assert.throws(() => register(sub, { ...linux, node: node + '2', control: fail }), /systemctl 실패/);
      assert.equal(read(file), text);
    }
  }
  assert.throws(() => register('on', { ...options, kit: kit + '\nBad' }), /경로/);
  assert.equal(read(file), text);
  register('on', { ...options, node: node + '2' });
  assert.notEqual(read(file), text);
  register('off', options);
  register('off', options);
  assert.equal(register('status', options), '꺼짐');
  assert.ok(!fs.existsSync(file));
  fs.writeFileSync(file, '직접 만든 파일');
  for (const sub of ['on', 'off']) assert.throws(() => register(sub, options), /직접 확인/);
  assert.equal(read(file), '직접 만든 파일');
}
assert.deepEqual(calls, ['enable', 'is-enabled', 'enable', 'disable']);
assert.throws(() => register('on', { ...linux, platform: 'freebsd' }), /지원하지/);
