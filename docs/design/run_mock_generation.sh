#!/bin/bash
# 视觉收敛链 · mock 批量生成执行器（codex exec + gpt-image-2）
# 顺序：ia-006 定调 → 其余 9 张带 ia-006 作 reference image。兼容 macOS bash 3.2。
set -o pipefail
cd "$(dirname "$0")/../.."
PROMPTS=docs/design/prompts
MOCKS=docs/design/mocks
LOG=docs/design/mocks/generation.log
mkdir -p "$MOCKS"

gen() {
  ia="$1"
  ref="${2:-}"
  out="$MOCKS/${ia}-mock-v1.png"
  if [ -s "$out" ]; then echo "[skip] $out 已存在" | tee -a "$LOG"; return 0; fi
  echo "[gen] $ia $(date +%H:%M:%S)" | tee -a "$LOG"
  task="$(cat "$PROMPTS/${ia}.txt")

任务：用 gpt-image-2 按上述 prompt 生成这张 UI mock 图片（1600px 宽、16:10）,保存为 ${out}。只做生成与保存这一件事,不要修改任何其他文件。"
  if [ -n "$ref" ] && [ -s "$ref" ]; then
    codex exec --skip-git-repo-check -s workspace-write \
"Follow the visual style, spacing, chrome and component treatment of the reference image EXACTLY; change only the screen content per the spec below.

$task" -i "$ref" >> "$LOG" 2>&1
  else
    codex exec --skip-git-repo-check -s workspace-write "$task" >> "$LOG" 2>&1
  fi
  if [ -s "$out" ]; then echo "[ok]  $out" | tee -a "$LOG"; else echo "[FAIL] $ia（见 log）" | tee -a "$LOG"; fi
}

if [ "${1:-}" = "--first" ]; then
  gen ia-006
  exit 0
fi

REF="$MOCKS/ia-006-mock-v1.png"
for ia in ia-001 ia-003 ia-004 ia-005 ia-007 ia-008 ia-009 ia-010 ia-011; do
  gen "$ia" "$REF"
done
echo "==== 汇总 ====" | tee -a "$LOG"
ls -la "$MOCKS"/*.png 2>/dev/null | tee -a "$LOG"
