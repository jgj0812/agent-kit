#!/usr/bin/env bash
# Agent Kit installer for macOS / Linux / Git Bash
# Usage: bash install.sh [--register-codex-mcp]
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
KIT_DIR="$HOME/.agent-kit"
CLAUDE_DIR="$HOME/.claude"
CODEX_DIR="$HOME/.codex"

info() { printf '\033[36m[agent-kit]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[agent-kit]\033[0m %s\n' "$*"; }

for c in git claude codex; do command -v "$c" >/dev/null 2>&1 || warn "'$c' not found in PATH"; done

# 1. kit
mkdir -p "$KIT_DIR"
SAVED=""
[[ -f "$KIT_DIR/agents.conf" ]] && SAVED="$(cat "$KIT_DIR/agents.conf")"
cp -R "$SRC/kit/." "$KIT_DIR/"
[[ -n "$SAVED" ]] && printf '%s\n' "$SAVED" > "$KIT_DIR/agents.conf" && info "Kept your existing agents.conf"
chmod +x "$KIT_DIR/bin/"*.sh "$KIT_DIR/templates/project/.githooks/"*
info "Installed kit to $KIT_DIR"
[[ -f "$KIT_DIR/LOCAL.md" ]] || { cp "$KIT_DIR/LOCAL.template.md" "$KIT_DIR/LOCAL.md"; info "Created $KIT_DIR/LOCAL.md (global lessons)"; }

# 2. Claude Code subagents (전역) + 키트 스킬 원본
#    키트 규칙·스킬은 ak claude·ak codex·ak agy 로 연 세션에만 실린다 (conductor-launch.js). 그냥 claude·codex·agy 는 원래 동작 그대로.
mkdir -p "$CLAUDE_DIR/agents"
cp -R "$SRC/claude/agents/." "$CLAUDE_DIR/agents/"
info "Installed subagents to $CLAUDE_DIR/agents"
rm -rf "$KIT_DIR/skills"; mkdir -p "$KIT_DIR/skills"; cp -R "$SRC/claude/skills/." "$KIT_DIR/skills/"
chmod +x "$KIT_DIR/bin/ak" 2>/dev/null

# 3-1. Claude Code status line (usage display + records Claude rate limits)
SETTINGS="$CLAUDE_DIR/settings.json"; SL_CMD="bash \"$KIT_DIR/bin/statusline.sh\""
if [[ "${1:-}" != "--no-statusline" ]]; then
  if [[ ! -f "$SETTINGS" ]] || ! grep -q '"statusLine"' "$SETTINGS"; then
    if command -v node >/dev/null 2>&1; then
      SL_CMD="$SL_CMD" SETTINGS="$SETTINGS" node -e 'const fs=require("fs");const p=process.env.SETTINGS;let o={};try{o=JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){};o.statusLine={type:"command",command:process.env.SL_CMD};fs.writeFileSync(p,JSON.stringify(o,null,2))'
      info "Registered status line in $SETTINGS"
    else warn "node not found; status line not registered"; fi
  elif ! grep -q 'agent-kit' "$SETTINGS"; then warn "Existing status line kept. To record Claude usage call: $SL_CMD"; fi
fi

# 4. ak claude 용 키트 스킬 플러그인 + 1.23 까지의 전역 설치 정리 (~/.claude/CLAUDE.md 줄, 전역 스킬, ~/.codex/AGENTS.md 블록 등)
if command -v node >/dev/null 2>&1; then
  node "$KIT_DIR/bin/conductor-setup.js" claude
  node "$KIT_DIR/bin/conductor-setup.js" legacy
else warn "node not found: 나중에 node ~/.agent-kit/bin/conductor-setup.js claude 와 legacy 를 실행하세요"; fi

# 5. optional MCP
if [[ "${1:-}" == "--register-codex-mcp" ]]; then
  claude mcp add --scope user codex -- codex mcp-server && info "Registered Codex MCP server (user scope)"
fi

# 5-1. Codex 를 지휘자로도 (스킬·승인 훅·규칙)
if [[ "${*:-}" != *--no-codex-conductor* ]] && command -v codex >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  ans=y; [[ -t 0 && ! -f "$HOME/.codex/skills/spec/.agent-kit-skill" ]] && read -r -p "Codex 로도 지휘할 수 있게 설정할까요 (ak codex 용 스킬·승인 훅·안전 규칙)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then node "$KIT_DIR/bin/conductor-setup.js" codex; else info "건너뜀. 나중에: node ~/.agent-kit/bin/conductor-setup.js codex"; fi
fi
case ":$PATH:" in *":$KIT_DIR/bin:"*) ;; *) warn "ak 명령(키트 세션 시작: ak claude)을 쓰려면 PATH 에 추가: export PATH=\"\$HOME/.agent-kit/bin:\$PATH\" (~/.bashrc)";; esac

# 5-2. Antigravity(agy) 를 지휘자로도 (ak agy 용 키트 에이전트·승인 훅·권한 규칙)
if [[ "${*:-}" != *--no-agy-conductor* ]] && command -v agy >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  ans=y; [[ -t 0 ]] && ! grep -q 'agy-approve-hook.js' "$HOME/.gemini/config/hooks.json" 2>/dev/null && read -r -p "Antigravity(agy) 로도 지휘할 수 있게 설정할까요 (ak agy 용 키트 에이전트·승인 훅·안전 규칙)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then node "$KIT_DIR/bin/conductor-setup.js" agy; else info "건너뜀. 나중에: node ~/.agent-kit/bin/conductor-setup.js agy"; fi
fi

# 6. Context7 MCP (라이브러리 최신 문서) — 설치된 엔진 중 빠진 곳에
if [[ "${*:-}" != *--no-mcp* ]]; then
  missing="$(bash "$KIT_DIR/bin/mcp.sh" missing 2>/dev/null | tr '\n' ',' | sed 's/,$//')"
  if [[ -n "$missing" ]]; then
    ans=y; [[ -t 0 ]] && read -r -p "Context7 MCP(라이브러리 최신 문서)를 연결할까요? [$missing] [Y/n] " ans
    if [[ ! "$ans" =~ ^[nN] ]]; then bash "$KIT_DIR/bin/mcp.sh" setup context7 --engines "$missing"; else info "건너뜀. 나중에: Claude Code 에서 /mcp-setup"; fi
  fi
fi

info "Done (agent-kit $(cat "$KIT_DIR/VERSION" 2>/dev/null)). Check with /doctor in Claude Code; existing projects: /upgrade-project; new: empty folder -> ak -> /new-project. 키트 세션은 ak(엔진 고르기) 또는 ak claude·ak codex·ak agy 로 시작 (그냥 claude 등은 키트 없이 원래대로)"
