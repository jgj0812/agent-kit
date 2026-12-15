'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.resolve(root,file),'utf8').replace(/\r\n/g,'\n');
const docs = fs.readdirSync(path.join(root,'docs')).filter(f=>f.endsWith('.md'));
const prose = file => read(file).replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm,'');
const slug = title => title.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replace(/ /g,'-');

for (const file of ['README.md','kit/reference/agents-conf.md',...docs.map(f=>'docs/'+f)]) {
  for (const [,link] of prose(file).matchAll(/\]\(([^)]+)\)/g)) {
    if (/^[a-z]+:/i.test(link)) continue;
    const [name,anchor] = link.split('#');
    const target = name ? path.join(path.dirname(file),name) : file;
    const label = file+' → '+link;
    assert.ok(fs.existsSync(path.resolve(root,target)),label);
    if (anchor && target.endsWith('.md')) {
      const headings = [...prose(target).matchAll(/^#{1,6} +(.+)$/gm)];
      assert.ok(headings.some(m=>slug(m[1])===decodeURIComponent(anchor)),label);
    }
  }
}

const help = (exe,...args) => execFileSync(exe,[...args,'--help'],{
  cwd:root,windowsHide:true,encoding:'utf8'
}).replace(/\r\n/g,'\n');
const ak = help(require('../kit/bin/gitbash')(),'kit/bin/ak');
for (const term of ['ak copilot','--reject','--unattended','guide <팩> <역할>','begin <id>'])
  assert.ok(ak.includes(term),term);
assert.match(help(process.execPath,'kit/bin/pack.js'),/guide <팩> <역할>/);
const workflow = help(process.execPath,'kit/bin/workflow.js');
assert.match(workflow,/check-challenge/);
const table = new Map();
for (const line of read('kit/reference/agents-conf.md').split('\n')) {
  const [,key,variable,values] = line.split('|').map(v=>v.trim());
  if (variable?.startsWith('WORKFLOW_')) {
    assert.equal(variable,'WORKFLOW_'+key.toUpperCase().replaceAll('-','_'));
    table.set(key,values.split(/,\s*/).sort());
  }
}
const options = new Map();
for (const [,key,values] of workflow.matchAll(/^([a-z-]+) ([a-z|]+)$/gm))
  options.set(key,values.split('|').sort());
assert.ok(options.size);
assert.deepEqual(options,table);

// 안내서에 나오는 세션 명령과 전문 팩 예시를 실제 설치 자료에 대조한다.
for (const file of ['README.md','docs/commands.md','docs/setup.md']) {
  for (const [,skill] of read(file).matchAll(/[/\$]ak:([a-z][a-z-]*)/g)) {
    assert.ok(fs.existsSync(path.join(root,'claude','skills',skill,'SKILL.md')),file+' → '+skill);
  }
}
const pack = require('../kit/bin/pack');
for (const file of ['docs/workflow.md','docs/commands.md','kit/WORKFLOW.md']) {
  for (const [,name,role] of read(file).matchAll(/ak pack guide ([a-z-]+) ([a-z-]+)/g))
    assert.ok(pack.validate(name).roles.includes(role),file+' → '+name+' '+role);
}
