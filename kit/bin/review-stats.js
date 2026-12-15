'use strict';
const fs=require('fs'), path=require('path');
const kinds=['confirmed','falsePositive','duplicate','withdrawn'];
const causes=['context','requirement','compatibility','test','ui','other'];
// 회차별로 지휘자가 확정한 분류만 읽는다. 자유 서술과 원본 리뷰어 출력은 통계에서 제외한다.
function reviews(root,filters,cutoff,idsFilter) {
  const result={features:0,rounds:0,changes:0,confirmed:0,falsePositive:0,duplicate:0,withdrawn:0,
    averageFixRounds:null,falsePositiveRate:null,causes:{}};
  const specs=path.join(root,'specs');
  const ids=new Set();
  for (const dir of [specs,root+'.worktrees']) {
    if (!fs.lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()) continue;
    for (const e of fs.readdirSync(dir,{withFileTypes:true}))
      if (e.isDirectory() && /^[a-z0-9][\w.-]*$/i.test(e.name)) ids.add(e.name);
  }
  for (const id of ids) {
    if (idsFilter&&!idsFilter.has(id)) continue;
    if (filters.feature && filters.feature!==id) continue;
    const rounds=new Map();
    for (const dir of [root,path.join(root+'.worktrees',id)]) {
      const file=path.join(dir,'specs',id,'review.md');
      if (!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()) continue;
      const body=fs.readFileSync(file,'utf8').replace(/\r/g,'').replace(/^(\x60{3,}|~{3,}).*?\n[\s\S]*?^\1\s*$/gm,'');
      for (const block of body.split(/^## Round /m).slice(1)) {
        const header=block.match(/^([1-9]\d*)\s+—\s+(\d{4}-\d\d-\d\d)\b/);
        const tags=[...block.matchAll(/^리뷰 통계: (\S+) (.+)$/gm)];
        const verdict=[...block.matchAll(/^최종 판정: (PASS|PASS_WITH_NOTES|CHANGES_REQUIRED)$/gm)].at(-1);
        if (!header || tags.length!==1 || !verdict) continue;
        const [,engine,items]=tags[0], date=Date.parse(header[2]);
        const pairs=items==='none' ? [] : items.split(/\s+/).map(s=>s.split('/'));
        if (!Number.isFinite(date) || !/^[\w.-]+$/.test(engine) ||
          pairs.some(p=>p.length!==2 || !kinds.includes(p[0]) || !causes.includes(p[1]))) continue;
        rounds.set(header[1],{date,engine,pairs,change:verdict[1]==='CHANGES_REQUIRED'});
      }
    }
    let counted=false;
    for (const r of rounds.values()) {
      if (r.date+86400000<=cutoff*1000 || (filters.engine && filters.engine!==r.engine)) continue;
      counted=true;
      result.rounds++;
      if (r.change) result.changes++;
      for (const [kind,cause] of r.pairs) {
        result[kind]++;
        const key=kind+'/'+cause;
        result.causes[key]=(result.causes[key]||0)+1;
      }
    }
    if (counted) result.features++;
  }
  if (result.features) result.averageFixRounds=+(result.changes/result.features).toFixed(2);
  const judged=result.confirmed+result.falsePositive;
  if (judged) result.falsePositiveRate=+(100*result.falsePositive/judged).toFixed(2);
  return result;
}
module.exports=reviews;
