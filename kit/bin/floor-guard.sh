#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 품질 바닥(floor) 감시: 테스트를 통과시키려고 기준을 몰래 낮추는 변경을 diff 에서 기계적으로 찾는다.
# (Addy Osmani agent-skills 의 constraint-driven-development "Floor" 를 키트에 맞춘 것)
#
#   floor-guard.sh [--base <ref>] [--head <ref>] [--json]     (기본: main...HEAD, 현재 폴더의 저장소)
#   floor-guard.sh --base <ref> --staged                      커밋 전: 기준과 스테이징된 내용(git add 한 것)을 비교
#
# 찾는 것 (추가된 줄만 본다):
#   suppress  검사 끄기 주석: @ts-ignore, @ts-nocheck, eslint-disable, # noqa, # type: ignore, #[allow(..)], //nolint, @SuppressWarnings
#   stub      빈 구현: "not implemented" 예외, todo!(), unimplemented!(), raise NotImplementedError, panic("TODO..."), 빈 catch/except
#   skip      테스트 건너뛰기·하나만 돌리기: .skip( .only( xit( fit( @Disabled #[ignore] @pytest.mark.skip t.Skip( it.todo(
#   secret    비밀값처럼 보이는 것: 개인 키, AWS 키, "password = '...'" 같은 하드코딩
#   bar       기준 파일 변경 (확인 필요): lint·타입·커버리지 설정, CONSTRAINTS.md
# 예외: CONSTRAINTS.md 의 "## 예외" 표 (| ID | 규칙 | 경로 | 이유 | 만료 |). 규칙 칸은 위 종류 이름(suppress 등), 경로는 glob.
# 종료코드: 0 문제 없음 / 1 위반 (되돌려 고칠 것) / 10 확인 필요만 있음 (bar) / 2 사용법 오류
set -uo pipefail
BASE=""; HEAD_REF="HEAD"; JSON=0; STAGED=0
while [[ $# -gt 0 ]]; do case "$1" in
  --base) [[ $# -ge 2 ]] || { echo "--base 뒤에 기준이 필요합니다" >&2; exit 2; }; BASE="$2"; shift;;
  --head) [[ $# -ge 2 ]] || { echo "--head 뒤에 대상이 필요합니다" >&2; exit 2; }; HEAD_REF="$2"; shift;;
  --json) JSON=1;; --staged) STAGED=1;;
  -h|--help) sed -n '4,16p' "$0" | sed 's/^# \{0,1\}//'; exit 0;; *) echo "알 수 없는 옵션: $1" >&2; exit 2;; esac; shift; done
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "git 저장소 안에서 실행하세요" >&2; exit 2; }
MAIN="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
if [[ -z "$BASE" ]]; then
  MB="main"; [[ -f "$MAIN/.agents/project.conf" ]] && MB="$(tr -d '\r' < "$MAIN/.agents/project.conf" | sed -n 's/^MAIN_BRANCH="\{0,1\}\([^"]*\)"\{0,1\}/\1/p' | head -1)"
  BASE="${MB:-main}"
fi
RANGE="$BASE...$HEAD_REF"; DIFF=(diff "$RANGE")
(( STAGED )) && { RANGE="$BASE..(스테이징)"; DIFF=(diff --cached "$BASE"); }
git rev-parse --verify -q "$BASE" >/dev/null || { echo "기준 브랜치 '$BASE' 가 없습니다" >&2; exit 2; }

# 예외 표 읽기: "규칙<TAB>경로glob<TAB>만료"
EXC="$(mktemp)"; trap 'rm -f "$EXC"' EXIT
CF=""; for c in "$ROOT/CONSTRAINTS.md" "$MAIN/CONSTRAINTS.md"; do [[ -f "$c" ]] && { CF="$c"; break; }; done
if [[ -n "$CF" ]]; then
  tr -d '\r' < "$CF" | awk -F'|' '/<!--/{cm=1} cm{ if (/-->/) cm=0; next } /^## 예외|^## Exceptions/{on=1; next} /^## /{on=0} on && NF>=6 && $2 !~ /ID|---/ {
    gsub(/^ +| +$/, "", $3); gsub(/^ +| +$/, "", $4); gsub(/`/, "", $4); gsub(/^ +| +$/, "", $6); print $3 "\t" $4 "\t" $6 }' > "$EXC"
fi
today="$(date +%Y-%m-%d)"
excepted() {   # $1 규칙, $2 파일
  local r p e
  while IFS=$'\t' read -r r p e; do
    [[ "$r" == "$1" || "$r" == "*" ]] || continue
    [[ -n "$e" && "$e" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$e" < "$today" ]] && continue   # 만료됨
    # shellcheck disable=SC2053
    [[ "$2" == $p || "$2" == ${p%/\*\*}/* ]] && return 0
  done < "$EXC"
  return 1
}

# 추가된 줄: "파일<TAB>줄번호<TAB>내용"
ADDED="$(git -c core.quotePath=false "${DIFF[@]}" -U0 --no-color --diff-filter=AM 2>/dev/null | awk '
  /^\+\+\+ b\// { f=substr($0,7); next }
  /^@@/ { match($0, /\+[0-9]+/); n=substr($0, RSTART+1, RLENGTH-1)+0; next }
  /^\+/ && f!="" { print f "\t" n "\t" substr($0,2); n++ }')"

declare -a FOUND=()
add() { FOUND+=("$1"$'\t'"$2"$'\t'"$3"$'\t'"$4"); }   # 종류, 파일, 줄, 내용
while IFS=$'\t' read -r f n line; do
  [[ -z "$f" ]] && continue
  case "$f" in *.md|*.txt|*.lock|*.svg|*/CHANGELOG*|specs/*|docs/*|.agents/*) continue;; esac
  kind=""
  if   grep -qE '@ts-(ignore|nocheck|expect-error)|eslint-disable|biome-ignore|#[[:space:]]*noqa|#[[:space:]]*type:[[:space:]]*ignore|#[[:space:]]*pylint:[[:space:]]*disable|#!?\[allow\(|//[[:space:]]*nolint|@SuppressWarnings|#pragma warning disable|// ?NOSONAR|swiftlint:disable|rubocop:disable' <<<"$line"; then kind=suppress
  elif grep -qiE "throw new Error\(['\"\`](not implemented|todo)|\btodo!\(|\bunimplemented!\(|raise NotImplementedError|panic\(\"(todo|not implemented)|catch[[:space:]]*(\([^)]*\))?[[:space:]]*\{[[:space:]]*\}|except[^:]*:[[:space:]]*pass[[:space:]]*$|NotImplementedException" <<<"$line"; then kind=stub
  elif grep -qE '\b(it|test|describe|context|suite)\.(skip|only|todo)\(|\b(xit|xdescribe|fit|fdescribe)\(|@Disabled|@Ignore\b|#\[ignore\]|@pytest\.mark\.(skip|xfail)|\bt\.Skip(Now|f)?\(|\.skip\(\)|test\.fixme\(' <<<"$line"; then kind=skip
  elif grep -qE -- '-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|([^A-Za-z0-9_]|^)(gh[pou]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|sk-(ant|proj)-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|sk_live_[0-9A-Za-z]{24,})|(password|passwd|secret|api[_-]?key|token)[[:space:]]*[:=][[:space:]]*['"'"'"][^'"'"'"$ {]{8,}['"'"'"]' <<<"$line" \
       && ! grep -qiE 'example|dummy|test|fake|changeme|xxx' <<<"$line"; then kind=secret
  fi
  [[ -z "$kind" ]] && continue
  excepted "$kind" "$f" && continue
  add "$kind" "$f" "$n" "$(sed -E 's/^[[:space:]]+//' <<<"$line" | cut -c1-140)"
done <<<"$ADDED"

# 기준 파일 변경 (확인 필요)
while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$(basename "$f")" in
    CONSTRAINTS.md|.eslintrc*|eslint.config.*|biome.json*|tsconfig*.json|.ruff.toml|ruff.toml|pyproject.toml|setup.cfg|mypy.ini|.flake8|clippy.toml|.clippy.toml|rustfmt.toml|.golangci*|vitest.config.*|jest.config.*|.nycrc*|codecov.yml|.coveragerc|phpstan.neon*|.rubocop.yml|Cargo.toml|package.json) ;;
    *) continue;;
  esac
  rem="$(git -c core.quotePath=false "${DIFF[@]}" -U0 --no-color -- "$f" 2>/dev/null | awk '/^-[^-]/{s=substr($0,2); if(tolower(s) ~ /strict|lint|warn|error|deny|coverage|threshold|ignore|noimplicit|rules|allow|level|max|min|clippy/ && n<3){printf "%s ", s; n++}}')"
  added_rules="$(git -c core.quotePath=false "${DIFF[@]}" -U0 --no-color -- "$f" 2>/dev/null | awk '/^\+[^+]/{s=substr($0,2); if(tolower(s) ~ /"off"|: *0([^0-9]|$)|false|allow|ignore|warn"/ && n<3){printf "%s ", s; n++}}')"
  [[ -z "$rem$added_rules" ]] && continue
  excepted bar "$f" && continue
  add bar "$f" "-" "기준 설정이 바뀜: ${rem:+삭제[$rem] }${added_rules:+추가[$added_rules]}"
done < <(git -c core.quotePath=false "${DIFF[@]}" --name-only --diff-filter=AMD 2>/dev/null)

label() { case "$1" in suppress) echo "검사 끄기";; stub) echo "빈 구현";; skip) echo "테스트 건너뛰기";; secret) echo "비밀값 의심";; bar) echo "기준 파일 변경";; esac; }
viol=0; bar=0
for x in "${FOUND[@]+"${FOUND[@]}"}"; do [[ "${x%%$'\t'*}" == bar ]] && bar=$((bar+1)) || viol=$((viol+1)); done
if (( JSON )); then
  printf '['; first=1
  for x in "${FOUND[@]+"${FOUND[@]}"}"; do IFS=$'\t' read -r k f n l <<<"$x"; [[ $first == 1 ]] || printf ','; first=0
    printf '%s' "$(node -e 'process.stdout.write(JSON.stringify({kind:process.argv[1],file:process.argv[2],line:process.argv[3],text:process.argv[4]}))' "$k" "$f" "$n" "$l" 2>/dev/null || printf '{"kind":"%s","file":"%s","line":"%s","text":""}' "$k" "${f//\"/\\\"}" "$n")"; done; printf ']\n'
else
  if (( viol + bar == 0 )); then echo "✔ 품질 바닥 위반 없음 ($RANGE)"; else
    echo "품질 바닥 검사 ($RANGE): 위반 $viol, 확인 필요 $bar"
    for x in "${FOUND[@]}"; do IFS=$'\t' read -r k f n l <<<"$x"; printf '  %s %-14s %s:%s  %s\n' "$([[ $k == bar ]] && echo '⚠' || echo '✖')" "$(label "$k")" "$f" "$n" "$l"; done
    (( viol > 0 )) && echo "  → 고칠 것: 검사를 끄지 말고 원인을 고친다. 정말 필요하면 CONSTRAINTS.md 의 \"## 예외\" 표에 이유·만료일과 함께 적는다 (사용자 결정)."
  fi
fi
(( viol > 0 )) && exit 1
(( bar > 0 )) && exit 10
exit 0
