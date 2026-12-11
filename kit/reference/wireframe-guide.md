# 와이어프레임 작성 규칙

화면설계서의 와이어프레임은 **저충실도(lo-fi) HTML 한 파일**로 만든다. 디자인 시안이 아니라 "무엇이 어디에 있고 어떻게 움직이는지"를 합의하는 용도다.

## 규칙
- 파일: `docs/design/screens/wireframes/SCR-xxx.html`, 외부 파일·CDN·이미지 없이 한 파일로 끝낸다 (오프라인에서 브라우저로 바로 열림).
- 회색조만 쓴다. 폰트는 시스템 기본. 실제 브랜드 색·아이콘·사진을 넣지 않는다.
- 대상 기기 크기로 틀을 잡는다: 모바일 390×844, 태블릿 820×1180, 데스크톱 1280×800 (프로젝트 대상 플랫폼 기준).
- 구성 요소마다 **번호 표식**(①②③…)을 붙이고, 화면설계서 "구성 요소" 표의 번호와 맞춘다.
- 실제 문구(버튼 이름, 안내 문구, 오류 메시지)는 확정된 것이면 그대로 쓰고, 미정이면 `[미정: 설명]`.
- 상태별 화면(비어 있음 / 불러오는 중 / 오류)은 상단 탭 버튼으로 전환해 볼 수 있게 한다.
- 화면 전환 링크는 다른 와이어프레임 파일로 실제 `<a href>` 연결한다 (흐름을 클릭해 볼 수 있게).
- 플랫폼 관례를 따른다 (예: 모바일 하단 탭, 데스크톱 메뉴바·사이드바, 다이얼로그 위치).

## 골격 예시
```html
<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>SCR-001 로그인 (wireframe)</title>
<style>
  body{font-family:system-ui,sans-serif;background:#eee;margin:0;padding:16px;color:#222}
  .bar{margin-bottom:12px} .bar button{margin-right:4px}
  .frame{width:390px;min-height:844px;background:#fff;border:2px solid #999;position:relative;padding:16px;box-sizing:border-box}
  .box{border:1px dashed #888;padding:10px;margin:8px 0;position:relative;background:#fafafa}
  .n{position:absolute;top:-10px;left:-10px;background:#333;color:#fff;border-radius:50%;width:20px;height:20px;font-size:12px;display:flex;align-items:center;justify-content:center}
  .state{display:none} .state.on{display:block}
</style></head><body>
<div class="bar">상태:
  <button onclick="show('normal')">기본</button><button onclick="show('error')">오류</button>
</div>
<div class="frame">
  <div class="state on" id="normal">
    <div class="box"><span class="n">1</span>이메일 입력</div>
    <div class="box"><span class="n">2</span>비밀번호 입력</div>
    <div class="box"><span class="n">3</span><a href="SCR-002.html">[로그인] 버튼 → SCR-002</a></div>
  </div>
  <div class="state" id="error">
    <div class="box"><span class="n">4</span>오류 문구: "이메일 또는 비밀번호가 올바르지 않습니다."</div>
  </div>
</div>
<script>function show(id){document.querySelectorAll('.state').forEach(e=>e.classList.toggle('on',e.id===id))}</script>
</body></html>
```
