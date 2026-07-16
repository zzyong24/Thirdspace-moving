// skill_tools.mjs —— opencode 大脑「自著 skill」MCP 工具组(list_skills / create_skill)。
//
// 【为什么要这一组】
//   啊机在跑某一步(拆分镜/出图提示词/视频提示词…)时,如果现成的内置/用户 skill 都不合用,
//   原本只能将就。本组让它能:先 list_skills 查有没有现成的合适 skill;没有就 create_skill
//   写一个【独立的新 skill】落进运行期自定义库,再用 set_step_skill 挂到该步立即生效。
//   —— 每一步都能自扩展,且【绝不覆盖/编辑任何内置或用户已有 skill】(沙箱:只新增 sk_c_* 条目)。
//
// 【性质:和 canvas_*/pipeline_* 同一条回程信道,复用现成 hub,纯本地】
//   · 不出网、不扣费、不读 API_KEY、不 import https —— 只 postToHub(name,args) 走本机回环画布 hub,
//     由渲染端 canvasWriteDispatcher 派发:create_skill→addCustomStepSkill 写 localStorage;list_skills→读库。
//   · 物理上不具备扣费能力(与 generate_* 彻底分文件)。
//
// 【永不死等】hub 未配置/连不上/超时 → postToHub 返回 { ok:false, reason } —— 绝不抛、不卡死大脑。
//
// 注意:本文件只 import zod + canvas_hub_client(node:http/crypto),绝不 import https / loadApiKey()。

import { z } from 'zod';
import { postToHub } from './canvas_hub_client.mjs';

const log = (...a) => process.stderr.write('[fanzi-mcp:skill] ' + a.join(' ') + '\n');

/** 把回执包成 MCP content(与 server.mjs / pipeline_tools.mjs 既有 { content:[{type:text,text:JSON}] } 同构)。 */
function asContent(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

/**
 * 在给定 MCP server 上注册自著 skill 工具组(2 只:list_skills / create_skill)。
 * registerTool 形态与 pipeline_tools.mjs 完全同构;每个 handler 只 postToHub(动作名,入参)→asContent。
 * 动作名与渲染端 canvasWriteDispatcher 的分支字符串契约对齐(list_skills / create_skill)。
 */
export function registerSkillTools(server) {
  // ── 读 · 列出现有 skill(零副作用、不出网、不扣费;create 前【先查有没有现成的】) ──
  server.registerTool(
    'list_skills',
    {
      title: 'List existing pipeline skills',
      description:
        '列出当前可用的步骤 skill(内置 + 用户自定义 + 自著),可按 slot 过滤。只读、不出网、不扣费。' +
        '★用法:某一步要特殊效果时,先 list_skills(slot=该步槽位) 看有没有现成合适的 skill 可直接 set_step_skill 用;' +
        '确实没有合适的,再 create_skill 写一个新的。别一上来就建,先查重。',
      inputSchema: {
        slot: z
          .string()
          .optional()
          .describe('只看某步槽位的候选(如 rewrite/assets/storyboard/image/video_seedance/video_premium/board_portrait…);不传=列全部'),
      },
    },
    async ({ slot }) => asContent(await postToHub('list_skills', { slot })),
  );

  // ── 写 · 新建一个【独立】自著 skill(纯本地写库,不出网/不扣费;沙箱:只新增,绝不覆盖内置/已有) ──
  server.registerTool(
    'create_skill',
    {
      title: 'Create a new authored skill for a pipeline step',
      description:
        '当某一步缺合适的现成 skill 时,新建一个【独立的自著 skill】写进运行期 skill 库(纯本地、不出网、不扣费)。' +
        '★前提:先用 list_skills 查过没有合适的现成 skill。★沙箱铁律:本工具只【新增】一个全新 skill,' +
        '绝不覆盖/编辑任何内置默认 skill 或用户已有 skill —— 你写的是【多出来的可选项】。' +
        '建完会返回 skillId;要让它在该步生效,再调 set_step_skill(slot=该槽位, skillId=返回的 id) 并重生/重跑该步。' +
        '入参:slot=步骤槽位(必填;特殊片段用 fragment);name=中文人话名(必填);content=skill 正文(必填,JSON-native 协议正文,' +
        '别夹 ```json 围栏、别写"只输出纯文本"与 JSON 槽矛盾的话);theme=可选题材标。正文不能含控制字符,上限 64KB。',
      inputSchema: {
        slot: z
          .string()
          .describe('步骤槽位 SkillSlotId(rewrite/assets/storyboard/p2/image/video_seedance/video_vidu/video_premium/board_landscape/board_portrait… 或 fragment 共享片段)'),
        name: z.string().describe('中文人话名,如「泰剧悬疑·拆分镜」「赛博朋克·图片提示词」'),
        content: z.string().describe('skill 正文(系统提示词/片段正文)。遵循该槽输出协议;别夹代码围栏、别与 JSON 槽协议矛盾'),
        kind: z.enum(['system', 'fragment']).optional().describe('system=完整系统提示词(默认)/fragment=共享片段;不传按 slot 推断'),
        theme: z.string().optional().describe('题材标(可选,便于在 Skill 库里归类)'),
      },
    },
    async ({ slot, name, content, kind, theme }) =>
      asContent(await postToHub('create_skill', { slot, name, content, kind, theme })),
  );

  log('skill tools registered (no network, no billing, sandboxed = only add new sk_c_*): list_skills/create_skill');
}
