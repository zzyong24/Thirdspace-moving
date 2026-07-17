// prompt_tools.mjs —— 外部 AI(Claude/Codex)经 MCP 读/改当前项目【提示词】的 fanzi_* 工具组(提示词 MCP 第1期)。
//
// 【性质】与 canvas_*/pipeline_* 同走画布 hub(本机回环 POST /canvas-op),不出网/不扣费/不读 API_KEY。
//   读类(list/get/pack/validate/skill)+ propose:渲染端读快照/暂存即返回,默认 15s 超时。
//   写类(apply/set/clear):要等用户在渲染端 diff 卡上亲点 → HTTP 超时拉到 178s(略长于 hub PROMPT_OP_WATCHDOG 175s,
//     确保 hub 先 fail-secure 回执、MCP 不先超时悬空)。真正写入物理上发生在【正打开的面板】(resultRef.current 上二次校验 beforeHash),
//     本组只下意图,绝不在这里改数据/不具备扣费能力(全程不花钱)。
//   skill 第1期【只读】:可读母本,无写工具(可在对话里给修改建议文本,但不落 .md)。
//
// 注意:本文件只 import zod + canvas_hub_client(node:http/crypto),绝不 import https / loadApiKey()。
import { z } from 'zod';
import { postToHub } from './canvas_hub_client.mjs';
import { withHeartbeat } from './progress_heartbeat.mjs'; // ★写类(apply/set/clear)等用户看 diff 卡可能 >60s,全程发 progress 心跳防外部客户端超时

/** 写类工具 HTTP 超时(ms):略长于 hub PROMPT_OP_WATCHDOG_MS(175s),让 hub 先回执。 */
const LONG_TIMEOUT_MS = 178000;

function asContent(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

/**
 * 注册 fanzi_* 提示词工具组(11 只:7 读 + 4 写)。
 * registerTool 形态与 pipeline_tools / canvas_tools 同构;MCP 工具名→postToHub 的 op 名(prompt_*)由 handler 翻译。
 */
export function registerPromptTools(server) {
  // ─────────────── 读(只读·不扣费·快) ───────────────
  server.registerTool(
    'fanzi_get_context',
    {
      title: 'Read current project context',
      description: '读当前打开项目的上下文总览(项目名/根目录/题材风格/集·组·段统计)。只读、不出网、不扣费。改提示词前先看现状。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('read_project', { section: 'overview' })),
  );

  server.registerTool(
    'fanzi_list_prompts',
    {
      title: 'List project prompt entries',
      description:
        '列当前项目的提示词条目,按优先级 board(线稿故事板大图)→video(视频)→shot(单镜)→asset(资产)。' +
        '每条含 id / type / 集组段号 / 摘要 / hash(改这条时把 hash 当 beforeHash 传)。可按 episodeNo / type 过滤。只读。',
      inputSchema: {
        episodeNo: z.number().optional().describe('只列该集(不传=全片)'),
        type: z.enum(['shot', 'board', 'video', 'asset']).optional().describe('只列该类型'),
      },
    },
    async (a) => asContent(await postToHub('prompt_list', a)),
  );

  server.registerTool(
    'fanzi_get_prompt',
    {
      title: 'Get one prompt full text',
      description:
        '取一条提示词全文 + 当前 hash(改它时把 hash 作为 beforeHash 传,防旧覆盖新)。' +
        'id 格式:board:<组号>:image / shot:<镜号>:image / seg:<段号>:video(无段时 group:<组号>:video) / asset:<资产名>:visual。只读。',
      inputSchema: { id: z.string().describe('提示词 id') },
    },
    async (a) => asContent(await postToHub('prompt_get', a)),
  );

  server.registerTool(
    'fanzi_get_episode_prompt_pack',
    {
      title: 'Get whole-episode prompt pack',
      description:
        '整集打包(整集审查首选):拍摄剧本原文 sourceEpisodeText + 每组 boardImagePrompt + 各镜 imagePrompt + videoSegments 的 videoPrompt + 本集相关 assets 的 visualPrompt,各条都带 hash。只读、免逐条 get。',
      inputSchema: { episodeNo: z.number().describe('第几集') },
    },
    async (a) => asContent(await postToHub('prompt_pack', a)),
  );

  server.registerTool(
    'fanzi_get_episode_binding_pack',
    {
      title: 'Get reference-binding pack (read-only)',
      description:
        '参考图绑定包(审查"实际绑定的参考图对不对"用·只读不写绑定·一次调用=完整绑定审查视图):' +
        '①assets[](kind/name/visualPrompt/imageUrl/localImage/variants[变体id+label+图+提示词]) ' +
        '②refsByEpisode[本集](characters name+variantId / scenes / props) ' +
        '③groups[](groupId/episode/sceneRef/variantPlan/镜内 characterNames+sceneRefs+propRefs/**boardImagePrompt 正文+boardHash**/boardImagePrompt 里的 reference 锚点) ' +
        '④videoSegments[](groupId/parentGroupId/episode/**videoPrompt 正文+videoHash**/videoPrompt 里的 reference 锚点) ' +
        '⑤diagnostics[](锚点找不到资产 / 状态无对应变体 / 引用资产或变体缺参考图 / 看板组无派生视频段 / 视频提示词镜号越界)。' +
        '传 episodeNo 看一集;不传看全片。',
      inputSchema: { episodeNo: z.number().optional().describe('第几集(不传=全片)') },
    },
    async (a) => asContent(await postToHub('prompt_binding_pack', a)),
  );

  server.registerTool(
    'fanzi_validate_episode_prompts',
    {
      title: 'Validate episode prompts',
      description:
        '整集分析回执(只读·不改):①视频段密度超硬上限 ②资产绑定缺失 ③组内场景跳变 ④board prompt 为空(确定性);' +
        '⑤漏剧情/动作断层=返回「源文拍点 sourceBeats ↔ 镜头摘要 shotSummaries」对齐数据,供你语义判断。先 validate 找问题→再 propose 改。',
      inputSchema: { episodeNo: z.number().describe('第几集') },
    },
    async (a) => asContent(await postToHub('prompt_validate', a)),
  );

  server.registerTool(
    'fanzi_list_skills',
    {
      title: 'List skills (read-only)',
      description: '列各步在用的 skill(id/name/slot)。★第1期 skill 只读,无写工具。',
      inputSchema: {},
    },
    async () => asContent(await postToHub('prompt_skill_list', {})),
  );

  server.registerTool(
    'fanzi_get_skill',
    {
      title: 'Get skill source (read-only)',
      description: '读某个 skill 的母本正文。★第1期只读不可写——可在对话里给修改建议文本,但不落 sk_core/tpl 文件(第2期再开写)。',
      inputSchema: { id: z.string().describe('skill id') },
    },
    async (a) => asContent(await postToHub('prompt_skill_get', a)),
  );

  // ─────────────── 写(不花钱·经渲染端 diff 卡/面板落地·HTTP 长超时) ───────────────
  server.registerTool(
    'fanzi_propose_prompt_patches',
    {
      title: 'Propose prompt patches (stage diff)',
      description:
        '批量提案:逐条算 diff + 标 stale(beforeHash 与当前不符=内容已变),暂存返回 { patchSetId, diffs }(不写)。' +
        '每条 patch={ id, newText, beforeHash }(beforeHash 取自 fanzi_get_prompt/pack/list 的 hash)。' +
        '随后用 fanzi_apply_prompt_patches(patchSetId) 弹卡让用户确认落地。',
      inputSchema: {
        patches: z.array(z.object({
          id: z.string(),
          newText: z.string(),
          beforeHash: z.string(),
        })).describe('要改的提示词补丁数组'),
        note: z.string().optional().describe('一句话说明本次改动'),
      },
    },
    async (a) => asContent(await postToHub('prompt_propose', a)),
  );

  server.registerTool(
    'fanzi_apply_prompt_patches',
    {
      title: 'Apply staged prompt patches (user confirms)',
      description:
        '应用已 propose 的 patchSet:软件里弹 diff 卡,用户亲点「确认落地」才写(在最新内存上二次校验 beforeHash,内容已变的条目自动跳过并报 skippedStale)。' +
        '★需用户在桌面端确认,可能等较久;用户取消→不写、暂存被丢弃。',
      inputSchema: { patchSetId: z.string().describe('fanzi_propose_prompt_patches 返回的 id') },
    },
    withHeartbeat('等待确认落地', async (a) => asContent(await postToHub('prompt_apply', a, LONG_TIMEOUT_MS))),
  );

  server.registerTool(
    'fanzi_set_prompt',
    {
      title: 'Set one prompt',
      description:
        '改一条提示词,必带 beforeHash(取自 fanzi_get_prompt 的 hash)。' +
        'mode=propose(默认):弹 diff 卡,用户确认才落;mode=direct:不弹卡立即写(仍二次校验 beforeHash + 旧值进历史可回档)。' +
        'id 格式同 fanzi_get_prompt。不花钱。',
      inputSchema: {
        id: z.string(),
        newText: z.string(),
        beforeHash: z.string().describe('当前值的 hash,防旧覆盖新'),
        mode: z.enum(['propose', 'direct']).optional().describe('propose=弹卡确认(默认) / direct=直写'),
      },
    },
    withHeartbeat('等待确认落地', async (a) => asContent(await postToHub('prompt_set', a, LONG_TIMEOUT_MS))),
  );

  server.registerTool(
    'fanzi_clear_board_prompt',
    {
      title: 'Clear a group board prompt (escape hatch)',
      description:
        '清空某组的线稿故事板提示词(boardImagePrompt)→ 下次重生分镜图时会重跑 skill 重新生成提示词(逃生口:想丢掉编辑版、让 AI 重写一版时用)。' +
        '★必带 beforeHash(先 fanzi_get_prompt「board:<组号>:image」拿 hash);清空前二次校验,内容已变则拒(不误清)。原值进历史可回档。',
      inputSchema: {
        groupId: z.string().describe('组号,如 G001'),
        beforeHash: z.string().describe('该组 board 提示词当前 hash(先 fanzi_get_prompt 拿)'),
      },
    },
    withHeartbeat('清空看板提示词', async (a) => asContent(await postToHub('prompt_clear_board', a, LONG_TIMEOUT_MS))),
  );
}
