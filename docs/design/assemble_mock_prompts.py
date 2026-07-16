#!/usr/bin/env python3
"""
UI mock prompt 装配器（v3-3 视觉收敛链 · UI_MOCK_PROMPT_TEMPLATE.md 结构）。
数据来源纪律：tokens ← UI_RULES.md；页面目的/布局/控件文案 ← PAGE_SPEC.md（binding 表逐字）；
示例数据 ← MOCK_DATA_SPEC.md §1。agent 不自由发挥；改 prompt = 改本装配器（可审计可复跑）。
输出：docs/design/prompts/<ia-id>.txt
"""
import pathlib

OUT = pathlib.Path(__file__).parent / "prompts"
OUT.mkdir(exist_ok=True)

HEADER = """High-fidelity UI mockup, flat design, no device frame, no watermark.

[Use case] desktop app screen mockup for an AI comic-drama production pipeline studio (漫剧制作编排控制台 manju-studio).
[Canvas] 16:10 landscape, 1600px wide. Single screen, full-bleed, no surrounding background."""

# UI_RULES §2 布局骨架（除 IA-001 外所有页共用；文案取自 PAGE_SPEC/MOCK_DATA_SPEC）
SHELL = """Left sidebar (224px, white surface #ffffff with 1px right border #e6e8f0): vertical pipeline nav items "剧本" "资产" "分镜" "提示词" "生成" "导出", each with a small soft-background progress badge ("已完成" green on #ecfdf3 / "进行中" purple on #f2efff / "未开始" gray / "有告警" amber on #fffaeb); bottom pinned item "设置". Header (72px, white): left project title "雾都新娘 · 第 3 集" (18px semibold), right side task widget text "3 个生成中 · 累计 ¥42.80" (amber #b45309 tabular digits) and a thin budget bar labeled "¥42.80 / ¥120.00". Far right edge: collapsed AI assistant rail (28px) with a sparkle icon."""

DESIGN_SYSTEM = """[Design system — MUST MATCH EXACTLY]
  - Background #f8f9fc; surface #ffffff; brand purple #6d4aff (accents/primary buttons/selected states ONLY —
    large areas stay white/gray); brand-soft #f2efff for selected/highlight backgrounds
  - Status badges: dark text on same-hue soft background (success #12b76a on #ecfdf3, warning #f79009 on #fffaeb,
    danger #f04438 on #fef3f2, info #2e90fa on #eff8ff), never large color blocks
  - Money/budget color: amber #b45309 on soft #fffbeb ONLY for all amounts/estimates/budget bars, tabular numbers
  - Text #171a25 / secondary #667085 / tertiary #98a2b3
  - Typography: Noto Sans SC feel, base 14px with dense 12-13px small text, tabular numbers for IDs and amounts
  - Radius: controls 8px, cards 12px, panels 16px; borders 1px #e6e8f0, near-invisible shadows —
    hierarchy via borders and background difference, not drop shadows
  - Layout: left sidebar 224px, header 72px, page padding 24px, section gap 20px, card gap 16px
  - Icon family: lucide thin 1.5px monochrome line icons — ONLY this family
[Constraints] Overall: restrained purple-accented data workbench on LIGHT background, compact density, honest states.
Do not introduce new colors, icon styles, or component variants beyond the system above. No gradients, no 3D,
no glassmorphism, no dark theme. No watermark, no annotations, no browser chrome. All UI copy in Simplified Chinese exactly as quoted."""

PAGES = {
  # —— IA-001 首页（PAGE-001：无工作台骨架）——
  "IA-001": dict(
    screen='项目首页 (IA-001): 项目入口——最近项目卡片墙 + 新建/打开。',
    layout='Centered content column (max 1200px) on light canvas background. Top: app wordmark "manju-studio" small, page title "我的项目". Below: action row, then recent-projects card grid (3 columns).',
    components='''- Action row: primary button "新建项目", secondary button "打开项目", dropdown "模板：无模板"
- Recent project cards: card 1 title "雾都新娘 · 第 3 集" meta "剧本 11,842 字 · 312 镜 · 最后打开 14:23"; card 2 title "雾都新娘 · 第 2 集" meta "07-12 21:07"; card 3 title "雾都新娘 · 第 1 集" with amber tag "路径不存在"
- Each card shows tiny stage-progress dots row (剧本/资产/分镜/提示词/生成/导出)''',
    data='Project names and stats exactly from the quoted copy; timestamps like "14:23" "07-12 21:07".',
    state='default with data',
    shell=False),
  # —— IA-003 剧本页（PAGE-003）——
  "IA-003": dict(
    screen='剧本页 (IA-003): 剧本导入/编辑，章场树 + 正文 + 统计。',
    layout='Main area split: left chapter tree panel (260px), right script editor column; sticky stats bar on top of editor.',
    components='''- Editor top stats bar: "11,842 字 · 5 章 14 场", buttons "导入剧本" (secondary) "保存" (secondary), primary CTA top-right "生成分镜"
- Chapter tree: "第一章 雾夜归人" (expanded, scenes "第1场 沈宅正厅" "第2场 雾都码头" "第3场 青梧闺房"), "第二章 婚书疑云", "第三章 戏台惊变", "第四章 巡捕房对峙", "第五章 汽轮夜渡"
- Editor shows Chinese screenplay paragraphs of 《雾都新娘》 (misty-noir republican-era drama prose, 3-4 paragraphs visible)
- Inline field-error example under import area: small red text "E_TOO_LARGE：剧本超过 200k 字上限"（仅示意一条）''',
    data='Chapter/scene names exactly as quoted; word count "11,842 字".',
    state='default with data',
    shell=True),
  # —— IA-004 资产库（PAGE-004）——
  "IA-004": dict(
    screen='资产库 (IA-004): 角色/场景/道具资产管理与一致性锚定。',
    layout='Main area: top tabs + toolbar; card wall (4 columns); right detail drawer (360px, raised #1c202c) open.',
    components='''- Tabs: "角色 (5)" selected, "场景 (6)", "道具 (3)"; toolbar primary button "从剧本提取"
- Asset cards: "沈青梧" portrait thumb + green badge "已锁定" + meta "引用 47 镜"; "陆沉舟" "已锁定" "引用 39 镜"; "萧老夫人" "已锁定"; "阿福" gray badge "草稿" + amber warning badge "未锁定"; "白隐山" "草稿"
- Detail drawer for "沈青梧": fields "名称" "描述" "外观锁定要点" (filled Chinese text), section "参考图 takes" showing a four-grid character reference board (2x2 line-art portraits, front/side/back/expression) with 3 candidate thumbnails below, selected one has blue border + tag "锁定版", gold estimate on button "生成参考图 ¥0.88", buttons "锁定此版" (primary) "重新生成"
- Drawer bottom: "引用镜清单" linked list "镜012 镜013 镜014 …"''',
    data='Asset names/states exactly from quoted copy (来自 MOCK_DATA_SPEC §1).',
    state='default with data',
    shell=True),
  # —— IA-005 分镜表（PAGE-005）——
  "IA-005": dict(
    screen='分镜表 (IA-005): 结构化分镜的表格化管理（虚拟滚动，312 镜）。',
    layout='Main area: toolbar row, then a dense data table filling the area; slim batch progress bar under toolbar.',
    components='''- Toolbar: primary button "生成分镜", scope select "范围：全部章节", secondary "合规扫描", right filter "全部 312 镜 · 有告警 3"
- Progress strip: "分镜生成中 · 第 3/5 章" with blue progress bar 60%
- Table columns: "镜号" "景别" "时长" "转场" "主体动作" "叙事功能" "台词" "音效" "状态" "风险"
- Rows (monospace 镜号): "镜012 | 中景 | 8s | J-Cut | 沈青梧立于人群中央，双手自然垂落 | 确立女主孤立处境 | （无） | 弦乐渐弱 | 定稿 | —" ; "镜013 | 近景 | 6s | 硬切 | 指尖收紧压住裙摆 | 埋紧张伏笔 | （无） | 布料摩擦声 | 草稿 | —" ; "镜058 | 中景 | 7s | 叠化 | 当铺柜台前递出断簪 | 交代赎身线索 | 「这簪子…能当几个钱」 | 铜铃声 | 草稿 | 中风险" (amber risk badge)
- Row hover shows inline actions "拆分" "合并" "查看提示词"; selected row opens hint of right detail drawer edge''',
    data='Shot rows exactly as quoted; risk badge only on 镜058.',
    state='default with data',
    shell=True),
  # —— IA-006 提示词工作台（PAGE-006 v2，DEC-008 增补密度）——
  "IA-006": dict(
    screen='提示词工作台 (IA-006): 逐镜双通道提示词的编译/润色/审核/版本管理——产品核心页（信息最密屏）。',
    layout='Main area has FOUR zones: (1) left mini shot-list rail (120px) — vertical list of shot numbers "镜011"…"镜016" each with a tiny status dot (已编译 blue/已润色 purple/告警 amber/未编译 gray), current "镜012" highlighted; (2) top two-tier toolbar; (3) central shot-card stream (3.5 cards visible, dense); (4) bottom status bar.',
    components='''- Toolbar tier 1: segmented control "图片(逐镜) | 视频(按组)", primary button "一键编译", buttons "全部重生" "撤回", right side tag "已自动保存" + button "保存", filter "全部 312 镜 · 有告警 3"
- Toolbar tier 2 (润色条): label "二次润色", template dropdown "冷色电影感·V2", inline text input with placeholder "如：更暗、加强动作幅度、强调沈青梧的克制感…", checkbox "只润未润色", buttons "全部润色" "AI 审核并修正"
- Card 1: left edge 9:16 thumbnail (noir line-art frame of a bride in misty hall); header mono "镜012" + badges "中景 · 8s · J-Cut" + green dot; tabs "图片提示词"(active) "视频提示词"; asset chips row "〔沈青梧〕〔沈宅正厅〕"; body text "黑白线稿电影分镜，9:16 竖版构图。场景〔沈宅正厅｜scene_reference〕内景，主体〔沈青梧｜reference〕立于人群中央，双手自然垂落，姿态克制；宾客肩影与烛光在前景轻微晃动，形成被围观的视觉夹层；焦点锁定她的面部与上半身。" (asset refs as blue chips); footer: blue badge "编译", select "v3 / 共 6 版", buttons "存一版" "按模板润色" "AI 审核" "历史(6)" "放大", gold button "提交生成 ¥0.42"
- Card 2: thumbnail; mono "镜013"; amber warning strip "引用了未锁定资产〔鎏金匣〕 → 去资产库锁定"; gray badge "手改"; select "v2 / 共 4 版"; same button row
- Card 3: thumbnail; mono "镜014"; tab "视频提示词" active; body "【0-3s】固定中景轻微俯拍，〔陆沉舟｜reference〕自门口入画；【3-8s】镜头缓慢推近至半身，烛光掠过侧脸；【8-12s】J-Cut 入下一场雨声。"; purple badge "润色"; select "v3 / 共 5 版"
- Card 4 (partially visible at bottom): mono "镜015" + badges "特写 · 4s", orange badge "审核", body starts "烛焰特写占画面下三分之一，火光在〔玄铁婚书｜asset_reference〕封皮烫金纹上游走…"
- Bottom status bar: "312 镜 · 已编译 296 · 已润色 118 · 告警 3" left, right hint "J/K 上下镜 · Enter 放大"''',
    data='Prompt texts verbatim from quoted copy (MOCK_DATA_SPEC §1 镜012/013/014/015); statistics "312 镜 · 已编译 296 · 已润色 118 · 告警 3".',
    state='default with data',
    shell=True),
  # —— IA-007 生成中心（PAGE-007）——
  "IA-007": dict(
    screen='生成中心 (IA-007): 批量生成队列、预算护栏、任务日志。',
    layout='Main area: large BudgetBar block on top, batch group header, then task table; right side detail drawer (open) for the failed task.',
    components='''- BudgetBar block: label "本批预算", gold bar showing segments "已花 ¥42.80 + 运行中预估 ¥6.40 / 上限 ¥120.00" (36% filled), caption "≥80% 自动告警 · 触顶暂停整批"
- Batch header: "批次 B-007 · 视频 × 4" with buttons "暂停" "恢复" "取消批次", link "查看日志"
- Task table columns "任务" "镜" "通道" "供应商" "状态" "花费" "尝试" "操作": rows mono IDs — "T-0192 | 镜012 | 视频 | Seedance 2.0 | 生成中（预计等待 2 分钟） | 预估 ¥3.20 | 1 | 取消"; "T-0188 | 镜009 | 图片 | Seedream 4.5 | 已完成 | ¥0.25 | 1 | 查看"; "T-0186 | 镜008 | 视频 | Seedance 2.0 | 失败 · 内容审核拒绝 | — | 1/3 | 重试" (red status); "T-0181 | 镜007 | 视频 | Seedance 2.0 | 排队中 | 预估 ¥3.20 | 0 | 取消"
- Detail drawer for T-0186: title "任务详情", provider error block "InputImageSensitiveContentDetected.PrivacyInformation：参考图疑似含真人人脸", hint text "Seedance 2.0 不支持真人脸参考图，请改用锁定的线稿参考", buttons "重试" "查看日志"''',
    data='Task rows verbatim; statuses use exactly "排队中/生成中/已完成/失败".',
    state='default with data + one error row',
    shell=True),
  # —— IA-008 产物墙（PAGE-008）——
  "IA-008": dict(
    screen='产物墙 (IA-008): 按镜对比 take、选用与重 roll。',
    layout='Main area: filter bar, then per-shot rows — each row = ShotCard header on left (200px) + horizontal TakeGrid of 3 portrait 9:16 video thumbnails.',
    components='''- Filter bar: toggle chip "未选用镜 (4)", right toggle "尾帧串联模式"
- Row 镜012: ShotCard header mono "镜012" + "中景 · 8s" + green dot; 3 takes: thumb 1 with blue border + checkmark tag "选用 ✓" + label mono "tk-0311", thumb 2 "tk-0309", thumb 3 "tk-0304"; each thumb shows line-art noir movie frame (bride in misty hall), hover play icon on thumb 2; row actions: gold button "重 roll ¥3.40", secondary "改提示词后重出"
- Row 镜013: 2 takes + one empty slot with dashed border "生成中…" skeleton shimmer
- Row 镜014: takes present, none selected, amber hint "未选用"''',
    data='Take IDs mono tk-0311/tk-0309/tk-0304; reroll estimate gold "¥3.40".',
    state='default with data',
    shell=True),
  # —— IA-009 导出页（PAGE-009）——
  "IA-009": dict(
    screen='导出页 (IA-009): 选用完整性检查、素材包导出、粗拼预览。',
    layout='Main area two columns: left export config card, right rough-cut preview card with 9:16 player.',
    components='''- Warning block on top: amber icon + "选用完整性检查：4 镜未选用（镜031 镜047 镜058 镜090）" + link button "去补选"
- Export config card: title "素材包内容", checkboxes "视频（312）" "图片（96）" "SRT 字幕" "分镜表.csv", path field "导出到：~/Movies/雾都新娘E03" with button "选择目录", primary button "导出素材包" (disabled state with tooltip "存在未选用镜")
- Preview card: title "粗拼预览", vertical 9:16 video player placeholder (noir line-art frame) with play button, caption "按镜序 ffmpeg 拼接 · 含台词字幕", secondary button "生成粗拼预览"''',
    data='Missing shots exactly "镜031 镜047 镜058 镜090".',
    state='warning (blocked export) + default preview',
    shell=True),
  # —— IA-010 设置（PAGE-010）——
  "IA-010": dict(
    screen='设置 (IA-010): 供应商 key、模型默认、日志查看。',
    layout='Main area: left settings section nav (180px): "供应商" (selected) "模型默认" "通用" "日志"; right content column.',
    components='''- Info banner: "提示：开通 Seedance 2.0 需方舟账户余额 > ¥200"
- Provider list card: row 1 "方舟-主账号" with masked key "ark-****-8f2a", green check tag "校验 ✓", models "Seedance 2.0 · Seedream 4.5", buttons "编辑" "重新校验"; row 2 "Vidu-备用" tag "并发 5" button "编辑"; primary button "新增供应商"
- Add/edit form (inline card): fields "供应商类型" select, "API Key" password input with button "校验", helper text "Key 仅存本机系统钥匙串，不写入项目文件"
- Defaults table: rows "分镜生成 → deepseek-v3" "提示词编译 → deepseek-v3" "图片生成 → Seedream 4.5" "视频生成 → Seedance 2.0"''',
    data='Provider rows verbatim; never show a full API key.',
    state='default with data',
    shell=True),
  # —— IA-011 AI 助手面板（PAGE-011：展开态）——
  "IA-011": dict(
    screen='AI 助手面板 (IA-011): 全局侧栏展开态——对话式操作项目资料 + 写确认。',
    layout='Same workbench as the prompt workbench page but the right AI assistant panel is EXPANDED to 320px (raised #1c202c); main area (prompt cards) slightly dimmed to put focus on the panel.',
    components='''- Panel header: "AI 助手" + collapse icon
- Chat bubbles: user bubble "统一全片画面风格为冷蓝电影感"; assistant bubble "已生成 3 条变更建议，请确认后应用："
- ConfirmDiff card inside panel: title "变更确认 (3)", checkbox rows "① 更新 OVERVIEW 风格圣经（+2 行）" "② 批量润色 47 镜的图片提示词" "③ 镜058、镜090 涉及风险表述，需人工确认", footer buttons primary "应用选中" secondary "忽略"
- Quick command chips above input: "分析剧本风格" "统一画面风格" "挑出过审风险镜头" "润色某镜"
- Input box placeholder "问点什么，或让我修改项目资料…" with send icon''',
    data='Suggestion rows verbatim from quoted copy.',
    state='default with pending ConfirmDiff',
    shell=True),
}

for ia, p in PAGES.items():
    layout = (SHELL + " Main content area: " + p["layout"]) if p["shell"] else p["layout"]
    prompt = f"""{HEADER}

[Screen] {p['screen']}
[Layout] {layout}
[Components] {p['components']}
[Data realism] Use realistic Chinese content of a misty-noir republican-era comic drama 《雾都新娘》. {p['data']} No lorem ipsum, no placeholder gibberish, no English UI copy.
[State] {p['state']}

{DESIGN_SYSTEM}"""
    (OUT / f"{ia.lower()}.txt").write_text(prompt, encoding="utf-8")
    print(f"{ia}: {len(prompt)} chars -> prompts/{ia.lower()}.txt")
print("done")
