'use strict';
// 설정, 세션, 기기 연결, 서명 키를 복사하거나 읽지 않고 폴더 이름만 바꾼다.
const fs = require('fs'), path = require('path'), os = require('os');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function link(target, alias) {
  fs.symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir');
}
function pointsTo(alias, target) {
  return stat(alias)?.isSymbolicLink() && stat(target)?.isDirectory() &&
    fs.realpathSync(alias) === fs.realpathSync(target);
}

function prepare(home, updating = false) {
  const old = path.join(home, '.agent-kit'), next = path.join(home, '.aigongbang');
  const a = stat(old), b = stat(next);
  const conflict = () => { throw Error('설치 경로가 충돌합니다. 두 폴더를 직접 확인하세요. ' + old + ', ' + next); };
  if (pointsTo(old, next)) return;
  const reverse = pointsTo(next, old);
  if (!reverse && ((a && b) || (a && !a.isDirectory()) || (b && !b.isDirectory()))) conflict();

  // 구버전 ak update는 설치 폴더 안에서 파일을 검증하고 복구한다.
  // 실행 중에는 옮기지 않고 새 이름을 연결한다. 다음 설치 때 방향을 바꾼다.
  if (updating) {
    if (!a?.isDirectory()) conflict();
    if (!reverse) link(old, next);
    return;
  }
  if (a) {
    if (!stat(path.join(old, 'VERSION'))?.isFile() || !stat(path.join(old, 'bin', 'ak'))?.isFile())
      throw Error('기존 키트 설치인지 확인할 수 없습니다. ' + old);
    if (stat(path.join(old, 'state', 'update', 'lock'))) throw Error('진행 중인 키트 업데이트를 확인하세요.');
    if (reverse) fs.unlinkSync(next);
    try { fs.renameSync(old, next); }
    catch (e) {
      if (reverse) link(old, next);
      throw e;
    }
  } else if (!b) fs.mkdirSync(next, { mode: 0o700 });
  try { link(next, old); }
  catch (e) {
    if (a && !stat(old)) {
      fs.renameSync(next, old);
      if (reverse) link(old, next);
    }
    throw e;
  }
}

if (require.main === module) prepare(os.homedir());
module.exports = { prepare };
