#!/bin/bash
# 视觉收敛链 · mock 批量生成执行器（codex exec + gpt-image-2）
# 顺序：ia-006 定调 → 其余 9 张带 ia-006 作 reference image（系列一致性，模板 §系列一致性条款）
set -uo pipefail
cd "$(dirname "$0")/../.."   # repo root
PROMPTS=docs/design/prompts
MOCKS=docs/design/mocks
LOG=docs/design/mocks/generation.log
mkdir -p "$MOCKS"
: > "$LOG"

gen() {
  local ia="$1"; shift
  local ref_args=("$@")
  local out="$MOCKS/${ia}-mock-v1.png"
  if [[ -s "$out" ]]; then echo "[skip] $out 已存在" | tee -a "$LOG"; return 0; fi
  local extra=""
  if [[ ${#ref_args[@]} -gt 0 ]]; then
    extra="Follow the visual style, spacing, chrome and component treatment of the reference image EXACTLY; change only the screen content per the spec below.

"
  fi
  echo "[gen] $ia $(date +%H:%M:%S)" | tee -a "$LOG"
  codex exec --skip-git-repo-check -s workspace-write "${ref_args[@]}" \
"${extra}$(cat "$PROMPTS/${ia}.txt")

任务：用 gpt-image-2 按上述 prompt 生成这张 UI mock 图片（1600px 宽、16:10），保存为 ${out}。只做生成与保存这一件事，不要修改任何其他文件。" >> "$LOG" 2>&1
  if [[ -s "$out" ]]; then echo "[ok]  $out" | tee -a "$LOG"; else echo "[FAIL] $ia（见 log）" | tee -a "$LOG"; fi
}

# 1) 定调屏
gen ia-006
REF="$MOCKS/ia-006-mock-v1.png"
REF_ARGS=()
[[ -s "$REF" ]] && REF_ARGS=(-i "$REF")

# 2) 其余 9 屏（带参考图）
for ia in ia-001 ia-003 ia-004 ia-005 ia-007 ia-008 ia-009 ia-010 ia-011; do
  gen "$ia" "${REF_ARGS[@]}"
done

echo "==== 汇总 ====" | tee -a "$LOG"
ls -la "$MOCKS"/*.png 2>/dev/null | tee -a "$LOG"
