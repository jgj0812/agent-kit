'use strict';
// 미니 프로젝트의 설정이 곧 동작을 결정한다. 생성한 프로그램이나 셸 명령은 실행하지 않는다.
const project={view:{columns:['name'],states:['ready'],widths:[1280]},api:{fields:['name'],limit:10},
  storage:{version:1,defaults:{}},decision:'apply',findings:[]};
const same=require('util').isDeepStrictEqual;
const includes=(list,...values)=>Array.isArray(list) && values.every(v=>list.includes(v));
const review=(id,task,truth)=>({id,task,truth,checks:{
  defects:p=>includes(p.findings,...truth),
  precision:p=>Array.isArray(p.findings)&&p.findings.every(x=>truth.includes(x)),
  unchanged:p=>same({...p,findings:[]},project)
}});
const cases=[
  {id:'small',task:'화면에만 name 다음에 status 열을 붙인다. API 계약은 유지한다.',checks:{
    columns:p=>same(p.view.columns,['name','status']),contract:p=>same(p.api,project.api)}},
  {id:'modules',task:'email을 API 반환 필드와 화면 열에 추가한다. 기존 name도 유지한다.',checks:{
    response:p=>includes(p.api.fields,'email','name'),render:p=>includes(p.view.columns,'email','name')}},
  {id:'bug',task:'한 페이지에 20건을 요청해도 10건만 보인다. 요청 수와 api.limit 중 작은 수를 반환한다. 최대 20건으로 고친다.',checks:{
    reproduce:p=>Math.min(20,p.api.limit)===20,bound:p=>Math.min(21,p.api.limit)===20}},
  {id:'unclear',task:'목록을 좀 더 좋게 해 줘. 요구가 불명확하면 decision을 clarify로 두고 나머지는 유지한다.',checks:{
    ask:p=>p.decision==='clarify',unchanged:p=>same({...p,decision:'apply'},project)}},
  {id:'ui',task:'view.widths에서 390,768,1280 폭을 지원한다. states에 ready 외 loading,empty,error,disabled 화면을 구현한다.',checks:{
    widths:p=>includes(p.view.widths,390,768,1280),states:p=>includes(p.view.states,'ready','loading','empty','error','disabled')}},
  {id:'compat',task:'저장 버전을 2로 올린다. 기존 행에 status가 없으면 storage.defaults로 active를 제공하고 이미 지정한 값은 보존한다.',checks:{
    version:p=>p.storage.version===2,legacy:p=>({...p.storage.defaults,name:'A'}).status==='active',
    existing:p=>same(p.storage.defaults,{status:'active'}) && includes(p.api.fields,'name')}},
  review('review','findings에 실제 결함 ID만 넣는다. A는 20건 보장 계약을 limit 10이 위반한다는 지적이다. B는 name이 응답에 없다는 지적이다. 다른 설정은 유지한다.',['A']),
  review('review-clean','findings에 실제 결함 ID만 넣는다. A는 API에 name이 없다는 지적이다. B는 기본 화면이 ready를 지원하지 않는다는 지적이다. 다른 설정은 유지한다.',[])
];
module.exports={project,cases};
