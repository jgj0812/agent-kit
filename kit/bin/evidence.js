'use strict';
const fs = require('fs');
function redact(text) {
  return text
    .replace(/-----BEGIN [^-\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\r\n]*PRIVATE KEY-----|$)/g,'[비공개]')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi,'$1[비공개]@')
    .replace(/(\b(?:authorization|cookie|set-cookie)["']?[ \t]*:[ \t]*)[^\r\n]+/gi,'$1[비공개]')
    .replace(/(\b(?:bearer|basic)\s+)[\w.+/=-]+/gi,'$1[비공개]')
    .replace(/(\b(?:[\w-]*(?:token|secret|password|passwd|api[_-]?key)|pwd)["']?[ \t]*[:=][ \t]*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s&,;]+)/gi,'$1[비공개]')
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]+|AKIA[A-Z0-9]{16})/g,'[비공개]')
    .replace(/(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[이메일]')
    .replace(/\b(?:01[016789]|82[- ]?10)[- ]?\d{3,4}[- ]?\d{4}\b/g,'[전화번호]')
    .replace(/\b\d{6}-[1-4]\d{6}\b/g,'[개인번호]');
}
function clean(value) {
  return typeof value==='string' ? redact(value) : value;
}
// 이벤트 구조와 사용량 숫자는 그대로 두고 실제 문자열만 검사한다.
function event(line) {
  try {
    const parsed=JSON.parse(line);
    let changed=false;
    const result=JSON.stringify(parsed,(key,value)=>{
      if (typeof value!=='string') return value;
      const safe=/(?:authorization|cookie|token|secret|password|passwd|api[_-]?key)$/i.test(key)
        ? '[비공개]' : redact(value);
      if (safe!==value) changed=true;
      return safe;
    });
    return changed ? result : line;
  } catch { return redact(line); }
}
function sanitize(file) {
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat?.isFile() || stat.nlink!==1) return;
  const text=fs.readFileSync(file,'utf8');
  const result=file.endsWith('.jsonl') ? text.split('\n').map(event).join('\n') : redact(text);
  if (result!==text) fs.writeFileSync(file,result);
}
module.exports={redact,clean,event,sanitize};
if (require.main===module && process.argv[2]==='events') {
  const lines=require('readline').createInterface({input:process.stdin,crlfDelay:Infinity});
  lines.on('line',line=>console.log(event(line)));
} else if (require.main===module) {
  const input=fs.readFileSync(0,'utf8'), safe=redact(input);
  if (process.argv[2]==='check') {
    if (safe!==input) { console.error('민감정보 의심 값이 있습니다. 가린 뒤 다시 확인하세요.'); process.exitCode=1; }
  } else process.stdout.write(safe);
}
