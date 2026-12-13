'use strict';
const fs = require('fs'), path = require('path'), {execFileSync} = require('child_process');
const run = (cmd,args) => execFileSync(cmd,args,{windowsHide:true,encoding:'utf8',timeout:35000,stdio:['ignore','pipe','pipe']}).trimEnd();
const git = (...args) => run('git',['--no-optional-locks',...args]);
const tool = (name,...args) => run(require('./gitbash')(),[path.join(__dirname,name+'.sh'),...args]);
const node = (name,...args) => JSON.parse(run(process.execPath,[path.join(__dirname,name+'.js'),...args,'--json']));
const root = () => path.resolve(path.dirname(git('rev-parse','--path-format=absolute','--git-common-dir')));
const valid = x => typeof x === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(x);
function folder(kind,id) {
  if (!valid(id)) throw Error('기능 ID 확인');
  const main = root();
  const dir = path.join(main,'.agents','runs',kind,id);
  for (let d=dir; d!==main && path.dirname(d)!==d; d=path.dirname(d))
    if (fs.lstatSync(d,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('기록 경로 확인');
  return dir;
}
function prepare(dir) {
  const main = root();
  git('-C',main,'check-ignore','-q',path.relative(main,path.join(dir,'record.json')));
  fs.mkdirSync(dir,{recursive:true});
}
function options(names) {
  const args=process.argv.slice(2), opt={};
  while(args.length) {
    const arg=args.shift();
    if (arg==='--json') opt.json=true;
    else if (arg==='--check') opt.check=true;
    else if (arg.startsWith('--') && names.includes(arg.slice(2)) && valid(args[0])) opt[arg.slice(2)]=args.shift();
    else if (!opt.id && valid(arg)) opt.id=arg;
    else throw Error('인자 확인: '+arg);
  }
  return opt;
}
function main(fn) {
  try { fn(); } catch(e) { console.error(e.message); process.exitCode=2; }
}
module.exports={fs,path,git,tool,node,root,valid,folder,prepare,options,main};
