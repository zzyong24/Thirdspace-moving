// canvas_tools.mjs —— opencode 大脑可调的「画布写入」MCP 工具组（M2c）。
//
// 【性质：与 generate_image/video 彻底分开的另一类工具线】
//   · 媒体生成线（server.mjs 里的 generate_*）：出网到中转站、扣费、返回 url。
//   · 画布写入线（本文件 canvas_*）：**不出网、不扣费、不读 API_KEY、不 import https**——
//     它只把「把节点写进画布」的意图，经主进程画布 hub（本机回环 HTTP）递给渲染端 store，等回执。
//   正确范式：generate_image（确认→扣费→拿 url）→ canvas_create_node(result:url)（挂上去，不花钱）。
//   这是对 2.0.81「自动扣费」灾难的结构性免疫：canvas_* 物理上没有花钱的能力（设计文档 §7.3）。
//
// 【它怎么够到渲染端】
//   本 MCP server 是 opencode serve 的 stdio 子进程，够不到渲染端。它够得到的是「画布 hub」——
//   主进程起的本机回环端点，地址 + 一次性 ticket 经 serve env 注入（FANZI_CANVAS_HUB_URL / _TICKET）。
//   handler POST 意图到 hub/canvas-op，hub 经 IPC 推渲染端执行、收回执，再 HTTP 响应回 handler。
//   handler 把回执原样返回给大脑（结构化 JSON）。opId 由 handler 生成，与回执配对。
//
// 【永不死等】hub 未配置 / 连不上 / 超时 → 返回 { ok:false, reason:'人话' }，绝不抛异常卡死大脑。
//
// 注意：本文件与 canvas_hub_client.mjs 都**只 import node:http + node:crypto**，绝不 import https，绝不 loadApiKey()。
// 跨进程链路（鉴权/opId 配对/超时 fail-secure）抽在 canvas_hub_client.mjs（零依赖、可独立烟测）。

import { z } from 'zod';
import { postToHub } from './canvas_hub_client.mjs';

const log = (...a) => process.stderr.write('[fanzi-mcp:canvas] ' + a.join(' ') + '\n');

/** 把回执包成 MCP content（与 server.mjs 既有 { content:[{type:text,text:JSON}] } 同构）。 */
function asContent(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

/**
 * 在给定 MCP server 上注册 canvas_* 工具组（11 只里本阶段接通读/写单节点/编组/重排；
 * 会扣费的 run_node 与整套 apply_result 走付费确认通道，留 M2a，不在此注册）。
 * registerTool 形态与 server.mjs 现有 generate_image 完全同构（title/description/inputSchema:zod/handler）。
 */
export function registerCanvasTools(server) {
  // ── A 组 · 读（零副作用、零确认） ──
  server.registerTool(
    'canvas_list_nodes',
    {
      title: 'List canvas nodes',
      description: '列出当前啊机画布上的节点摘要（id/类型/名字/是否有结果）。只读、不出网、不扣费。可选 type 过滤、limit 上限。',
      inputSchema: {
        type: z.string().optional().describe('只看某类节点：llm/imageGenerate/videoGenerate/input'),
        limit: z.number().optional().describe('最多返回几个（默认 60）'),
      },
    },
    async ({ type, limit }) => asContent(await postToHub('list_nodes', { type, limit })),
  );

  server.registerTool(
    'canvas_get_node',
    {
      title: 'Get one canvas node',
      description: '取画布上单个节点的详情（类型/名字/是否有结果/连入连出）。只读、不出网、不扣费。',
      inputSchema: { nodeId: z.string().describe('节点 id（先用 canvas_list_nodes 查）') },
    },
    async ({ nodeId }) => asContent(await postToHub('get_node', { nodeId })),
  );

  // ── B 组 · 写单节点（改本地 store，无确认——写盘象限，零扣费零出网） ──
  server.registerTool(
    'canvas_create_node',
    {
      title: 'Create a canvas node',
      description:
        '在啊机画布新建一个节点并落到本地画布（不出网、不扣费、可一键撤销）。type=llm/imageGenerate/videoGenerate/audioGenerate/input（音乐/音频用 audioGenerate）。' +
        'result 仅当你已经通过 generate_image/generate_video 拿到 url 时才填（把已生成的图/视频挂上节点）；' +
        '想让一个空节点出图请改用付费生成流程，本工具不会触发任何生成、不会花钱。',
      inputSchema: {
        type: z.enum(['llm', 'imageGenerate', 'videoGenerate', 'audioGenerate', 'input']).describe('节点类型（音乐/音频用 audioGenerate）'),
        prompt: z.string().optional().describe('节点的提示词/文本'),
        name: z.string().optional().describe('节点显示名'),
        result: z.string().optional().describe('已生成的图/视频 url（仅在你已花钱拿到 url 后填）'),
      },
    },
    async ({ type, prompt, name, result }) => asContent(await postToHub('create_node', { type, prompt, name, result })),
  );

  server.registerTool(
    'canvas_set_node_result',
    {
      title: 'Attach a result url to a node',
      description: '把一个已生成的图/视频/音频 url 挂到画布上某个 imageGenerate/videoGenerate/audioGenerate 节点（不出网、不扣费）。url 必须来自 generate_image/generate_video/generate_music（剪辑成片本地路径也可直接挂 videoGenerate）。',
      inputSchema: {
        nodeId: z.string().describe('目标节点 id'),
        url: z.string().describe('已生成的图/视频地址'),
      },
    },
    async ({ nodeId, url }) => asContent(await postToHub('set_node_result', { nodeId, url })),
  );

  server.registerTool(
    'canvas_update_node',
    {
      title: 'Update a canvas node',
      description: '改画布上某节点的字段（如提示词）。patch 是要改的字段对象（不出网、不扣费、可撤销）。',
      inputSchema: {
        nodeId: z.string().describe('目标节点 id'),
        patch: z.record(z.any()).describe('要改的字段对象，如 {"promptSuffix":"新提示词"}'),
      },
    },
    async ({ nodeId, patch }) => asContent(await postToHub('update_node', { nodeId, patch })),
  );

  server.registerTool(
    'canvas_connect_nodes',
    {
      title: 'Connect two canvas nodes',
      description: '在画布上把 sourceId 连到 targetId（不出网、不扣费、可撤销）。',
      inputSchema: {
        sourceId: z.string().describe('源节点 id'),
        targetId: z.string().describe('目标节点 id'),
      },
    },
    async ({ sourceId, targetId }) => asContent(await postToHub('connect_nodes', { sourceId, targetId })),
  );

  // ── C 组 · 自动编组/重排（复用渲染端 agenticLayout 现成纯函数；不出网不扣费） ──
  server.registerTool(
    'canvas_group_recent',
    {
      title: 'Group recent output nodes',
      description: '把你这一轮刚建/刚填结果的节点自动编组并重排到一块（不出网、不扣费）。传 nodeIds=本轮产出的节点 id。注意：组框组件未就位前当前只做重排。',
      inputSchema: {
        nodeIds: z.array(z.string()).describe('本轮产出的节点 id 列表'),
        label: z.string().optional().describe('分组标题'),
        relayout: z.boolean().optional().describe('是否顺手重排，默认 true'),
      },
    },
    async ({ nodeIds, label, relayout }) => asContent(await postToHub('group_recent', { nodeIds, label, relayout })),
  );

  server.registerTool(
    'canvas_relayout_group',
    {
      title: 'Relayout a group of nodes',
      description: '把一组节点按网格重新排列整齐（不出网、不扣费）。传 memberIds=要重排的节点 id。',
      inputSchema: {
        groupId: z.string().optional().describe('分组 id（可选）'),
        memberIds: z.array(z.string()).describe('要重排的节点 id 列表'),
        columns: z.number().optional().describe('每行几个，默认 3'),
      },
    },
    async ({ groupId, memberIds, columns }) => asContent(await postToHub('relayout_group', { groupId, memberIds, columns })),
  );

  log('canvas_* tools registered (no network, no billing): list/get/create/set_result/update/connect/group_recent/relayout_group');
}
