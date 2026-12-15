'use strict';
const {fs,path,root,main}=require('./project-tools');
const {locked,save}=require('./workflow');
const packaged=path.join(__dirname,'..','reference','packs');
const base=fs.existsSync(path.join(packaged,'documents','pack.json'))?packaged:path.join(__dirname,'..','packs');
const config='.agents/project.conf';
const names=['documents','mcp','frontend','browser','performance','database'];
function discover(){
  return names.filter(name=>fs.lstatSync(path.join(base,name),{throwIfNoEntry:false})?.isDirectory());
}
function validate(name){
  if(!discover().includes(name)) throw Error('내장 팩 이름 확인');
  const dir=path.join(base,name);
  for(const file of ['PACK.md','pack.json'])
    if(!fs.lstatSync(path.join(dir,file)).isFile()) throw Error('팩 파일 확인');
  const p=JSON.parse(fs.readFileSync(path.join(dir,'pack.json'),'utf8'));
  const version=v=>/^\d+\.\d+\.\d+$/.test(v);
  if(p.name!==name||!version(p.version)||!version(p.minKitVersion)||
    ![p.applies,p.source,p.license].every(v=>typeof v==='string'&&v.trim())||
    ![p.roles,p.tools].every(a=>Array.isArray(a)&&a.length&&a.every(v=>typeof v==='string'&&v.trim())))
    throw Error('팩 메타데이터 확인');
  const current=fs.readFileSync(path.join(__dirname,'..','VERSION'),'utf8').trim();
  if(current.localeCompare(p.minKitVersion,'en',{numeric:true})<0) throw Error('키트 업데이트 필요');
  return p;
}
function settings(){
  if(!fs.lstatSync(config,{throwIfNoEntry:false})?.isFile()||fs.lstatSync('.agents').isSymbolicLink())
    throw Error('프로젝트 설정 파일 확인');
  const body=fs.readFileSync(config,'utf8');
  const lines=body.split(/\r?\n/).filter(s=>/^\s*(?:export\s+)?AK_PACKS=/.test(s));
  const value=lines.at(-1)?.trim().match(/^(?:export\s+)?AK_PACKS=(["']?)([a-z,]*)\1\s*(?:#.*)?$/)?.[2];
  if(lines.length&&value===undefined) throw Error('AK_PACKS 형식 확인');
  return {body,enabled:new Set(value?value.split(','):[])};
}
function update(cmd,args){
  const {body,enabled}=settings();
  const list=args.length===1&&args[0]==='all'?names:args;
  for(const n of list){
    if(!names.includes(n)) throw Error('내장 팩 이름 확인');
    if(cmd==='enable'){validate(n);enabled.add(n);}
    else enabled.delete(n);
  }
  const eol=body.includes('\r\n')?'\r\n':'\n';
  const lines=body.split(/\r?\n/).filter(s=>!/^\s*(?:export\s+)?AK_PACKS=/.test(s));
  if(lines.at(-1)==='') lines.pop();
  if(cmd!=='reset') lines.push('AK_PACKS="'+[...enabled].join(',')+'"');
  save(config,lines.join(eol)+eol);
}
function command([cmd='status',...args]){
  if(cmd==='list'&&!args.length) return discover().forEach(n=>console.log(n+' · '+validate(n).applies));
  if(cmd==='info'&&args.length===1){
    const p=validate(args[0]);
    return console.log(p.name+' '+p.version+' · '+p.applies+'\n역할 '+p.roles.join(', ')+'\n도구 '+p.tools.join(', ')+'\n최소 버전 '+p.minKitVersion+' · '+p.source+' · '+p.license);
  }
  process.chdir(root());
  if(cmd==='guide'&&args.length===2){
    const [n,role]=args;
    if(!settings().enabled.has(n)||!validate(n).roles.includes(role)) throw Error('활성 팩·지원 역할 확인');
    const dir=path.join(base,n);
    const refs=path.join(dir,'references');
    const check=path.join(refs,'check.md');
    if(!fs.lstatSync(refs).isDirectory()||!fs.lstatSync(check).isFile()) throw Error('확인표 경로 확인');
    return console.log(fs.readFileSync(path.join(dir,'PACK.md'),'utf8')+'\n'+fs.readFileSync(check,'utf8'));
  }
  if((['enable','disable'].includes(cmd)&&args.length)||(cmd==='reset'&&!args.length))
    locked(()=>update(cmd,args));
  else if(cmd!=='status'||args.length) throw Error('ak pack list | status | info 이름 | enable|disable 이름...|all | reset');
  const {enabled}=settings();
  for(const n of names) console.log(n+' '+(enabled.has(n)?'활성':'꺼짐'));
}
module.exports={discover,validate,settings,update};
if(require.main===module) main(()=>command(process.argv.slice(2)));
