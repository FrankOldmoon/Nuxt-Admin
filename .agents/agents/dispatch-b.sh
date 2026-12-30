#!/usr/bin/env bash
# dispatch-b.sh — 方案 B 的角色间直连派单（受 routing-pairs.txt 白名单约束）
#
# 用法:
#   dispatch-b.sh --from <role> --to <role> --task <task-file> [--session <sid>]
#   dispatch-b.sh --check --from <role> --to <role>      # 只校验授权关系，不派单
#
# 约束:
#   - 只能调用 .agents/agents/routing-pairs.txt 里明确授权的 (from, to) 配对；
#     否则拒绝并提示升级 ceo。
#   - 调用后向 .agents/agents/mailbox/INBOX.md 追加一行记录。
#   - 承接方不得在任务里再转派（链路上限 1 跳）。
set -euo pipefail
umask 077

ROOT=/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass
AGENTS_DIR="$ROOT/.agents/agents"
OC_SH="$HOME/.workbuddy/skills/opencode-local-control/scripts/oc.sh"
PAIRS="$AGENTS_DIR/routing-pairs.txt"
INBOX="$AGENTS_DIR/mailbox/INBOX.md"

FROM=""; TO=""; TASK=""; SESSION=""; CHECK=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) FROM="${2:?}"; shift 2;;
    --to) TO="${2:?}"; shift 2;;
    --task) TASK="${2:?}"; shift 2;;
    --session) SESSION="${2:?}"; shift 2;;
    --check) CHECK=1; shift;;
    *) echo "未知参数: $1" >&2; exit 2;;
  esac
done
[[ -n "$FROM" && -n "$TO" ]] || { echo "用法: dispatch-b.sh --from <role> --to <role> --task <task-file>" >&2; exit 2; }

# 1) 白名单校验
if ! grep -Ev '^\s*(#|$)' "$PAIRS" | awk -v a="$FROM" -v b="$TO" '$1==a && $2==b {found=1} END{exit !found}'; then
  echo "拒绝：($FROM -> $TO) 不在 routing-pairs.txt 白名单内。" >&2
  echo "请按 .agents/agents/routing.md 确认应找谁；表里没有或涉及范围/优先级/越界，请升级 ceo。" >&2
  exit 3
fi
if [[ "$CHECK" == "1" ]]; then echo "OK: ($FROM -> $TO) 已授权"; exit 0; fi

# 2) 任务单与角色文件校验
[[ -s "$TASK" && ! -L "$TASK" && -O "$TASK" ]] || { echo "拒绝：任务单必须是非空、本人拥有的普通文件：$TASK" >&2; exit 2; }
if [ -n "$(find "$TASK" -maxdepth 0 \( -perm -002 -o -perm -020 \) -print 2>/dev/null)" ]; then
  echo "拒绝：任务单不得为组或其他用户可写：$TASK" >&2; exit 2
fi
case "$TO" in
  subjects/*) ROLE_FILE="$AGENTS_DIR/$TO.md";;
  ceo) echo "拒绝：不能通过直连调用CEO（请走升级流程）" >&2; exit 2;;
  *) ROLE_FILE="$AGENTS_DIR/$TO.md";;
esac
[[ -s "$ROLE_FILE" && ! -L "$ROLE_FILE" ]] || { echo "拒绝：承接角色文件不存在或不可信：$ROLE_FILE" >&2; exit 2; }
[[ -f "$OC_SH" ]] || { echo "oc.sh 不存在：$OC_SH" >&2; exit 2; }
command -v jq >/dev/null || { echo "缺少 jq" >&2; exit 2; }

# 3) 注入角色文件 + 任务单（任务单里用户文应写明: 目标/允许路径/验收/禁止项/证据/原始 sessionID）
ROLE_TEXT="$(cat "$ROLE_FILE")"
TASK_TEXT="$(cat "$TASK")"
PROMPT="$(printf '%s\n\n%s\n\n%s\n%s\n' \
  "你是角色 ${TO}，由 ${FROM} 通过方案 B 能力路由直连呼叫（非 Codex 中转）。以下是你的完整角色文件，必须遵守：" \
  "$ROLE_TEXT" \
  "任务单（由 ${FROM} 发起；只可修改任务单允许路径；禁止再分派任何 Agent；禁止读取密钥；返回 sessionID、改动文件、实际命令/退出码/日志与未测项）：" \
  "$TASK_TEXT")"

LOG_FILE="$(mktemp "${TMPDIR:-/tmp}/oc-dispatch-b.ndjson.XXXXXX")"
ARGS=(run -d "$ROOT" --auto --json)
[ -n "$SESSION" ] && ARGS+=(-s "$SESSION")

echo "[dispatch-b] $FROM -> $TO | task=$TASK | log=$LOG_FILE" >&2
set +e
bash "$OC_SH" "${ARGS[@]}" "$PROMPT" | tee "$LOG_FILE"
RC=${PIPESTATUS[0]}
set -e

# 4) 结果校验（与CEO安全脚本口径一致：非空、逐行 JSON、无 error/异常、有最终文本）
STATUS="ok"
summary=""
if [[ $RC -ne 0 ]]; then STATUS="failed(rc=$RC)"; fi
if [[ "$STATUS" == "ok" ]]; then
  jq -es 'length > 0 and all(type == "object")' "$LOG_FILE" >/dev/null 2>&1 || STATUS="failed(bad-ndjson)"
  if [[ "$STATUS" == "ok" ]] && jq -es 'any(.[]; ((.type? // "") | tostring | test("error|fail|abort"; "i")) or (.error? != null) or ((.part.state.status? // "") == "error"))' "$LOG_FILE" >/dev/null; then
    STATUS="failed(error-event)"
  fi
  if [[ "$STATUS" == "ok" ]] && ! jq -es 'any(.[]; (.type? // "") == "text" and ((.part.text? // "") | length) > 0)' "$LOG_FILE" >/dev/null; then
    STATUS="failed(no-text)"
  fi
fi

# 5) 写总台收件箱（只追加一行）
NOW="$(date '+%Y-%m-%d %H:%M:%S')"
SAFE_TASK="$(basename "$TASK" | tr '|' '/')"
printf '| %s | %s -> %s | %s | %s |\n' "$NOW" "$FROM" "$TO" "$SAFE_TASK" "$STATUS" >> "$INBOX"
echo "[dispatch-b] 已记录到总台 $INBOX" >&2

[[ "$STATUS" == "ok" ]] || { echo "[dispatch-b] 派单未成功（${STATUS}），保留日志 ${LOG_FILE}" >&2; exit 1; }
echo "[dispatch-b] 完成（${FROM} -> ${TO}），日志 ${LOG_FILE}" >&2
