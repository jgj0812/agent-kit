'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });

function check(root, rel) {
  let file = root;
  for (const part of ['', ...rel.split('/')]) {
    if (part === '.' || part === '..' || /[\\:\0]/.test(part) || /[. ]$/.test(part)) throw Error('잘못된 경로: ' + rel);
    file = path.join(file, part);
    if (stat(file)?.isSymbolicLink()) throw Error('링크 대상은 갱신하지 않습니다: ' + file);
  }
  return file;
}

function replace(file, bytes) {
  if (stat(file) && fs.readFileSync(file).equals(bytes)) return;
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const temp = path.join(path.dirname(file), '.ak-' + crypto.randomBytes(12).toString('hex') + '.tmp');
  const fd = fs.openSync(temp, 'wx');
  try {
    try { fs.writeFileSync(fd, bytes); } finally { fs.closeSync(fd); }
    for (let i = 0; ; i++) {
      try { fs.renameSync(temp, file); return; }
      catch (e) {
        if (i >= 4 || !['EBUSY','EPERM','EACCES'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
      }
    }
  } finally { fs.rmSync(temp, {force:true}); }
}

function skills(src, names, prefix = '', transform = t => t) {
  const files = new Map();
  function visit(rel, name) {
    const file = check(src, rel);
    const info = stat(file);
    if (!info) throw Error('스킬 원본 누락: ' + file);
    if (info.isDirectory()) {
      for (const entry of fs.readdirSync(file)) visit(rel + '/' + entry, name);
    } else {
      const bytes = fs.readFileSync(file);
      files.set(prefix + rel, rel === name + '/SKILL.md' ? transform(bytes.toString(), name) : bytes);
    }
  }
  for (const name of names) {
    if (!/^[a-z0-9-]+$/.test(name)) throw Error('잘못된 스킬 이름: ' + name);
    visit(name, name);
    if (!String(files.get(prefix + name + '/SKILL.md') || '').trim()) throw Error('스킬 원본 누락: ' + name);
  }
  return files;
}

// 이전 설치에서 기록한 내용과 여전히 같은 파일만 정리한다.
function sync(root, files, mark, write) {
  root = path.resolve(root);
  const manifest = check(root, '.agent-kit-files.json');
  const old = stat(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  const next = Object.create(null);
  const pending = [], last = [], stale = [];
  for (const [rel, data] of files) {
    const file = check(root, rel), bytes = Buffer.from(data);
    next[rel] = hash(bytes);
    (rel.endsWith('/plugin.json') || rel.endsWith('/' + mark) ? last : pending).push([file, bytes]);
  }
  for (const [rel, digest] of Object.entries(old)) {
    if (rel in next || !rel || rel.startsWith('/')) continue;
    const file = check(root, rel);
    if (mark && !stat(check(root, rel.split('/')[0] + '/' + mark))) continue;
    if (stat(file)?.isFile() && hash(fs.readFileSync(file)) === digest) stale.push(file);
  }
  // 업데이트는 일반 설치와 같은 파일 집합을 백업 가능한 쓰기 함수에 넘긴다.
  if (write) {
    for (const args of pending) write(...args);
    for (const file of stale) write(file, null);
    for (const args of last) write(...args);
    write(manifest, Buffer.from(JSON.stringify(next, null, 2) + '\n'));
    return;
  }
  for (const args of pending) replace(...args);
  for (const file of stale) {
    fs.unlinkSync(file);
    for (let dir = path.dirname(file); dir !== root; dir = path.dirname(dir)) {
      if (fs.readdirSync(dir).length) break;
      fs.rmdirSync(dir);
    }
  }
  for (const args of last) replace(...args);
  replace(manifest, Buffer.from(JSON.stringify(next, null, 2) + '\n'));
}

module.exports = {skills, sync};
if (require.main === module) {
  const [src, dest] = process.argv.slice(2);
  const entries = fs.readdirSync(src, {withFileTypes:true});
  if (entries.some(e => e.isSymbolicLink())) throw Error('스킬 원본 링크 확인 필요: ' + src);
  const names = entries.filter(e => e.isDirectory()).map(e => e.name);
  if (!names.length) throw Error('스킬 원본이 비어 있습니다: ' + src);
  sync(path.resolve(dest), skills(src, names));
}
