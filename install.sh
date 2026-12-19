#!/usr/bin/env bash
# AI공방 installer for macOS / Linux / Git Bash
# Usage: bash install.sh [--register-codex-mcp]
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
KIT_DIR="$HOME/.aigongbang"
CLAUDE_DIR="$HOME/.claude"
CODEX_DIR="$HOME/.codex"

info() { printf '\033[36m[AI공방]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[AI공방]\033[0m %s\n' "$*"; }

bash "$SRC/kit/bin/prerequisites.sh" install
if [[ " $* " == *" --check-only "* ]]; then exit 0; fi
node "$SRC/kit/bin/install-home.js"
snapshot=''
if [[ -f "$KIT_DIR/VERSION" ]]; then
  backup_tool="$SRC/kit/bin/install-backup.js"
  snapshot="$(node "$backup_tool" save)"
  trap 'node "$backup_tool" restore "$snapshot"' EXIT
fi

# 1. kit
mkdir -p "$KIT_DIR"
if [[ -f "$KIT_DIR/agents.conf" ]]; then
  for item in "$SRC/kit/"* "$SRC/kit/".[!.]* "$SRC/kit/"..?*; do
    [[ -e "$item" ]] || continue
    [[ "$item" == */agents.conf ]] || cp -R "$item" "$KIT_DIR/"
  done
  info "Kept your existing agents.conf"
else
  cp -R "$SRC/kit/." "$KIT_DIR/"
fi
chmod +x "$KIT_DIR/bin/"*.sh "$KIT_DIR/templates/project/.githooks/"* "$KIT_DIR/templates/project/.agents/hooks/"*.sh
if [[ -d "$SRC/kit/packs" ]]; then cp -R "$SRC/kit/packs" "$KIT_DIR/reference/"; fi
info "Installed kit to $KIT_DIR"
[[ -f "$KIT_DIR/LOCAL.md" ]] || { cp "$KIT_DIR/LOCAL.template.md" "$KIT_DIR/LOCAL.md"; info "Created $KIT_DIR/LOCAL.md (global lessons)"; }

# 2. Claude Code subagents (전역) + 키트 스킬 원본
#    키트 규칙·스킬은 ak claude·ak codex·ak agy 로 연 세션에만 실린다 (conductor-launch.js). 그냥 claude·codex·agy 는 원래 동작 그대로.
mkdir -p "$CLAUDE_DIR/agents"
agents_src="$SRC/engines/claude/agents"
[[ -d "$agents_src" ]] || agents_src="$SRC/claude/agents"
cp -R "$agents_src/." "$CLAUDE_DIR/agents/"
info "Installed subagents to $CLAUDE_DIR/agents"
skills_src="$SRC/skills"
[[ -d "$skills_src" ]] || skills_src="$SRC/claude/skills"
node "$KIT_DIR/bin/skill-sync.js" "$skills_src" "$KIT_DIR/skills"
chmod +x "$KIT_DIR/bin/ak" "$KIT_DIR/bin/agb" 2>/dev/null

# 4. ak claude 용 키트 스킬 플러그인 + 1.23 까지의 전역 설치 정리 (~/.claude/CLAUDE.md 줄, 전역 스킬, ~/.codex/AGENTS.md 블록 등)
node "$KIT_DIR/bin/conductor-setup.js" claude
if [[ " $* " == *" --no-statusline "* ]]; then opts=(--no-statusline); else opts=(--statusline); fi
node "$KIT_DIR/bin/conductor-setup.js" legacy "${opts[@]}"


# 5. optional MCP
if [[ " $* " == *" --register-codex-mcp "* ]]; then
  if command -v claude >/dev/null 2>&1; then
    claude mcp add --scope user codex -- codex mcp-server && info "Registered Codex MCP server (user scope)"
  else warn "claude CLI not found; skipped MCP registration"; fi
fi

# 5-1. Codex 를 지휘자로도 (스킬·승인 훅·규칙)
if [[ "${*:-}" != *--no-codex-conductor* ]] && command -v codex >/dev/null 2>&1; then
  cx_home="${CODEX_HOME:-$HOME/.codex}"
  ans=y; [[ -z "${CI:-}" && -t 0 && ! -f "$cx_home/skills/spec/.agent-kit-skill" ]] && read -r -p "Codex 로도 지휘할 수 있게 설정할까요 (ak codex 용 스킬·승인 훅·안전 규칙)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then
    node "$KIT_DIR/bin/conductor-setup.js" codex
    if [[ -z "${CI:-}" && -t 0 ]] && ! grep -qE 'default_mode_request_user_input[[:space:]]*=[[:space:]]*true' "$cx_home/config.toml" 2>/dev/null; then
      read -r -p "Codex 가 선택지 창(request_user_input, 개발 중 기능)으로 질문하게 할까요? [y/N] " ans3
      [[ "$ans3" =~ ^[yY] ]] && node "$KIT_DIR/bin/conductor-setup.js" codex --choices
    fi
  else info "건너뜀. 나중에: node ~/.aigongbang/bin/conductor-setup.js codex"; fi
fi
case ":$PATH:" in *":$KIT_DIR/bin:"*) ;; *) warn "ak 명령(키트 세션 시작: ak claude)을 쓰려면 PATH 에 추가: export PATH=\"\$HOME/.aigongbang/bin:\$PATH\" (~/.bashrc)";; esac

# 5-2. Antigravity(agy) 를 지휘자로도 (ak agy 용 키트 에이전트·승인 훅·권한 규칙)
if [[ "${*:-}" != *--no-agy-conductor* ]] && command -v agy >/dev/null 2>&1; then
  ans=y; [[ -z "${CI:-}" && -t 0 ]] && ! grep -q 'agy-approve-hook.js' "$HOME/.gemini/config/hooks.json" 2>/dev/null && read -r -p "Antigravity(agy) 로도 지휘할 수 있게 설정할까요 (ak agy 용 키트 에이전트·승인 훅·안전 규칙)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then node "$KIT_DIR/bin/conductor-setup.js" agy; else info "건너뜀. 나중에: node ~/.aigongbang/bin/conductor-setup.js agy"; fi
fi

# 5-3. GitHub Copilot 을 지휘자로도 (ak copilot 용 세션 전용 플러그인 — 전역 ~/.copilot 무오염)
if [[ "${*:-}" != *--no-copilot-conductor* ]] && command -v copilot >/dev/null 2>&1; then
  ans=y; [[ -z "${CI:-}" && -t 0 ]] && [[ ! -f "$KIT_DIR/copilot-plugin/plugin.json" ]] && read -r -p "GitHub Copilot 으로도 지휘할 수 있게 설정할까요 (ak copilot 용 세션 전용 플러그인)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then node "$KIT_DIR/bin/conductor-setup.js" copilot; else info "건너뜀. 나중에: node ~/.aigongbang/bin/conductor-setup.js copilot"; fi
fi

# 6. Context7 MCP (라이브러리 최신 문서) — 설치된 엔진 중 빠진 곳에
if [[ "${*:-}" != *--no-mcp* && -z "${CI:-}" && -t 0 ]]; then
  missing="$(bash "$KIT_DIR/bin/mcp.sh" missing 2>/dev/null | tr '\n' ',' | sed 's/,$//')"
  if [[ -n "$missing" ]]; then
    ans=y; [[ -z "${CI:-}" && -t 0 ]] && read -r -p "Context7 MCP(라이브러리 최신 문서)를 연결할까요? [$missing] [Y/n] " ans
    if [[ ! "$ans" =~ ^[nN] ]]; then bash "$KIT_DIR/bin/mcp.sh" setup context7 --engines "$missing"; else info "건너뜀. 나중에: ak 세션에서 /ak:doctor mcp"; fi
  fi
fi

if [[ -n "${snapshot:-}" ]]; then
  trap - EXIT
  node "$backup_tool" discard "$snapshot"
fi
if [[ -z "${CI:-}" && -t 0 ]]; then AGENT_KIT_HOME="$KIT_DIR" bash "$KIT_DIR/bin/team.sh" auto || true; fi
info "Done (AI공방 $(cat "$KIT_DIR/VERSION" 2>/dev/null)). Check with ak claude/agy/copilot -> /ak:doctor (ak codex -> \$ak:doctor); existing projects: /ak:upgrade-project; new: empty folder -> ak -> /ak:new-project. 키트 세션은 ak(엔진 고르기) 또는 ak claude·ak codex·ak agy·ak copilot 로 시작 (그냥 claude 등은 키트 없이 원래대로)"

info "감지한 엔진으로 팀 추천 보기: ak team auto"
