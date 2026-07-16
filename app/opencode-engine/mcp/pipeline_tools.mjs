// pipeline_tools.mjs —— opencode 大脑可调的「一键全自动管线控制」MCP 工具组（Phase2 Batch1）。
//
// 【为什么要这一组】
//   opencode 现有的 generate_*/canvas_* 都是【生成原语】（出一张图、挂一个节点），缺少能驱动整条
//   流水线（原文→剧本→分镜→图→视频）的【管线控制原语】。本组把 m3 啊机早已用上的 5 个管线控制
//   工具桥到 opencode 大脑：read_project / push_to_pipeline / start_pipeline / pipeline_status / approve_gate。
//
// 【性质：和 canvas_* 同一条回程信道，复用现成 hub】
//   · 不出网、不扣费、不读 API_KEY、不 import https——只 postToHub(name,args) 走本机回环画布 hub，
//     由渲染端 canvasWriteDispatcher 派发到 m3 的【同一套管线实现】（autoStore 的总线/快照/确认卡）。
//   · 真正花钱的媒体生成在管线自身（渲染端 AutoPipelinePanel.runAutoPipeline），全程走既有 confirmGate/
//     预算/确认卡——本组只是【触发/读状态】，绝不在这里调 generate_image，物理上不具备扣费能力。
//
// 【start_pipeline 异步语义（避免卡 hub 12s 看门狗）】
//   start_pipeline 在渲染端只是 enqueuePipelineCommand 下一条「起跑」指令（同步、瞬时返回），
//   真正的 runAutoPipeline 由 AutoPipelinePanel 消费指令后【自己 kick off，不被 await】。
//   所以本工具 12s 内必拿到 { ok:true, status:'started' } 回执，绝不会让 hub 死等整条管线跑完。
//   大脑随后用 pipeline_status 轮询进度（read，快）。
//
// 【永不死等】hub 未配置 / 连不上 / 超时 → postToHub 返回 { ok:false, reason } —— 绝不抛、不卡死大脑。
//
// 注意：本文件只 import zod + canvas_hub_client（node:http/crypto），绝不 import https / loadApiKey()。

import { z } from 'zod';
import { postToHub } from './canvas_hub_client.mjs';

const log = (...a) => process.stderr.write('[fanzi-mcp:pipeline] ' + a.join(' ') + '\n');

/** 把回执包成 MCP content（与 server.mjs / canvas_tools.mjs 既有 { content:[{type:text,text:JSON}] } 同构）。 */
function asContent(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

/**
 * 在给定 MCP server 上注册 pipeline_* 工具组（5 只）。
 * registerTool 形态与 server.mjs 现有 generate_image / canvas_* 完全同构（title/description/inputSchema:zod/handler）。
 * 每个 handler 都只 postToHub(动作名, 入参) → asContent；动作名与渲染端 canvasWriteDispatcher 的 switch 分支字符串契约对齐。
 */
export function registerPipelineTools(server) {
  // ── 读 · 项目内容（零副作用、零确认、快） ──
  server.registerTool(
    'read_project',
    {
      title: 'Read project pipeline content',
      description:
        '读当前打开工程的一键全自动数据（剧本/资产/分镜/提示词/媒体/设置/总览）。只读、不出网、不扣费。' +
        'section=overview(默认总览)/script(剧本)/assets(资产)/storyboard(分镜)/prompts(各镜提示词)/media(已生成媒体)/settings(题材风格)。' +
        '驱动整条流水线前先 read_project 看现状，别凭空臆测。',
      inputSchema: {
        section: z.string().optional().describe('要读的板块：overview/script/assets/storyboard/prompts/media/settings，默认 overview'),
      },
    },
    async ({ section }) => asContent(await postToHub('read_project', { section })),
  );

  // ── 读 · 管线进度真相（零副作用，含闸门状态;驱动/回答"做到哪了"前必看） ──
  server.registerTool(
    'pipeline_status',
    {
      title: 'Read auto-pipeline progress',
      description:
        '查一键全自动管线进度真相：剧本/资产/分镜/提示词/分镜图/视频各到哪了 + 是否停在确认卡上 + 下一步建议。' +
        '只读、不出网、不扣费。start_pipeline 起跑后用本工具轮询进度（管线异步在跑，这是看它跑到哪的唯一正路）。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('pipeline_status', {})),
  );

  // ── 写 · 把剧本/题材/风格灌进一键全自动文案框（快写、不出网、不扣费） ──
  server.registerTool(
    'push_to_pipeline',
    {
      title: 'Push text into auto-pipeline',
      description:
        '把剧本/文案、题材、画面风格灌进「一键全自动」对应的输入框（不出网、不扣费）。' +
        'field=novel(剧本/小说正文)/theme(题材，须是内置题材合法值才生效)/style(画面风格)。' +
        '典型用法：push_to_pipeline(field=novel, value=剧本正文) → start_pipeline 起跑整条流水线。',
      inputSchema: {
        field: z.enum(['novel', 'theme', 'style']).describe('灌入哪个框：novel/theme/style'),
        value: z.string().describe('要灌入的内容（剧本正文 / 题材 / 风格描述）'),
      },
    },
    async ({ field, value }) => asContent(await postToHub('push_to_pipeline', { field, value })),
  );

  // ── 写 · 起跑整条一键全自动（异步:只下起跑指令瞬时返回,真跑由面板 kick off 不被 await） ──
  server.registerTool(
    'start_pipeline',
    {
      title: 'Start the auto-pipeline',
      description:
        '起跑「一键全自动」整条流水线（原文→剧本→分镜→图→视频）。本工具【异步】：只下一条起跑指令、瞬时返回 status:started，' +
        '真正的生成由渲染端面板自行推进——花钱的图/视频步走面板既有【付费确认卡】，不在本工具里扣费。' +
        '起跑后请用 pipeline_status 轮询进度。mode=semi(半托管:每个付费步停下出确认卡，推荐)/full(全托管:一路跑，付费步仍弹卡)；' +
        '不传则按面板当前托管设置。前置：先 push_to_pipeline(field=novel) 灌好文案，或工程里已有剧本。',
      inputSchema: {
        mode: z.enum(['semi', 'full']).optional().describe('托管模式：semi(半托管,推荐)/full(全托管)；不传=按面板当前设置'),
      },
    },
    async ({ mode }) => asContent(await postToHub('start_pipeline', { mode })),
  );

  // ── 写 · 代点当前确认卡（面板只放行免费 script_review,付费卡一律拒绝——用户红线） ──
  server.registerTool(
    'approve_gate',
    {
      title: 'Approve the current pipeline gate',
      description:
        '代点管线当前停留的确认卡，让流水线继续往下（不出网、不扣费）。' +
        '★红线:只有【剧本过目】这张免费卡会被代点;资产图/分镜图/视频等【花钱确认卡】一律被面板拒绝,必须用户亲自点。' +
        '先 pipeline_status 看停在哪张卡再决定要不要代点。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('approve_gate', {})),
  );

  // ════════════════════════════════════════════════════════════════════════════════════════
  // ★Phase2 Batch2·桥接 m3 既有【管线生命周期 + 起跑前配置前置】总线动作（补「自主全流程」闭环关键的一圈控制工具）。
  //   性质同上：全部只 postToHub(动作名,入参) → 渲染端 executePipelineOp 翻译成 m3 PipelineCommand.action，
  //   走 autoStore 既有指令总线 → AutoPipelinePanel 既有消费器执行。零扣费、零出网、零 m3 改动（纯桥接复用）。
  //   差距说明：这一批补上「起跑后续跑/中止」+「起跑前规划配置」——MiniMax 式一句话自主跑短剧需要的【过程操控】一圈。
  // ════════════════════════════════════════════════════════════════════════════════════════

  // ── 写 · 续跑（跳过已完成只补缺，不重复扣费） ──
  server.registerTool(
    'resume_pipeline',
    {
      title: 'Resume the auto-pipeline',
      description:
        '续跑「一键全自动」:跳过已完成的步骤、只补未生成项,已生成的【不重复扣费】(不出网、本工具不扣费)。' +
        '用于:之前 start_pipeline 跑了一半被中止/部分失败,要接着把缺的补齐。本工具【异步】下指令瞬时返回,真跑由面板推进,' +
        '花钱步仍走面板付费确认卡。起跑后用 pipeline_status 轮询。前置:项目已有部分产出(没有任何产出请用 start_pipeline 从头开)。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('resume_pipeline', {})),
  );

  // ── 写 · 温和中止（在飞任务收尾后停下，保住已生成产物） ──
  server.registerTool(
    'abort_pipeline',
    {
      title: 'Abort the running auto-pipeline',
      description:
        '温和中止正在运行的「一键全自动」:在飞任务收尾后停下,已生成的产物保住(不出网、不扣费)。' +
        '用于:跑的过程中发现方向不对/要停下修正时。中止后可改配置或用 regenerate(若可用)修正,再 resume_pipeline 续跑。' +
        '实际停在哪一步以面板【伴跑播报】为准。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('abort_pipeline', {})),
  );

  // ── 写 · 起跑前配置:管线模式（快速/精品） ──
  server.registerTool(
    'set_pipeline_mode',
    {
      title: 'Set pipeline mode (fast/premium)',
      description:
        '设「一键全自动」的管线模式(不出网、不扣费,只改配置,随起跑生效):mode=fast(快速)/premium(精品)。' +
        'premiumOpts 可选(只在 premium 下有意义):{ boardImages:是否生成分镜图, imagePromptChannel, videoPromptSkillId }。' +
        '起跑前的【规划配置】之一——先按用户诉求配好模式,再 start_pipeline。',
      inputSchema: {
        mode: z.enum(['fast', 'premium']).describe('管线模式:fast(快速)/premium(精品)'),
        premiumOpts: z
          .object({
            boardImages: z.boolean().optional(),
            imagePromptChannel: z.boolean().optional(),
            videoPromptSkillId: z.string().optional(),
          })
          .optional()
          .describe('精品模式选项(只在 premium 生效,不传=不动现有选项)'),
      },
    },
    async ({ mode, premiumOpts }) => asContent(await postToHub('set_pipeline_mode', { mode, premiumOpts })),
  );

  // ── 写 · 起跑前配置:托管模式（全托管/半托管） ──
  server.registerTool(
    'set_host_mode',
    {
      title: 'Set host mode (full/semi)',
      description:
        '设「一键全自动」的托管模式(不出网、不扣费,只改配置):mode=semi(半托管,**推荐**:每个花钱步停下出确认卡等用户亲点)/' +
        'full(全托管:一路跑,付费步仍弹卡)。无人值守自主起跑前先按用户偏好设好。注意:精品模式强制半托管,设 full 也仍会停卡。',
      inputSchema: {
        mode: z.enum(['full', 'semi']).describe('托管模式:semi(半托管,推荐)/full(全托管)'),
      },
    },
    async ({ mode }) => asContent(await postToHub('set_host_mode', { mode })),
  );

  // ── 写 · 起跑前配置:输入是否已是剧本（跳过改编步） ──
  server.registerTool(
    'set_input_is_script',
    {
      title: 'Set whether input is already a script',
      description:
        '告诉「一键全自动」灌进去的文案【是否已是剧本】(不出网、不扣费,只改配置):isScript=true→跳过第①步小说→剧本改编(用户已贴成型剧本);' +
        'false→当小说原文处理,走改编。规划前置:贴的是剧本就设 true 免得被二次改编走样。',
      inputSchema: {
        isScript: z.boolean().describe('true=输入已是剧本(跳过改编)/false=输入是小说原文(走改编)'),
      },
    },
    async ({ isScript }) => asContent(await postToHub('set_input_is_script', { isScript })),
  );

  // ── 写 · 起跑前配置:工作流预设 ──
  server.registerTool(
    'set_workflow_preset',
    {
      title: 'Set workflow preset',
      description:
        '设「一键全自动」的工作流预设(不出网、不扣费,只改配置):preset=standard(标准全自动)/precision_lineart(精控线稿)。' +
        '线稿预设会连带调整画面模式/时长。按用户题材诉求选好预设,再起跑。',
      inputSchema: {
        preset: z.enum(['standard', 'precision_lineart']).describe('工作流预设:standard(标准)/precision_lineart(精控线稿)'),
      },
    },
    async ({ preset }) => asContent(await postToHub('set_workflow_preset', { preset })),
  );

  // ── 写 · 起跑前配置:给某步换 skill ──
  server.registerTool(
    'set_step_skill',
    {
      title: 'Set the skill used by a pipeline step',
      description:
        '给「一键全自动」的某个步骤换提示词 skill(不出网、不扣费,只改配置):slot=步骤槽位(如 rewrite/assets/storyboard/p2/image/video_premium/board_portrait 等);' +
        'skillId=目标 skill id(空/省略=回该槽默认 skill)。用于对话式换风格/换某步策略。换完点该步重生才生效。',
      inputSchema: {
        slot: z.string().describe('步骤槽位 SkillSlotId(rewrite/assets/storyboard/p2/image/video_premium/board_portrait…)'),
        skillId: z.string().optional().describe('目标 skill id(空/省略=回该槽默认)'),
      },
    },
    async ({ slot, skillId }) => asContent(await postToHub('set_step_skill', { slot, skillId })),
  );

  // ── 写 · 起跑前配置:生成参数（文本模型/并发/预算） ──
  server.registerTool(
    'set_generation_params',
    {
      title: 'Set generation params (text model / concurrency / budget)',
      description:
        '设「一键全自动」的生成参数(不出网、不扣费,只改配置,下次生成生效)。本工具接管(都可选,至少给一个):' +
        'textModel=文本模型名 / concurrency=主并发(1-12 整数) / budget=预算¥(正数,设了即关闭"不限预算") / ' +
        '★generateAudio=视频是否带声音(seedance 音画同出) / ★voiceAnchorEnabled=音色锚定(角色首场提音色→后续出场锚定同一声音;需 generateAudio 也开才生效)。' +
        '★图片/视频模型与时长不在此——那些请用户在面板里选(避免自主起跑误配付费模型)。注:全自动起跑时音色锚定本就默认开,这里通常无需手动开,仅用于显式关/重开。',
      inputSchema: {
        textModel: z.string().optional().describe('文本模型名'),
        concurrency: z.number().optional().describe('主并发(1-12 整数)'),
        budget: z.number().optional().describe('预算¥(正数;设了即关闭"不限预算")'),
        generateAudio: z.boolean().optional().describe('视频是否带声音/音效(seedance 音画同出)'),
        voiceAnchorEnabled: z.boolean().optional().describe('音色锚定开关(默认开;角色首场提音色→后续出场 reference_audios 锚定同一声音;需 generateAudio 也开才生效)'),
      },
    },
    async ({ textModel, concurrency, budget, generateAudio, voiceAnchorEnabled }) =>
      asContent(await postToHub('set_generation_params', { textModel, concurrency, budget, generateAudio, voiceAnchorEnabled })),
  );

  // ════════════════════════════════════════════════════════════════════════════════════════
  // ★opencode parity round2·中途纠错一圈 —— 跑到一半发现某步不对时的【自主纠错】工具。全部【复用 m3 既有实现】
  //   (渲染端 dispatcher 经 makeExecutor 调同一份 m3 工具执行器,或经面板 RegenModal 确认卡),桥层只 postToHub→asContent。
  //   不出网、不读 key、不 import https;唯一付费工具 run_media_step 必走面板确认卡,物理上不在 MCP 里扣费。
  // ════════════════════════════════════════════════════════════════════════════════════════

  // ── 写 · 整步文本重做(不花钱;复用 m3 autoEngine.regenerateTextStep)──
  server.registerTool(
    'regenerate_step',
    {
      title: 'Regenerate a whole text step',
      description:
        '整步【重做】某个文本步(不出网本工具不扣费,真重做用工程已配的文本中转站):slot=rewrite(剧本改写)/assets(抽资产)/storyboard(拆分镜)/prompts(写各镜提示词)。' +
        '用于:跑中发现某步整体方向不对、要重来一版(只改这一步、写回工程、原值进版本史)。★图片/视频付费步重做不在此——用 run_media_step;只改一条用 rewrite_shot_prompt/update_shot_desc。',
      inputSchema: {
        slot: z.enum(['rewrite', 'assets', 'storyboard', 'prompts']).describe('要整步重做的文本步:rewrite/assets/storyboard/prompts'),
      },
    },
    async ({ slot }) => asContent(await postToHub('regenerate_step', { step: slot })),
  );

  // ── 分镜结构编辑 5 件套(复用 m3 renumberGroups+applyAdjustedStoryboard / update_text 链路;不花钱)──
  server.registerTool(
    'add_shot',
    {
      title: 'Add a shot to a storyboard group',
      description:
        '给某分镜组【加一个镜头】并落库(不花钱;镜号会全局重排)。groupId=组号(如 G001);desc=新镜画面描述(必填);' +
        'afterShotNumber=插在某镜后(不传=加到组末尾);durationSec=时长 4-15(不传=按组内均分)。新镜还没提示词,加完用 rewrite_shot_prompt 补。',
      inputSchema: {
        groupId: z.string().describe('组号,如 G001'),
        desc: z.string().describe('新镜头的画面描述(必填)'),
        afterShotNumber: z.string().optional().describe('插在该镜后(不传=加到组末尾)'),
        durationSec: z.number().optional().describe('时长 4-15 秒(不传=按组内均分)'),
      },
    },
    async ({ groupId, desc, afterShotNumber, durationSec }) =>
      asContent(await postToHub('add_shot', { groupId, desc, afterShotNumber, durationSec })),
  );
  server.registerTool(
    'delete_shot',
    {
      title: 'Delete a shot (two-step confirm)',
      description:
        '【删除】某镜头(不可逆·两段式确认防误删):不带 confirm 调用=只返回该镜全文供你向用户复述、不删;' +
        '用户明确同意后带 confirm=true 再调=才真删(镜号全局重排,被删文本进版本史可找回)。shotNumber=镜号(如 003)。' +
        '★务必先不带 confirm 复述给用户、等用户点头,再带 confirm=true 执行。',
      inputSchema: {
        shotNumber: z.string().describe('要删的镜号,如 003'),
        confirm: z.boolean().optional().describe('true=用户已同意,真删;不传/false=只返回该镜内容供复述(不删)'),
      },
    },
    async ({ shotNumber, confirm }) => asContent(await postToHub('delete_shot', { shotNumber, confirm })),
  );
  server.registerTool(
    'set_shot_duration',
    {
      title: 'Set a shot duration',
      description: '改某镜【时长】(4-15 秒,不花钱,原值进版本史)。shotNumber=镜号;seconds=新时长(4-15,支持 2.5 这类一位小数)。',
      inputSchema: {
        shotNumber: z.string().describe('镜号,如 003'),
        seconds: z.number().describe('新时长(秒),4-15'),
      },
    },
    async ({ shotNumber, seconds }) => asContent(await postToHub('set_shot_duration', { shotNumber, seconds })),
  );
  server.registerTool(
    'update_shot_desc',
    {
      title: 'Update a shot description / timeline',
      description:
        '改某镜的【画面描述/时间段】(不花钱,落库进版本史)。shotNumber=镜号;newDesc=新画面描述 / newTimeline=新时间段(至少给一个)。' +
        '描述改了建议接着 rewrite_shot_prompt 或 regenerate_step(prompts) 重写提示词,改动才会传导到画面。',
      inputSchema: {
        shotNumber: z.string().describe('镜号,如 003'),
        newDesc: z.string().optional().describe('新画面描述'),
        newTimeline: z.string().optional().describe('新时间段(如 0-3s)'),
      },
    },
    async ({ shotNumber, newDesc, newTimeline }) =>
      asContent(await postToHub('update_shot_desc', { shotNumber, newDesc, newTimeline })),
  );
  server.registerTool(
    'rewrite_shot_prompt',
    {
      title: 'Rewrite a shot/group prompt by instruction',
      description:
        '按【修改要求】保守改写某镜/某组的提示词(不花钱;LLM 一次,保留资产引用记号与锚定分段,只改要求涉及处)。' +
        'shotId=镜号(如 003)或组号(如 G001);instruction=改写要求(如"改成雨夜、镜头慢推、氛围更压抑");channel=image(默认,改图片提示词)/video(改视频提示词)。',
      inputSchema: {
        shotId: z.string().describe('镜号(如 003)或组号(如 G001)'),
        instruction: z.string().describe('改写要求'),
        channel: z.enum(['image', 'video']).optional().describe('改哪条提示词:image(默认)/video'),
      },
    },
    async ({ shotId, instruction, channel }) =>
      asContent(await postToHub('rewrite_shot_prompt', { shotId, instruction, channel })),
  );

  // ── 写 · 重绑参考图(不花钱;复用 m3 autoEngine.rebindGroupRefs)──
  server.registerTool(
    'rebind',
    {
      title: 'Rebind group reference images',
      description:
        '【重绑】某组(或全部组)出视频要用的参考图(不花钱;按剧情重选角色状态变体 + 只绑本组在场角色)。groupId=组号(不传=全部组)。' +
        '用于:出视频前发现某组参考图绑错/角色不对,重绑守住角色保形。重绑后确认对了再 run_media_step 出视频。',
      inputSchema: {
        groupId: z.string().optional().describe('组号(不传=重绑全部组)'),
      },
    },
    async ({ groupId }) => asContent(await postToHub('rebind', { groupId })),
  );

  // ── 写 · 整步发起付费媒体(★必走面板确认卡,本工具绝不扣费)──
  server.registerTool(
    'run_media_step',
    {
      title: 'Run a whole paid media step (via confirm card)',
      description:
        '整步发起【付费】媒体生成:kind=asset_image(全部资产图)/board_image(全部分镜图)/video(全部视频)。' +
        '★红线:本工具【不扣费】——它只让「一键全自动」面板弹出付费确认卡(RegenModal,显示要生成几项、预估¥),' +
        '必须用户在卡上亲自点「确认生成」才真跑、才扣费,我(及本工具)不能代点。发起前先 pipeline_status 看清现状。',
      inputSchema: {
        kind: z.enum(['asset_image', 'board_image', 'video']).describe('整步生成哪类付费媒体:asset_image/board_image/video'),
      },
    },
    async ({ kind }) => asContent(await postToHub('run_media_step', { kind })),
  );

  // ── 写 · 设剧本档位双确认门槛(不花钱;复用 m3 写 snap.scriptAutoMode)──
  server.registerTool(
    'set_script_auto_mode',
    {
      title: 'Set script auto mode (outline/full-script gates)',
      description:
        '设「从零写剧本」的档位门槛(不花钱,只改起跑配置):mode=confirm-each(★从零写剧本默认推荐:管线在剧本阶段【先停大纲过目卡、再停完整剧本过目卡】各等确认才拆分镜)/' +
        'auto-complete(剧本阶段不停闸,仅用户明确要"别停"时)。起跑前先按"是否从零写完整剧本"设好。管线运行中/停卡时改无效(本轮已按旧配置在跑)。',
      inputSchema: {
        mode: z.enum(['confirm-each', 'auto-complete']).describe('剧本档位:confirm-each(双确认门槛,推荐)/auto-complete(不停闸)'),
      },
    },
    async ({ mode }) => asContent(await postToHub('set_script_auto_mode', { mode })),
  );

  // ── 写 · AI 批量审核并修正某通道全部提示词(不花钱)──
  server.registerTool(
    'review_prompts',
    {
      title: 'AI-review and fix all prompts in a channel',
      description:
        'AI 批量【审核并修正】某通道全部提示词的 bug(不花钱;取景自洽/保留锚定段,逐条只在有问题时改,可在双通道页历史还原)。' +
        'channel=image(默认,审图片提示词)/video(审视频提示词)。用于:出图/出视频前自检一遍提示词质量。',
      inputSchema: {
        channel: z.enum(['image', 'video']).optional().describe('审哪条通道:image(默认)/video'),
      },
    },
    async ({ channel }) => asContent(await postToHub('review_prompts', { channel })),
  );

  // ════════════════════════════════════════════════════════════════════════════════════════
  // ★opencode parity round3·套件1:跨集一致性(跨集/跨工程对齐角色形象,治长剧"各集换脸")。
  //   全部【复用 m3 既有实现】——postToHub(动作名,入参) → 渲染端 makeExecutor 调同一份 m3 工具执行器,绝不重写血缘/对齐逻辑。
  //   只读类(list_*/build_index/consistency_scan)+ align_character(钉pin+统一主图,不重出图)都【不出网、不扣费】;
  //   唯一付费 cascade_redo 必走面板 RegenModal 确认卡(预选受影响组),物理上不在 MCP 里扣费。
  // ════════════════════════════════════════════════════════════════════════════════════════

  // ── 读 · 列本项目各集 ──
  server.registerTool(
    'list_episodes',
    {
      title: 'List episodes of current project',
      description:
        '列出【当前项目】的各集清单(一部多集短剧=一个项目装多集,按 group.episode 分集):每集给集号+标题、分镜组数、在场角色、已出图/视频数。' +
        '只读、不出网、不扣费。是跨集一致性操作的入口——先看清有哪些集、各集有没有数据,再 consistency_scan/align_character。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('list_episodes', {})),
  );

  // ── 读 · 列磁盘上所有短剧工程 ──
  server.registerTool(
    'list_projects',
    {
      title: 'List all drama projects on disk',
      description:
        '列出【磁盘上所有短剧工程】(最近项目列表,跨不同短剧项目):每个给名称、分集数、角色数、分镜组数、已出图/视频数、是否当前打开。' +
        '只读、不出网、不扣费。区分:同一部剧的各集用 list_episodes;不同短剧项目之间汇总才用本工具。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('list_projects', {})),
  );

  // ── 读 · 建全局资产索引(跨集/跨工程汇总每角色形象总账) ──
  server.registerTool(
    'build_global_asset_index',
    {
      title: 'Build cross-episode global asset index',
      description:
        '建「全局资产索引」:跨集/跨工程汇总每个角色的(基准图+各集出现+状态变体+钉基准pin情况),给一张全员跨集形象总账。' +
        '纯只读现算、不出网、不扣费、不新建文件。是 consistency_scan 的数据底座、align_character 的对齐目标来源。' +
        'scope=this-project(默认,当前项目按集)/all-projects(磁盘所有工程汇总);characterName 不填=全员(只看角色)。',
      inputSchema: {
        scope: z.enum(['this-project', 'all-projects']).optional().describe('范围:this-project(默认,当前项目各集)/all-projects(磁盘所有工程)'),
        characterName: z.string().optional().describe('可选:只汇总某角色;不填=全员角色'),
      },
    },
    async ({ scope, characterName }) => asContent(await postToHub('build_global_asset_index', { scope, characterName })),
  );

  // ── 读 · 扫某角色跨集一致性出问题清单 ──
  server.registerTool(
    'consistency_scan',
    {
      title: 'Scan cross-episode character consistency',
      description:
        '扫描某角色(或全员)跨集一致性,出【问题清单】按严重度排序,每条带"在第几集/哪工程+缺什么+建议怎么修"。只读、不出网、不扣费。' +
        '★诚实口径:this-project=一部多集剧各集共享同一条角色资产,本工具检查的是该角色【钉基准pin了没】+各集pin是否一致+变体齐不齐;' +
        'all-projects(各集=各兄弟工程)才报"各集主图不同/某集缺角色"。扫出问题后引导用户说「把各集XX统一」触发 align_character。',
      inputSchema: {
        scope: z.enum(['this-project', 'all-projects']).optional().describe('范围:this-project(默认)/all-projects'),
        characterName: z.string().optional().describe('可选:只扫某角色;不填=扫全员'),
      },
    },
    async ({ scope, characterName }) => asContent(await postToHub('consistency_scan', { scope, characterName })),
  );

  // ── 写 · 把某角色基准形象对齐到各集(钉pin+统一主图,不重出图=不扣费) ──
  server.registerTool(
    'align_character',
    {
      title: 'Align a character across episodes',
      description:
        '把某角色基准形象【对齐到各集】(真落地、真生效到后续出图保形;不出网、本工具不重出图=不扣费)。' +
        '★诚实口径:this-project=各集共享同一条资产,本工具主要给该角色【钉 asset-pin 基准】(锁定参考图优先位,治分镜图重生漂移),' +
        '统一主图在共享资产下是 no-op;all-projects 才真正统一各工程主图。基准图优先级:baselineImageUrl(显式http URL)> baselineEpisode(用第几集那张)> 自动选已钉/最高频那张。' +
        '不传 baselineImageUrl 时务必先 consistency_scan/build_global_asset_index 让用户确认选哪张。△ 对齐后要明确建议用户对引用该角色的各集分镜图/视频重生,新基准才会真带进画面。',
      inputSchema: {
        characterName: z.string().describe('要对齐的角色名(如 女主、沈砚)'),
        scope: z.enum(['this-project', 'all-projects']).optional().describe('范围:this-project(默认)/all-projects'),
        baselineImageUrl: z.string().optional().describe('可选:显式指定基准图(必须是 http(s) 公网地址)'),
        baselineEpisode: z.number().optional().describe('可选:用第几集那张当基准'),
      },
    },
    async ({ characterName, scope, baselineImageUrl, baselineEpisode }) =>
      asContent(await postToHub('align_character', { characterName, scope, baselineImageUrl, baselineEpisode })),
  );

  // ── 读 · 算改某资产后下游受影响的镜/组(级联影响,只读不花钱) ──
  server.registerTool(
    'cascade_impact',
    {
      title: 'Analyze cascade impact of an asset change',
      description:
        '【只读不花钱】算"改了某资产(角色/场景/道具)后,下游有哪些镜头组/镜头的分镜图、视频已过时、需重做"。' +
        '基于资产引用血缘精确算受影响范围,返回受影响镜头组清单+哪些已出图/已出视频(=真需要重做的)。' +
        '是 cascade_redo 的前置侦察——先看影响面、再决定要不要级联重做。crossEpisode=true 附带提示跨集同名角色也可能受影响。',
      inputSchema: {
        assetName: z.string().describe('改了哪个资产(角色/场景/道具名)'),
        crossEpisode: z.boolean().optional().describe('可选:true=附带提示跨集同名角色也可能受影响(需配合 consistency_scan);默认 false'),
      },
    },
    async ({ assetName, crossEpisode }) => asContent(await postToHub('cascade_impact', { assetName, crossEpisode })),
  );

  // ── 写 · 级联重做受影响组(★付费,必走面板确认卡,本工具绝不扣费) ──
  server.registerTool(
    'cascade_redo',
    {
      title: 'Cascade-redo affected shots (via confirm card)',
      description:
        '改了某资产后,把【下游受其影响、且已经出过图/出过视频】的镜头组级联重做(只重做受影响的、跳过没引用该资产的,不浪费钱)。' +
        '★红线:本工具【不扣费】——它只让「一键全自动」面板弹出付费确认卡(RegenModal,且已【预选】算好的受影响组),' +
        '必须用户在卡上亲自点「确认生成」才真跑、才扣费,我(及本工具)不能代点。发起前建议先 cascade_impact 看影响面。' +
        'scope:board=只重做受影响组的分镜图 / video=只重做受影响组的视频 / both=分镜图+视频都重做(默认 board;both 会分两次弹卡)。',
      inputSchema: {
        assetName: z.string().describe('改了哪个资产(角色/场景/道具名)'),
        scope: z.enum(['board', 'video', 'both']).optional().describe('重做范围:board(默认,分镜图)/video(视频)/both(都重做)'),
      },
    },
    async ({ assetName, scope }) => asContent(await postToHub('cascade_redo', { assetName, scope })),
  );

  // ════════════════════════════════════════════════════════════════════════════════════════
  // ★opencode parity round3·套件2:记忆(存事实/偏好/角色锚点/导演规则/角色状态,跨对话+跨集复用)。
  //   全部【复用 m3 既有实现】——postToHub → 渲染端 makeExecutor 调同一份 m3 工具执行器,绝不重写。
  //   只读/写本机 memoryStore(双层目录:全局 userData + 工程 projectRoot),全部【不出网、不扣费】。
  // ════════════════════════════════════════════════════════════════════════════════════════

  // ── 写 · 存一条结构化长期记忆 ──
  server.registerTool(
    'remember',
    {
      title: 'Store a structured long-term memory',
      description:
        '把一条【结构化】长期记忆存入啊机记忆库(type 分区+双层目录,下次对话起也读得到;不出网、不扣费)。' +
        'type 必须是:media-style(画面风格固化)/asset-pin(资产钉住:content 格式「资产名 + 图片URL」,管线起跑/重生会解析URL注入参考图优先位治换脸)/' +
        'character-pref(角色偏好)/style-fav(风格收藏)/workflow-pref(流程偏好)/character-state(角色状态,优先用 remember_character_state)/' +
        'director-rule(导演规则,优先用 remember_director_rule)/general(通用要点)。content=单条完整可读中文要点(≤600字符)。' +
        'scope 默认 project(本工程私有)、不在项目中必须显式传 global(跨项目复用)。',
      inputSchema: {
        type: z.enum(['media-style', 'asset-pin', 'character-pref', 'style-fav', 'workflow-pref', 'character-state', 'director-rule', 'general']).describe('记忆分类'),
        content: z.string().describe('记忆正文(单条完整可读,≤600字符)'),
        scope: z.enum(['project', 'global']).optional().describe('作用域:project(默认,本工程)/global(跨项目复用)'),
      },
    },
    async ({ type, content, scope }) => asContent(await postToHub('remember', { type, content, scope })),
  );

  // ── 读 · 检索记忆库 ──
  server.registerTool(
    'recall_memories',
    {
      title: 'Recall memories from the memory store',
      description:
        '按 type/scope/关键词过滤检索啊机记忆库(只读、不出网、不扣费;返回 id+type+scope+content+updatedAt)。' +
        '用于:想看以前记过什么/按关键词搜某条记忆/找回某条记忆 id 去 forget/回答前对齐用户偏好。' +
        'typeFilter 缺省=全部都看;scopeFilter 缺省=global+project 叠加(本工程优先);query=可选关键词(content 包含匹配,大小写不敏感)。',
      inputSchema: {
        typeFilter: z.enum(['media-style', 'asset-pin', 'character-pref', 'style-fav', 'workflow-pref', 'character-state', 'director-rule', 'general']).optional().describe('可选:只看某 type'),
        scopeFilter: z.enum(['project', 'global']).optional().describe('可选:只看某 scope;缺省=两者叠加'),
        query: z.string().optional().describe('可选:关键词(content 包含匹配)'),
      },
    },
    async ({ typeFilter, scopeFilter, query }) => asContent(await postToHub('recall_memories', { typeFilter, scopeFilter, query })),
  );

  // ── 写 · 按 id 删一条记忆 ──
  server.registerTool(
    'forget',
    {
      title: 'Forget a memory by id',
      description:
        '按 id 删除一条已存的长期记忆(不出网、不扣费;穿全局+项目两 scope 查找,找到即删并落盘)。' +
        'id 由 recall_memories 返回(以 mem_ 开头);不知道 id 时先 recall_memories 找出来再 forget。',
      inputSchema: {
        id: z.string().describe('recall_memories 返回的记忆 id(以 mem_ 开头)'),
      },
    },
    async ({ id }) => asContent(await postToHub('forget', { id })),
  );

  // ── 写 · 记角色锚点(基准形象,给人看的意图层,作 align_character 默认基准来源) ──
  server.registerTool(
    'remember_character_anchor',
    {
      title: 'Remember a character anchor (baseline image)',
      description:
        '记「角色锚点」:把某角色的(基准图URL+谁是基准+备注)钉成一条可读记忆(character-pref 类),作为下次 align_character 的默认基准来源与跨集对齐的审计锚点(不出网、不扣费)。' +
        '区别于 asset-pin 由引擎注入,这条是元信息/意图层、给人看。已有同角色锚点会先删旧再写新(保持单一基准)。scope=project(默认)/global。',
      inputSchema: {
        characterName: z.string().describe('角色名'),
        baselineImageUrl: z.string().describe('基准图(必须是 http(s) 公网地址)'),
        note: z.string().optional().describe('可选:备注'),
        scope: z.enum(['project', 'global']).optional().describe('作用域:project(默认)/global'),
      },
    },
    async ({ characterName, baselineImageUrl, note, scope }) =>
      asContent(await postToHub('remember_character_anchor', { characterName, baselineImageUrl, note, scope })),
  );

  // ── 写 · 记导演规则(持久创作偏好,生成分镜图时真注入提示词遵守) ──
  server.registerTool(
    'remember_director_rule',
    {
      title: 'Remember a directing rule',
      description:
        '记一条「导演规则」(用户显式的持久创作偏好,存进受保护记忆,生成分镜图时会真注入提示词遵守、不会被普通记忆挤掉;不出网、不扣费)。' +
        '用于"以后女主都用低角度仰拍/全片都用冷色调/打斗戏统一用荷兰角"等持久审美约束。' +
        'rule=规则正文(中文);appliesTo=适用范围(可选,缺省"全片":传"全片"无条件注入每张图,传角色名只在该角色在场镜头注入,传场景类型只在命中该场景的镜头注入)。' +
        'scope 默认 global(导演审美多跨项目复用),本剧专属传 project。已有同范围相近规则会先删旧再写新。',
      inputSchema: {
        rule: z.string().describe('规则正文(中文,如「低角度仰拍」「冷色调」)'),
        appliesTo: z.string().optional().describe('适用范围(可选,缺省"全片":全片/角色名/场景类型)'),
        scope: z.enum(['project', 'global']).optional().describe('作用域:global(默认)/project'),
      },
    },
    async ({ rule, appliesTo, scope }) => asContent(await postToHub('remember_director_rule', { rule, appliesTo, scope })),
  );

  // ── 写/读 · 记/列角色状态时间线(某角色从第几集起进入什么状态;生成端状态机真消费) ──
  server.registerTool(
    'remember_character_state',
    {
      title: 'Remember/list a character state timeline',
      description:
        '记一条「角色状态」进时间线(某角色从第几集起进入什么状态,如受伤/换装/痊愈;不出网、不扣费)。' +
        '△ 延续语义:状态会一直延续到设下一条覆盖状态为止——「林天第3集受伤」会让第3集及之后都受伤,想某集恢复必须显式再设一条「痊愈/正常」。' +
        '出分镜图前引擎按 group.episode 算本集该角色应处状态,命中同名变体(asset.variants 同 label)就自动换图。' +
        'action=set(默认,记一条:character+episodeFrom+state)/list(列某角色状态时间线·只读,显示每条延续区间)。scope 固定 project(本剧私有)。',
      inputSchema: {
        character: z.string().describe('角色名'),
        action: z.enum(['set', 'list']).optional().describe('set(默认,记一条)/list(列时间线·只读)'),
        episodeFrom: z.number().optional().describe('set 用:从第几集起进入该状态(正整数)'),
        state: z.string().optional().describe('set 用:状态标签(要与该角色已有变体 label 对得上,如「受伤」「华服」)'),
        stateImageUrl: z.string().optional().describe('set 可选:该状态对应的图片 URL'),
      },
    },
    async ({ character, action, episodeFrom, state, stateImageUrl }) =>
      asContent(await postToHub('remember_character_state', { character, action, episodeFrom, state, stateImageUrl })),
  );

  log('pipeline_* tools registered (no network, no billing): read_project/pipeline_status/push_to_pipeline/start_pipeline/approve_gate + [Batch2] resume_pipeline/abort_pipeline/set_pipeline_mode/set_host_mode/set_input_is_script/set_workflow_preset/set_step_skill/set_generation_params + [round2] regenerate_step/add_shot/delete_shot/set_shot_duration/update_shot_desc/rewrite_shot_prompt/rebind/run_media_step(confirm-card·no-billing)/set_script_auto_mode/review_prompts + [round3·cross-episode] list_episodes/list_projects/build_global_asset_index/consistency_scan/align_character/cascade_impact/cascade_redo(confirm-card·no-billing) + [round3·memory] remember/recall_memories/forget/remember_character_anchor/remember_director_rule/remember_character_state');
}
