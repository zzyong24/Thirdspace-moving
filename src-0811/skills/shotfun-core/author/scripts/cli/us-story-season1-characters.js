#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { generateImage } from '../services/text-to-image-service.js';

const PROJECT_CODE = 'us-story-season1';
const ROOT = path.resolve('shotfun-output/projects/us-story-season1');
const OUT_DIR = path.join(ROOT, 'characters');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const CONCURRENCY = Number(process.env.SHOTFUN_IMAGE_CONCURRENCY || process.env.SHOTFUN_CONCURRENCY || 50);

const existingCharacters = {
  edward: {
    name: '爱德华·布莱克伍德',
    role: '第一代清教徒父亲、木匠',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-4931ead8/images/image-01.png',
    url: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/642a1243f23f47798665352b6dc174dd.png',
  },
  martha: {
    name: '玛莎·布莱克伍德',
    role: '第一代家庭支柱',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-d33de78f/images/image-01.png',
    url: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/bf6e4ad245c44f098d8944360811c0cc.png',
  },
  william_child: {
    name: '少年威廉·布莱克伍德',
    role: '第1-4集少年视角',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-3942153a/images/image-01.png',
    url: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/a3b8f1d6e8cd4429a6bbf48192b95899.png',
  },
  taho: {
    name: '塔霍',
    role: '万帕诺亚格猎人',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep2-3/runs/image-7f182458/images/image-01.png',
    url: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/84286e57ecaf4b4197c9d21085c72651.png',
  },
  samo: {
    name: '萨莫',
    role: '原住民翻译',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep2-3/runs/image-26a1692f/images/image-01.png',
    url: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/839373036d9343d197fff68097ea97ba.png',
  },
  jonathan_teen: {
    name: '乔纳森少年',
    role: '威廉之子，少年阶段',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-449e21a5/images/image-01.png',
  },
  jonathan_adult: {
    name: '乔纳森·布莱克伍德',
    role: '木匠兼邮路承包人',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-6372a484/images/image-01.png',
  },
  ruth: {
    name: '露丝·布莱克伍德',
    role: '乔纳森之妻，家庭账本管理者',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-3d1ada17/images/image-01.png',
  },
  thomas_adult: {
    name: '托马斯·布莱克伍德',
    role: '乔纳森之子，温和派父亲',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-fe59a3f5/images/image-01.png',
  },
  anne: {
    name: '安妮',
    role: '宗教异见女性',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-73ebef23/images/image-01.png',
  },
  cofi: {
    name: '科菲',
    role: '非洲裔被奴役者',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-11daa6b7/images/image-01.png',
  },
  franklin: {
    name: '富兰克林',
    role: '印刷商、邮政与美洲身份象征',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-163dee3c/images/image-01.png',
  },
  nathan_teen: {
    name: '少年内森·布莱克伍德',
    role: '第四代革命者的少年阶段',
    localPath: '/Users/jason/Documents/shotfun-agent/shotfun-output/projects/us-story-ep1/runs/image-57f120ce/images/image-01.png',
  },
};

const charactersToGenerate = {
  william_adult: {
    name: '成年威廉·布莱克伍德',
    role: '成年后的殖民地居民，经历土地、信仰、战争矛盾',
    prompt: 'adult white English Puritan settler man in his early 30s, same face family resemblance as a brown-haired colonial boy, observant serious eyes, simple 17th century New England wool coat, worn linen shirt, holding a small blank notebook, restrained realistic cinematic character reference portrait, full body, neutral grey studio background, historically plausible 1660s clothing, low saturation, no text, no watermark',
  },
  roger: {
    name: '罗杰',
    role: '宗教自由倡导者',
    prompt: 'Roger Williams inspired 17th century English Puritan dissenter, middle aged white man, thoughtful intense expression, plain dark colonial coat, white collar, leather gloves, carrying worn papers, realistic cinematic character reference portrait, full body, neutral grey studio background, 1630s New England, low saturation, no text, no watermark',
  },
  metacom: {
    name: '梅塔科姆',
    role: '万帕诺亚格领袖',
    prompt: 'Metacom King Philip inspired Wampanoag leader, Indigenous Northeastern Woodlands man in his 30s, dignified guarded expression, historically respectful deerskin and woven textile clothing, wampum details, no fantasy costume, realistic cinematic character reference portrait, full body, neutral grey studio background, 1670s New England, low saturation, no text, no watermark',
  },
  british_merchant: {
    name: '英国商人',
    role: '跨集贸易与帝国市场代表',
    prompt: '17th century English colonial merchant, middle aged white man, calculating expression, dark wool coat, wide brim hat, leather satchel, trade ledger, bolts of cloth suggested by small props, realistic cinematic character reference portrait, full body, neutral grey studio background, historically plausible 1600s clothing, low saturation, no text, no watermark',
  },
  plantation_owner: {
    name: '种植园主',
    role: '弗吉尼亚烟草种植园主',
    prompt: '17th century Virginia tobacco plantation owner, white man in his 40s, polished but morally cold expression, linen shirt, waistcoat, riding boots, broad hat, holding tobacco leaves and account papers, realistic cinematic character reference portrait, full body, neutral grey studio background, colonial Virginia, low saturation, no text, no watermark',
  },
  mary_servant: {
    name: '玛丽',
    role: '契约仆役女性',
    prompt: '17th century indentured servant woman named Mary, white young woman in her 20s, exhausted but resilient expression, rough linen dress, patched apron, work-worn hands, simple cap, realistic cinematic character reference portrait, full body, neutral grey studio background, Virginia colony, low saturation, no text, no watermark',
  },
  pastor: {
    name: '牧师',
    role: '新英格兰宗教权威',
    prompt: 'stern 17th century New England Puritan pastor, older white man with short beard, black clerical coat, white collar, holding a small Bible, severe expression, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  british_officer: {
    name: '英国军官',
    role: '英军与帝国秩序代表',
    prompt: '18th century British colonial officer, white man in his 40s, weathered disciplined face, dark blue red-trim military coat, tricorn hat held under one arm, sword at side, realistic cinematic character reference portrait, full body, neutral grey studio background, 1750s North America, low saturation, no text, no watermark',
  },
  frontier_farmer: {
    name: '边疆农民',
    role: '西进与土地冲突中的普通移民',
    prompt: '18th century colonial frontier farmer, white man in his 30s, rough beard, weathered face, homespun hunting shirt, leather belt, simple tools, tired defiant expression, realistic cinematic character reference portrait, full body, neutral grey studio background, Appalachian frontier, low saturation, no text, no watermark',
  },
  hatter: {
    name: '帽匠',
    role: '殖民地手工业者',
    prompt: '18th century colonial hatter artisan, white man in his 30s, practical focused expression, rolled sleeves, waistcoat with wool dust, holding a felt hat form and small tools, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  surveyor: {
    name: '测量员',
    role: '土地丈量与边界制造者',
    prompt: '17th century colonial surveyor, white man in his 30s, precise wary expression, plain coat, leather map tube, measuring chain and wooden stakes, realistic cinematic character reference portrait, full body, neutral grey studio background, Pennsylvania woods era, low saturation, no text, no watermark',
  },
  penn: {
    name: '威廉·宾',
    role: '贵格会殖民者与宾夕法尼亚创立者',
    prompt: 'William Penn inspired Quaker founder, white English man in his 30s, calm principled expression, plain dark Quaker coat, broad brim hat, simple collar, holding a folded charter, realistic cinematic character reference portrait, full body, neutral grey studio background, 1680s, low saturation, no text, no watermark',
  },
  colonial_lawyer: {
    name: '殖民地律师',
    role: '英国权利与殖民地法理代表',
    prompt: '18th century colonial lawyer in New England, white man in his 40s, sharp analytical expression, modest powdered wig, dark coat, legal papers and quill, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  planter_daughter: {
    name: '种植园主女儿',
    role: '南方种植园秩序中的年轻女性',
    prompt: '18th century Virginia plantation owner daughter, white young woman in her late teens, composed but uneasy expression, simple refined colonial dress, no glamour, holding a small book near a tobacco ledger, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  dutch_merchant: {
    name: '荷兰商人',
    role: '纽约多元贸易秩序代表',
    prompt: '17th century Dutch merchant in New Amsterdam, white man in his 40s, neat beard, dark merchant coat, broad hat, holding account book and small trade sample, pragmatic expression, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  jewish_immigrant: {
    name: '犹太移民',
    role: '纽约多元社区代表',
    prompt: '17th century Sephardic Jewish immigrant merchant clerk in New Amsterdam, man in his 30s, thoughtful cautious expression, modest dark coat, small cap, holding travel papers and ledger, historically respectful, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  bookkeeper: {
    name: '记账员',
    role: '城市贸易网络中的年轻记账员',
    prompt: 'young 17th century colonial bookkeeper, white man in his early 20s, ink-stained fingers, plain waistcoat, holding ledger and quill, alert observant expression, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  lenape_representative: {
    name: '莱纳佩代表',
    role: '宾夕法尼亚土地谈判代表',
    prompt: 'Lenape representative, Indigenous Northeastern Woodlands man in his 40s, dignified steady expression, historically respectful deerskin and woven textile clothing with wampum belt, no fantasy costume, realistic cinematic character reference portrait, full body, neutral grey studio background, 1680s Pennsylvania, low saturation, no text, no watermark',
  },
  catholic_immigrant: {
    name: '天主教移民',
    role: '马里兰宗教宽容议题代表',
    prompt: '17th century Catholic immigrant woman in Maryland, white woman in her 30s, wary hopeful expression, plain colonial dress and cloak, small rosary partly hidden in hand, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  protestant_merchant: {
    name: '新教商人',
    role: '宗教宽容冲突中的新教商人',
    prompt: '17th century Protestant colonial merchant in Maryland, white man in his 40s, guarded skeptical expression, dark wool coat, trade ledger, simple hat, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  tax_collector: {
    name: '英国税务员',
    role: '帝国税制代表',
    prompt: '18th century British tax collector in the colonies, white man in his 40s, formal dark coat, powdered wig, leather document case, holding stamped papers, stiff official expression, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  washington_young: {
    name: '年轻华盛顿',
    role: '法国与印第安人战争中的年轻军官',
    prompt: 'young George Washington inspired colonial officer, white man in his early 20s, tall composed but inexperienced expression, 1750s Virginia militia uniform, survey map case, boots muddy from frontier, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  land_speculator: {
    name: '土地商人',
    role: '西进利益驱动者',
    prompt: '18th century colonial land speculator, white man in his 40s, smooth persuasive expression, clean coat, rolled frontier map, deed papers, brass compass, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
  elisa_teen: {
    name: '少女伊莱莎·布莱克伍德',
    role: '第四代家族账本继承者',
    prompt: 'teenage colonial girl named Elisa Blackwood, white girl about 14, intelligent guarded expression, simple 18th century New England dress, holding a small household ledger, family resemblance to Blackwood line, realistic cinematic character reference portrait, full body, neutral grey studio background, low saturation, no text, no watermark',
  },
};

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const manifest = await loadManifest();

  for (const [id, character] of Object.entries(existingCharacters)) {
    manifest.characters[id] = {
      id,
      source: 'existing',
      ...character,
      ...(manifest.characters[id] || {}),
    };
  }

  for (const [id, character] of Object.entries(charactersToGenerate)) {
    manifest.characters[id] ||= { id, source: 'generated', ...character };
    manifest.characters[id].prompt ||= character.prompt;
    manifest.characters[id].name ||= character.name;
    manifest.characters[id].role ||= character.role;
  }
  await saveManifest(manifest);

  const targets = Object.values(manifest.characters)
    .filter((character) => character.source === 'generated')
    .filter((character) => !character.url && !character.localPath);

  await mapLimit(targets, CONCURRENCY, async (character) => {
    const result = await generateImage({
      projectCode: PROJECT_CODE,
      model: 'z-image',
      width: 1280,
      height: 720,
      prompt: character.prompt,
      wait: true,
    });
    const url = result.resultUrls?.[0];
    const localPath = result.localFiles?.[0]?.path || result.artifacts?.find((artifact) => artifact.kind === 'image')?.localPath;
    manifest.characters[character.id] = {
      ...manifest.characters[character.id],
      taskNo: result.taskNo,
      status: result.status || 'SUCCESS',
      url,
      localPath,
      completedAt: new Date().toISOString(),
    };
    await saveManifest(manifest);
    console.error(`character ${character.id}: ${url || localPath}`);
  });

  await saveManifest(manifest);
  console.log(JSON.stringify({
    ok: true,
    manifest: MANIFEST_PATH,
    total: Object.keys(manifest.characters).length,
    generated: Object.values(manifest.characters).filter((item) => item.source === 'generated' && (item.url || item.localPath)).length,
    missing: Object.values(manifest.characters).filter((item) => item.source === 'generated' && !item.url && !item.localPath).map((item) => item.id),
  }, null, 2));
}

async function loadManifest() {
  try {
    const data = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    return { ...data, characters: data.characters || {} };
  } catch {
    return {
      projectCode: PROJECT_CODE,
      createdAt: new Date().toISOString(),
      characters: {},
    };
  }
}

async function saveManifest(manifest) {
  const sorted = Object.fromEntries(Object.entries(manifest.characters).sort(([a], [b]) => a.localeCompare(b)));
  const output = {
    ...manifest,
    updatedAt: new Date().toISOString(),
    characters: sorted,
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  manifest.characters = sorted;
}

async function mapLimit(items, limit, mapper) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message, stack: error.stack }, null, 2));
  process.exit(1);
});
