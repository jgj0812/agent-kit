#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 리뷰 프롬프트에 붙일 "추가 점검" 블록을 만든다. /review 스킬이 프롬프트 파일 끝에 붙인다.
#   review-lenses.sh --base <ref> --head <ref> [--list]
# 들어가는 것:
#   1) 품질 바닥 검사 결과 (floor-guard.sh)
#   2) 변경 종류에 맞는 전문 체크리스트 (Addy Osmani agent-skills, MIT): 보안 / 성능 / 접근성 / 테스트 패턴
#      diff 의 파일 종류와 추가된 줄의 낱말로 고른다. 최대 REVIEW_LENS_MAX(기본 3)개
#   3) 프로젝트 CONSTRAINTS.md 의 기준 표
# --list: 어떤 관점을 왜 골랐는지만 출력
set -uo pipefail
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"; REF="$KIT_DIR/reference/agent-skills"
BASE="main"; HEAD_REF="HEAD"; LIST=0
while [[ $# -gt 0 ]]; do case "$1" in --base) BASE="$2"; shift;; --head) HEAD_REF="$2"; shift;; --list) LIST=1;; esac; shift; done
[[ -f "$KIT_DIR/agents.conf" ]] && source <(tr -d '\r' < "$KIT_DIR/agents.conf")
RANGE="$BASE...$HEAD_REF"
FILES="$(git -c core.quotePath=false diff --name-only "$RANGE" 2>/dev/null)"
ADDED="$(git -c core.quotePath=false diff -U0 --no-color "$RANGE" 2>/dev/null | grep -E '^\+[^+]' | cut -c2- )"
has_file() { grep -qiE "$1" <<<"$FILES"; }
has_text() { grep -qiE "$1" <<<"$ADDED"; }

declare -a LENS=() WHY=()
pick() { LENS+=("$1"); WHY+=("$2"); }
# 보안: 인증·권한·입력·저장·외부 연동
if has_file '(auth|login|session|token|password|crypto|permission|admin|middleware|upload|webhook|secret|cors|csp|security)' \
   || has_text '(password|passwd|token|jwt|session|cookie|csrf|cors|bcrypt|argon|hash\(|sign\(|verify\(|authoriz|authent|permission|role|req\.(body|query|params)|request\.(form|args|json)|innerHTML|dangerouslySetInnerHTML|eval\(|exec\(|subprocess|child_process|SELECT .* FROM|format!\(".*(SELECT|INSERT|UPDATE|DELETE)|\$\{.*\}.*(WHERE|INSERT)|upload|multipart|redirect\()'; then
  pick security "인증·권한·입력 처리·쿼리·업로드 같은 보안 민감 코드가 바뀜"
fi
# 성능: 쿼리·반복·캐시·대량 처리
if has_file '\.(tsx|jsx|vue|svelte|html|astro|css|scss)$' || has_file '(migration|\.sql$|repository|repo\.|query|cache|worker|job|batch|index)' \
   || has_text '(SELECT |JOIN |GROUP BY|ORDER BY|CREATE INDEX|\.findMany|\.findAll|for .* in .*:|\.forEach\(|\.map\(.*await|await .* for |Promise\.all|useEffect|useMemo|useCallback|setInterval|paginat|LIMIT |OFFSET |bulk|batch|cache|N\+1|\.clone\(\)|Vec::with_capacity|collect::<)'; then
  pick performance "화면 또는 쿼리·반복 처리·캐시·대량 처리 코드가 바뀜"
fi
# 접근성: 화면
if has_file '\.(tsx|jsx|vue|svelte|html|astro|css|scss)$'; then
  pick accessibility "화면(UI) 파일이 바뀜"
fi
# 테스트 패턴: 테스트 파일이 이 diff 에 있음
if has_file '(\.test\.|\.spec\.|_test\.|/tests?/|test_[^/]*\.py$|Tests?\.[a-z]+$)'; then
  pick testing-patterns "테스트 파일이 바뀜 — 테스트가 동작을 실제로 검증하는지"
fi
MAX="${REVIEW_LENS_MAX:-3}"
LENS=("${LENS[@]:0:$MAX}"); WHY=("${WHY[@]:0:$MAX}")

if (( LIST )); then
  for i in "${!LENS[@]}"; do echo "${LENS[$i]}: ${WHY[$i]}"; done
  [[ ${#LENS[@]} -eq 0 ]] && echo "(전문 관점 없음)"
  exit 0
fi

echo
echo "---"
echo "## 추가 점검 (키트가 붙임)"
echo
echo "### 품질 바닥 검사 결과"
fg="$(bash "$KIT_DIR/bin/floor-guard.sh" --base "$BASE" --head "$HEAD_REF" 2>&1)"; rc=$?
echo '```'; echo "$fg"; echo '```'
case $rc in
  1) echo "위반이 남아 있다. 각 항목이 정당한지(예외 표에 있어야 함) 판단하고, 정당하지 않으면 '반드시 수정'에 넣는다.";;
  10) echo "기준 파일이 바뀌었다. 기준을 낮춘 것인지 판단해 '반드시 수정' 또는 '제안'에 넣는다.";;
esac
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"
if [[ -f "$ROOT/CONSTRAINTS.md" ]]; then
  echo
  echo "### 프로젝트 품질 기준 (CONSTRAINTS.md)"
  tr -d '\r' < "$ROOT/CONSTRAINTS.md" | awk '/<!--/{cm=1} cm{ if (/-->/) cm=0; next } /^## 숫자로 강제|^## 예외/{on=1} /^## 재기만/{on=0} on' | head -40
fi
if [[ ${#LENS[@]} -gt 0 ]]; then
  echo
  echo "### 전문 관점 체크리스트"
  echo "아래 체크리스트 중 **이 diff 에 해당하는 항목만** 확인하고, 결과를 최종 메시지의 \`## 관점별 점검\` 절에 관점마다 1~5줄로 적는다 (해당 없는 항목은 적지 않는다). 확인 근거가 분명한 문제만 '반드시 수정'에 넣는다."
  for i in "${!LENS[@]}"; do
    f="$REF/${LENS[$i]}-checklist.md"; [[ -f "$f" ]] || f="$REF/${LENS[$i]}.md"
    [[ -f "$f" ]] || continue
    echo
    echo "#### 관점: ${LENS[$i]} — ${WHY[$i]}"
    case "${LENS[$i]}" in
      performance) echo "같은 조건의 변경 전후 측정값과 단위를 대조한다. 자료가 부족하면 성능 변화는 미검증으로 남긴다.";;
      accessibility) echo "자동 검사 결과와 키보드 이동·포커스·읽기 순서·모션 감소 수동 확인을 구분하고 확인하지 못한 항목을 명시한다.";;
    esac
    grep -v '^<!-- 출처' "$f"
  done
  echo
  echo "(체크리스트 출처: Addy Osmani, agent-skills — MIT)"
fi
