'use strict';
// 문서 내용은 실행하지 않는다. 설치본의 고정된 목록에서 선택한 지침만 읽는다.
const {fs,path,root,valid,main}=require('./project-tools');
const topics=new Map([
  ['decision',['주요 결정','대안','선택 근거','가정','반례','복구 가능성']],
  ['api',['API 계약','입력','출력','오류','호환성','변경 정책']],
  ['migration',['데이터 이관','기존 데이터','구버전 지원','전환 순서','검증','복구']],
  ['library',['외부 API 근거','설치 버전','공식 문서','확인 결과']],
  ['operations',['운영 진단','오류 기록','상태 확인','진단 방법']]
]);

function sections(text) {
  const result=[];
  let fence='', current;
  for (const line of text.replace(/<!--[\s\S]*?-->/g,'').split(/\r?\n/)) {
    if (fence) {
      const end=line.trim();
      if (end.startsWith(fence) && (/^\x60+$/.test(end) || /^~+$/.test(end))) fence='';
      continue;
    }
    const block=line.match(/^ {0,3}(\x60{3,}|~{3,})/);
    if (block) { fence=block[1]; continue; }
    const heading=line.match(/^(#{1,3})\s+(.+)/);
    if (heading) {
      current={level:heading[1].length,title:heading[2].trim(),lines:[]};
      result.push(current);
    } else if (current) current.lines.push(line);
  }
  return result;
}

function inspect(text) {
  const parts=sections(text);
  const markers=parts.filter(p=>p.level===2 && p.title==='설계 반영')
    .flatMap(p=>p.lines).filter(line=>/^- 설계 점검:/.test(line));
  if (!markers.length) return {selected:[],missing:[]};
  if (markers.length>1) throw Error('설계 점검 항목은 한 줄에 모아 적으세요.');
  const value=markers[0].slice('- 설계 점검:'.length).trim();
  const selected=value==='없음' ? [] : [...new Set(value.split(',').map(k=>k.trim()))];
  const missing=[];
  for (const key of selected) {
    if (!topics.has(key)) throw Error('설계 점검 값 확인: '+[...topics.keys(),'없음'].join(', '));
    const [title,...fields]=topics.get(key);
    const matches=parts.filter(p=>p.level===3 && (p.title===title || p.title.startsWith(title+' — ')));
    if (!matches.length) missing.push('### '+title);
    matches.forEach(({lines},index)=>{
      for (const field of fields) {
        const prefix='- '+field+':';
        const found=lines.filter(l=>l.startsWith(prefix));
        if (found.length!==1 || /^(?:|-|미정|추후|TODO|TBD|확인 필요|미확인|\.\.\.|…|해당 없음)$/i.test(found[0].slice(prefix.length).trim()))
          missing.push(title+' '+(index+1)+' · '+field);
      }
    });
  }
  return {selected,missing};
}

module.exports={inspect,topics:[...topics.keys()]};
if (require.main===module) main(()=>{
  const [id,mode,...extra]=process.argv.slice(2);
  if (id==='--help' || id==='-h') {
    console.log('사용법: ak design-check <id> [--guide | --json]');
    console.log('스펙의 설계 반영 절에서 선택한 항목만 확인합니다. '+[...topics.keys()].join(', '));
    return;
  }
  if (!valid(id) || extra.length || (mode!==undefined && !['--guide','--json'].includes(mode)))
    throw Error('사용법: ak design-check <id> [--guide | --json]');
  let base;
  try { base=root(); } catch { throw Error('Git 저장소 안에서 실행하세요.'); }
  const file=path.join(base,'specs',id,'spec.md');
  if (!fs.existsSync(file)) throw Error('기능 스펙을 찾지 못했습니다.');
  const result=inspect(fs.readFileSync(file,'utf8'));
  if (mode==='--guide') {
    for (const key of result.selected) {
      const [title,...fields]=topics.get(key);
      console.log('### '+title+'\n'+fields.map(f=>'- '+f+':').join('\n'));
      console.log(fs.readFileSync(path.join(__dirname,'../reference/design',key+'.md'),'utf8'));
    }
    return;
  }
  if (mode==='--json') console.log(JSON.stringify(result));
  else if (!result.selected.length) console.log('선택한 설계 점검 항목 없음');
  else if (result.missing.length) result.missing.forEach(m=>console.log('확인 필요 · '+m));
  else console.log('선택한 설계 항목이 채워졌습니다. 근거와 실제 동작은 별도로 대조하세요.');
  if (result.missing.length) process.exitCode=10;
});
