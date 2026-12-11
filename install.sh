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

# 2. Claude Code skills + subagents
mkdir -p "$CLAUDE_DIR/skills" "$CLAUDE_DIR/agents"
cp -R "$SRC/claude/skills/." "$CLAUDE_DIR/skills/"
cp -R "$SRC/claude/agents/." "$CLAUDE_DIR/agents/"
info "Installed skills and subagents to $CLAUDE_DIR"
rm -rf "$KIT_DIR/skills"; mkdir -p "$KIT_DIR/skills"; cp -R "$SRC/claude/skills/." "$KIT_DIR/skills/"   # 다른 지휘자(Codex)용 원본
chmod +x "$KIT_DIR/bin/ak" 2>/dev/null

# 3. import workflow in user CLAUDE.md
touch "$CLAUDE_DIR/CLAUDE.md"
grep -qF '@~/.agent-kit/WORKFLOW.md' "$CLAUDE_DIR/CLAUDE.md" || { printf '\n# Agent Kit workflow\n@~/.agent-kit/WORKFLOW.md\n' >> "$CLAUDE_DIR/CLAUDE.md"; info "Added workflow import"; }
grep -qF '@~/.agent-kit/LOCAL.md' "$CLAUDE_DIR/CLAUDE.md" || { printf '@~/.agent-kit/LOCAL.md\n' >> "$CLAUDE_DIR/CLAUDE.md"; info "Added LOCAL.md import"; }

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

# 4. Codex global AGENTS.md block
mkdir -p "$CODEX_DIR"
touch "$CODEX_DIR/AGENTS.md"
START='<!-- agent-kit:start -->'; END='<!-- agent-kit:end -->'
TMP="$(mktemp)"
awk -v s="$START" -v e="$END" '$0==s{skip=1} !skip{print} $0==e{skip=0}' "$CODEX_DIR/AGENTS.md" > "$TMP"
{ cat "$TMP"; [[ -s "$TMP" ]] && echo; echo "$START"; cat "$KIT_DIR/WORKFLOW.md"; echo "$END"; } > "$CODEX_DIR/AGENTS.md"
rm -f "$TMP"
info "Updated agent-kit block in $CODEX_DIR/AGENTS.md"

# 5. optional MCP
if [[ "${1:-}" == "--register-codex-mcp" ]]; then
  claude mcp add --scope user codex -- codex mcp-server && info "Registered Codex MCP server (user scope)"
fi

# 5-1. Codex 를 지휘자로도 (스킬·승인 훅·규칙)
if [[ "${*:-}" != *--no-codex-conductor* ]] && command -v codex >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  ans=y; [[ -t 0 && ! -f "$HOME/.agents/skills/spec/.agent-kit-skill" ]] && read -r -p "Codex 로도 지휘할 수 있게 설정할까요 (스킬·승인 훅·안전 규칙)? [Y/n] " ans
  if [[ ! "$ans" =~ ^[nN] ]]; then node "$KIT_DIR/bin/conductor-setup.js" codex; else info "건너뜀. 나중에: node ~/.agent-kit/bin/conductor-setup.js codex"; fi
  case ":$PATH:" in *":$KIT_DIR/bin:"*) ;; *) warn "ak 명령을 쓰려면 PATH 에 추가: export PATH=\"\$HOME/.agent-kit/bin:\$PATH\" (~/.bashrc)";; esac
fi

# 5-2. Antigravity(agy) 를 지휘자로도 (승인 훅·권한 규칙·~/.gemini/GEMINI.md)
if [[ "${*:-}" != *--no-agy-conductor* ]] && command -v agy >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  ans=y; [[ -t 0 ]] && ! grep -q 'agy-approve-hook.js' "$HOME/.gemini/config/hooks.json" 2>/dev/null && read -r -p "Antigravity(agy) 로도 지휘할 수 있게 설정할까요 (승인 훅·안전 규칙·전역 규칙, 시작은 ak agy)? [Y/n] " ans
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

info "Done (agent-kit $(cat "$KIT_DIR/VERSION" 2>/dev/null)). Check with /doctor in Claude Code; existing projects: /upgrade-project; new: empty folder -> claude -> /new-project"
