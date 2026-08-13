# PRODUCT_PLAN_SPEC — 媒措Moving

本文件是 `X-09-PLAN` 的审核入口。完整且唯一的产品规格正文见 [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md)，并与本文件一起构成 PLAN 输出；评审与用户确认均以两者当前内容为准。

## 审核范围

- 品牌：媒措Moving，独立产品身份。
- 创作：保留 `universal`、`drama_gen`、`redraw`、`talking_head`、`ecommerce` 五类入口，真实对话/生成，完整项目、任务、产物、画布浏览、素材、文件、多take和导出链路。
- 商业：会员、积分、计费继承 CreatorOS/Growth规则；渠道完全采用Growth代理审核、授权商品、阶梯批采、数字库存和进销差价；邀请零资金影响。
- 权威：Growth、Activity、Moving各自单写，链动首期为两类卡密与人工凭据，无伪Webhook。
- 交付：Windows x64与macOS Apple Silicon，同一release set的跨项目program gate。

## 需求、流程、模型与验收

审核者必须读取 [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md) 中的 `FR-001..022`、`NFR-001..010`、`FLOW-001..012`、`ENT-001..013`、`IA-001..010`、`HARD-001..010`、`ASM-001..008` 与 `AC-001..012`，本入口不复制这些稳定ID的正文，避免产生第二份产品真相。

本轮规格收紧两条不可变约束：

- 链动软件购买码与 AI 充值码不是同一实体、存储或接口；购买码只能一对一兑换预配的 Activity 正式激活码，并可沿唯一零售订单完成退款/撤权追溯。
- 0.8.11 既有项目只在可恢复副本上迁移或只读导入，禁止原地覆盖；历史路径/产物/会话/任务和未知损坏条目的诊断结果必须可验证。
