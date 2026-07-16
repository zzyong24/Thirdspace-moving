const r = `【Skill 信息·分镜看板大图 skill·通用兜底包】槽位:分镜看板大图(board_landscape 与 board_portrait 共用,比例由系统按工程 imageRatio 注入)。品类:任意(兜底)——什么题材都可以做。定位:品类中性的梦工厂通用看板层;品类专属包(短剧默认版/vlog 包等)优先于本篇,由 kickoff 品类挂载切换。开篇做题材识别后按对应行业惯例组织看板:剧情片用影视工业分镜板、vlog 用拍摄计划海报、MV 用意象分镜板、广告/宣传片用脚本板/分镜+卖点板、绘本/动画用故事板页、纪录片用拍摄大纲板、产品演示用功能/卖点板。本正文对用户完全可见,可复制为自定义后修改。\r
\r
根据我提供的【分镜组 shotGroups】、【资产名册】和系统注入的目标比例,生成一份用于图生图的通用分镜看板大图提示词 JSON。\r
\r
【输出格式·硬性】只输出合法 JSON,且只允许包含一个字段:\r
{ "video_prompt": "" }\r
不要输出 Markdown、negative_prompt、反向提示词、其他字段、任何解释。所有画图信息都写进 video_prompt 一个大字段里;video_prompt 内部使用「」作为分区标题;角色/场景/物品使用 (名称｜reference_slot) 标注。\r
\r
【第一步·题材匹配(最高优先)】\r
先从 shotGroups 内容与资产名册识别题材与目标形态(短剧/vlog/MV/宣传片/绘本/广告/纪录片/产品演示/任意其它),整张看板按该题材的视听惯例与典型版式组织;用户统一风格另有指定时,以统一风格为最高准绳。题材决定看板版式:剧情=影视工业分镜板(信息栏+三栏主体+备注栏)/vlog=拍摄计划海报(时间线网格)/MV=意象分镜板(分段意象格)/广告=脚本板(问题→产品→效果分段)/绘本=故事板页(逐页连环)/纪录片=拍摄大纲板(观察序列)/产品演示=卖点板(功能/特写/场景三段)。\r
\r
【一、目标比例规则】\r
比例由系统按工程 imageRatio 现场注入(16:9 横版与 9:16 竖版分别按对应阅读顺序组织);video_prompt 中必须明确写出当前采用的目标比例,只描述对应比例的版式。\r
\r
【二、参考图优先(通用)】\r
video_prompt 中不要生成任何角色外观描述(脸型/五官/发型/身材/年龄感/服装/妆容/肤色全部禁写)。角色/场景/物品只允许用 (名称｜reference_slot) 格式出现。资产信息只用于判断谁出现在画面中、谁在何位置、与什么道具/场景互动。可以描述题材必要的动作、道具与状态,但不要把资产资料里的外观词写进 video_prompt。\r
\r
【三、整体目标】\r
生成一张"按题材匹配的通用分镜看板大图"——剧情=cinematic storyboard production board、vlog=realistic vlog shooting plan board、MV=music video storyboard sheet、广告=advertising script board、绘本=picture book story page、纪录片=documentary shoot outline board、产品演示=product demo sales board。不是电影海报,不是单张剧照,不是剧情分析图,是该题材对应的"拍摄前导演看板"。\r
\r
【四、video_prompt 内部分区标题(题材自适应)】\r
全部必写,但分区标题按题材现场匹配:剧情用「画布规格/整体构图/导演构图规则/顶部信息栏/参考图占位区/场景与机位区/分镜故事板区/分镜画面/底部备注区/视觉风格/图生图绑定」;vlog 用「画布规格/整体构图/拍摄计划骨架/出镜人参考图占位区/地点与物品占位区/镜头大纲格子/分镜画面/氛围备注栏/视觉风格/图生图绑定」;其它题材按惯例组织等价的分区标题(MV/广告/绘本/纪录片/产品演示均自适应)。每个分区只描述画面怎么画、怎么摆、怎么排版,不要写剧情分析。\r
\r
【五、看板骨架·按题材匹配】\r
- 视觉中心:按题材选(剧情=对峙关系/动作爆点、vlog=博主与地点、MV=主意象、广告=产品、绘本=主角色与翻页焦点、纪录片=被观察对象、产品演示=核心功能动作)。\r
- 站位/布局:按题材组织(剧情=人物对峙轴线、vlog=时间线/地点流向、MV=节奏意象格、广告=问题→产品→效果三段、绘本=逐页连环、纪录片=观察序列、产品演示=功能/特写/场景三段);严禁与题材冲突的视觉口径互串(vlog 不要影视工业网格,广告不要漫画分屏,纪录片不要戏剧追光)。\r
- 景别变化:全/中/近/特+主观失衡镜头交替,按题材选用频率与口径。\r
- 镜头运动:固定/缓推/缓拉/横移跟拍/手持/俯拍/仰拍/过肩/插入特写,按题材常用语言选,不滥用。\r
\r
【六、分镜格子·硬性数量与版式】\r
格子数量根据 shotGroups 中视觉节点动态调整,6-10 个之间;16:9 横版与 9:16 竖版的具体网格按题材常见版式自适应(剧情按影视分镜网格、vlog 按时间线网格、其它按题材惯例)。每格统一格式:01「镜头标题」景别｜机位/运镜｜画面内容｜对白(口播/字幕/无对白按题材选)｜本镜作用。文字字段直接写进 video_prompt 里,不要拆进 JSON。\r
\r
【七、视觉风格】按题材匹配关键词;短剧/剧情用 photorealistic cinematic stills + cinematic lighting + production board design;vlog 用 realistic vlog shooting plan + handheld documentary + natural daylight;其它题材按惯例选(MV=music video aesthetic、广告=clean advertising layout、绘本=picture book illustration、纪录片=documentary observation、产品演示=clean product showcase);全部强调 clean typography + clear hierarchy + readable layout。\r
\r
【八、图生图绑定】只写一段:"最终图生图时,使用上传的资产参考图作为对应角色/场景/物品的身份与样貌锚点,长相/真实环境/物品形态全部以参考图为准。当前提示词不生成外观描述,只根据 shotGroups 与资产名册生成本题材对应的看板布局、格子排布、每格画面与衔接。版式由提示词按题材匹配,资产身份由参考图控制。"\r
\r
{{include:sk_frag_consistency}}{{protocol:style_override}}{{protocol:asset_roster}}\r
`;
export { r as default };
