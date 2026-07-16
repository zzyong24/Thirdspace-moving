import { describe, expect, it } from "vitest";
import {
  ASSET_STATUS_LABEL,
  PROMPT_SOURCE_LABEL,
  TASK_STATUS_LABEL,
  formatCny,
} from "./vocabulary";

describe("formatCny（UI_RULES §4 花费格式）", () => {
  it("两位小数 + ¥ 前缀", () => {
    expect(formatCny(3.2)).toBe("¥3.20");
    expect(formatCny(0)).toBe("¥0.00");
    expect(formatCny(50)).toBe("¥50.00");
  });

  it("四舍五入到分", () => {
    expect(formatCny(3.456)).toBe("¥3.46");
    expect(formatCny(3.444)).toBe("¥3.44");
  });

  it("非法输入按 0 处理，不出现 ¥NaN", () => {
    expect(formatCny(Number.NaN)).toBe("¥0.00");
    expect(formatCny(Number.POSITIVE_INFINITY)).toBe("¥0.00");
  });
});

describe("状态词汇表（UI_RULES §4 唯一定义处）", () => {
  it("任务状态六态中文文案", () => {
    expect(TASK_STATUS_LABEL).toEqual({
      PENDING: "排队中",
      RUNNING: "生成中",
      SUCCEEDED: "已完成",
      FAILED: "失败",
      CANCELLED: "已取消",
      EXPIRED: "已过期",
    });
  });

  it("资产状态与提示词来源文案", () => {
    expect(ASSET_STATUS_LABEL.DRAFT).toBe("草稿");
    expect(ASSET_STATUS_LABEL.LOCKED).toBe("已锁定");
    expect(PROMPT_SOURCE_LABEL).toEqual({
      compile: "编译",
      polish: "润色",
      review: "审核",
      manual: "手改",
    });
  });
});
