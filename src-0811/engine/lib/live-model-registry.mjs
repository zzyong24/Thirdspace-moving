import { fetchRelayPricing } from "./model-access.mjs";
import { applyRelayPricing } from "./task-registry.mjs";

// 编排器在报价/确认之前刷新实时模型价格，并把中转站新增视频模型灌入动态能力表。
// 失败只返回警告：真正付费提交前 gen-video 还会再次执行账号可见性和能力预检。
export async function refreshRelayVideoRegistry({ base = process.env.FANZI_BASE_URL || "", timeoutMs = 10_000 } = {}) {
  if (!String(base || "").trim()) return { ok: false, changed: [], warning: "未配置中转站地址" };
  try {
    const pricing = await fetchRelayPricing({ base, timeoutMs });
    return { ok: true, changed: applyRelayPricing(pricing), pricing };
  } catch (error) {
    return { ok: false, changed: [], warning: String(error?.message || error || "实时模型价格不可用") };
  }
}
