import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = [
  path.join(root, 'dist/assets/index-CPAyzhTn.js'),
  path.join(root, 'src-recovered/renderer/assets/index-CPAyzhTn.js')
];

const literalReplacements = [
  ['https://api.fanziai.com/v1', 'http://127.0.0.1:8000/v1'],
  ['https://api.fanziai.com/', 'http://127.0.0.1:8000/'],
  ['https://imageproxy.zhongzhuan.chat/api/upload', 'http://127.0.0.1:8000/media/upload'],
  ['"fanziai"', '"custom-openai"'],
  ['fanzi-canvas:settings', 'infinite-canvas:settings'],
  ['fanzi-canvas:browser-projects', 'infinite-canvas:browser-projects'],
  ['fanzi-canvas:browser-recent-projects', 'infinite-canvas:browser-recent-projects'],
  ['梵子画布', '无限画布']
];

function replaceBaseUrlLoad(text, relative) {
  const compactOld = 'baseUrl:VD,apiKey:r.apiKey??""';
  const compactNew = 'baseUrl:r.baseUrl??VD,apiKey:r.apiKey??""';
  const prettyOld = 'baseUrl: VD,\n        apiKey: r.apiKey ?? ""';
  const prettyNew = 'baseUrl: r.baseUrl ?? VD,\n        apiKey: r.apiKey ?? ""';
  if (text.includes(compactOld)) return text.replace(compactOld, compactNew);
  if (text.includes(prettyOld)) return text.replace(prettyOld, prettyNew);
  if (text.includes(compactNew) || text.includes(prettyNew)) return text;
  throw new Error(`Provider baseUrl load pattern not found in ${relative}`);
}

function replaceSettingsBaseUrl(text, relative) {
  const compactOld = 'const i=VD,[o,a]=I.useState(t.apiKey)';
  const compactIntermediate = 'const i=t.baseUrl??VD,[o,a]=I.useState(t.apiKey)';
  const compactNew = 'const[i,setApiBaseUrl]=I.useState(t.baseUrl??VD),[o,a]=I.useState(t.apiKey)';
  const prettyOld = 'const i = VD,\n    [o, a] = I.useState(t.apiKey)';
  const prettyIntermediate = 'const i = t.baseUrl ?? VD,\n    [o, a] = I.useState(t.apiKey)';
  const prettyNew = 'const [i, setApiBaseUrl] = I.useState(t.baseUrl ?? VD),\n    [o, a] = I.useState(t.apiKey)';
  if (text.includes(compactOld)) return text.replace(compactOld, compactNew);
  if (text.includes(compactIntermediate)) return text.replace(compactIntermediate, compactNew);
  if (text.includes(prettyOld)) return text.replace(prettyOld, prettyNew);
  if (text.includes(prettyIntermediate)) return text.replace(prettyIntermediate, prettyNew);
  if (text.includes(compactNew) || text.includes(prettyNew)) return text;
  throw new Error(`Settings baseUrl pattern not found in ${relative}`);
}

function addSettingsBaseUrlField(text, relative) {
  if (text.includes('label:"API 地址"') || text.includes('label: "API 地址"')) return text;
  const compactNeedle = 's.jsx(Sy,{label:"API Key",main:s.jsx("input",{';
  const compactField = 's.jsx(Sy,{label:"API 地址",main:s.jsx("input",{className:"nodrag",value:i,onChange:me=>setApiBaseUrl(me.target.value),placeholder:"https://your-host/v1",style:{...gp,flex:1,minWidth:260}})}),';
  if (text.includes(compactNeedle)) return text.replace(compactNeedle, compactField + compactNeedle);
  const prettyNeedle = 's.jsx(Sy, {\n                    label: "API Key",\n                    main: s.jsx("input", {';
  const prettyField = `s.jsx(Sy, {
                    label: "API 地址",
                    main: s.jsx("input", {
                      className: "nodrag",
                      value: i,
                      onChange: (me) => setApiBaseUrl(me.target.value),
                      placeholder: "https://your-host/v1",
                      style: { ...gp, flex: 1, minWidth: 260 },
                    }),
                  }),
                  `;
  if (text.includes(prettyNeedle)) return text.replace(prettyNeedle, prettyField + prettyNeedle);
  throw new Error(`API baseUrl field insertion point not found in ${relative}`);
}

function addProviderPrivateHostSync(text, relative) {
  if (text.includes('await HWe([i.baseUrl, i.assetUploadUrl, i.imageTo3dUrl, i.inpaintUrl])') ||
      text.includes('await HWe([i.baseUrl,i.assetUploadUrl,i.imageTo3dUrl,i.inpaintUrl])')) return text;
  const compactNeedle = 'dn.getState().setProviders([i]),dn.getState().setDefaultProvider(wp)';
  const compactReplacement = 'dn.getState().setProviders([i]),dn.getState().setDefaultProvider(wp),await HWe([i.baseUrl,i.assetUploadUrl,i.imageTo3dUrl,i.inpaintUrl])';
  if (text.includes(compactNeedle)) return text.replace(compactNeedle, compactReplacement);
  const prettyNeedle = '(dn.getState().setProviders([i]), dn.getState().setDefaultProvider(wp));';
  const prettyReplacement = `(dn.getState().setProviders([i]),
      dn.getState().setDefaultProvider(wp),
      await HWe([i.baseUrl, i.assetUploadUrl, i.imageTo3dUrl, i.inpaintUrl]));`;
  if (text.includes(prettyNeedle)) return text.replace(prettyNeedle, prettyReplacement);
  throw new Error(`Provider private-host sync insertion point not found in ${relative}`);
}

function addProviderSavePrivateHostSync(text, relative) {
  if (text.includes('await HWe([me.baseUrl,me.assetUploadUrl,me.imageTo3dUrl,me.inpaintUrl])') ||
      text.includes('await HWe([me.baseUrl, me.assetUploadUrl, me.imageTo3dUrl, me.inpaintUrl])')) return text;
  const compactNeedle = 'n(me),await bE({providers:pe})';
  const compactReplacement = 'n(me),await bE({providers:pe}),await HWe([me.baseUrl,me.assetUploadUrl,me.imageTo3dUrl,me.inpaintUrl])';
  if (text.includes(compactNeedle)) return text.replace(compactNeedle, compactReplacement);
  const prettyNeedle = '(n(me), await bE({ providers: pe }));';
  const prettyReplacement = `(n(me),
      await bE({ providers: pe }),
      await HWe([me.baseUrl, me.assetUploadUrl, me.imageTo3dUrl, me.inpaintUrl]));`;
  if (text.includes(prettyNeedle)) return text.replace(prettyNeedle, prettyReplacement);
  throw new Error(`Provider save private-host sync insertion point not found in ${relative}`);
}

function disableLocalActivationGate(text, relative) {
  const compactOld = 'if(!Ge)return s.jsx(rat,{onActivated:';
  const compactNew = 'if(!1&&!Ge)return s.jsx(rat,{onActivated:';
  const prettyOld = 'if (!Ge)\n    return s.jsx(rat, {';
  const prettyNew = 'if (!1 && !Ge)\n    return s.jsx(rat, {';
  if (text.includes(compactOld)) return text.replace(compactOld, compactNew);
  if (text.includes(prettyOld)) return text.replace(prettyOld, prettyNew);
  if (text.includes(compactNew) || text.includes(prettyNew)) return text;
  throw new Error(`Activation gate pattern not found in ${relative}`);
}

function removeMembershipSettings(text) {
  text = text
    .replace('{key:"membership",label:"会员激活"},', '')
    .replace('    { key: "membership", label: "会员激活" },\n', '')
    .replace('e==="membership"||e==="relay"||e==="models"||e==="advanced"', 'e==="relay"||e==="models"||e==="advanced"')
    .replace('c==="membership"||c==="relay"||c==="models"||c==="advanced"', 'c==="relay"||c==="models"||c==="advanced"')
    .replace('        e === "membership" ||\n        e === "relay" ||', '        e === "relay" ||')
    .replace('          c === "membership" ||\n          c === "relay" ||', '          c === "relay" ||');
  const compactCommand = '{id:"fanzi:settings:tab:membership",title:\'设置:切到"会员激活"分区\',group:"设置",keywords:["membership","会员","激活","卡密"],run:()=>l("membership")},';
  return text.replace(compactCommand, '');
}

function removeLegacyCommerceEntryPoints(text) {
  text = text
    .replace('{key:"recharge",icon:"🏅",label:"充值",onClick:S},', '')
    .replace('!he&&s.jsx("button",{onClick:S,className:"fzd-link",style:gb,children:"💳 充值"}),', '')
    .replace('{id:"fanzi:home:recharge",title:"首页:充值",icon:"💳",group:"首页",keywords:["recharge","充值","余额","balance"],run:()=>{var Ee,Ze;return(Ze=(Ee=qe.current).onRecharge)==null?void 0:Ze.call(Ee)}},', '');
  text = text.replace(/\s*\{ key: "recharge", icon: "🏅", label: "充值", onClick: S \},\r?\n/, '\n');
  return text;
}

for (const file of files) {
  const relative = path.relative(root, file);
  let text = fs.readFileSync(file, 'utf8');
  text = replaceBaseUrlLoad(text, relative);
  text = replaceSettingsBaseUrl(text, relative);
  text = addSettingsBaseUrlField(text, relative);
  text = addProviderPrivateHostSync(text, relative);
  text = addProviderSavePrivateHostSync(text, relative);
  text = disableLocalActivationGate(text, relative);
  text = removeMembershipSettings(text);
  text = removeLegacyCommerceEntryPoints(text);
  for (const [from, to] of literalReplacements) {
    text = text.split(from).join(to);
  }
  text = text
    .split('充值 / 获取 API Key')
    .join('配置自有 API')
    .split('在浏览器打开 api.fanziai.com，注册并充值后，在站点复制你的 API Key。')
    .join('使用你自己的 OpenAI-Compatible 服务地址和 API Key。')
    .split('💳 前往官网充值')
    .join('查看 API 服务')
    .split('账号与钱包')
    .join('API 凭据')
    .split('在 api.fanziai.com 充值后复制粘贴')
    .join('粘贴你自己的 API Key')
    .split('激活梵子梦工厂')
    .join('激活无限画布')
    .split('没有卡密?前往官网购买')
    .join('没有卡密?联系授权方')
    .split('F5AT1314')
    .join('未配置')
    .split('19044069749')
    .join('未配置')
    .split('children:"梵"')
    .join('children:"∞"')
    .split('children: "梵"')
    .join('children: "∞"');
  text = text
    .split('梵子 AI · 设置')
    .join('无限画布 · API 设置')
    .split('本软件所有生成均通过梵子官方中转站，无需也不支持自行接入其它渠道。在官网充值后复制 API Key 粘贴到下方即可使用。')
    .join('支持接入你自己的 OpenAI-Compatible API。请填写 API 地址、API Key，并按能力配置文本、图片、视频或音频模型。')
    .split('中转站与 API Key')
    .join('自有 API');
  fs.writeFileSync(file, text, 'utf8');
  console.log(`Patched ${relative}`);
}

const desktopFiles = [
  path.join(root, 'dist-electron/main.js'),
  path.join(root, 'src-recovered/electron/main.js')
];
for (const file of desktopFiles) {
  let text = fs.readFileSync(file, 'utf8');
  text = text.split('梵子画布').join('无限画布');
  text = text.split('fanzi-canvas').join('infinite-canvas');
  if (!text.includes("prepareSettingsForRead, prepareSettingsForWrite")) {
    const compactImport = "import { atomicWriteWithFsync } from './atomic-write.js';";
    const prettyImport = 'import { atomicWriteWithFsync } from "./atomic-write.js";';
    if (text.includes(compactImport)) text = text.replace(compactImport, compactImport + "\nimport { prepareSettingsForRead, prepareSettingsForWrite } from './settings-store.js';");
    else if (text.includes(prettyImport)) text = text.replace(prettyImport, prettyImport + '\nimport { prepareSettingsForRead, prepareSettingsForWrite } from "./settings-store.js";');
  }
  if (!text.includes('safeCanvasPath, sanitizeProjectDirectoryName')) {
    const compactImport = "import { prepareSettingsForRead, prepareSettingsForWrite } from './settings-store.js';";
    const prettyImport = 'import { prepareSettingsForRead, prepareSettingsForWrite } from "./settings-store.js";';
    if (text.includes(compactImport)) text = text.replace(compactImport, compactImport + "\nimport { safeCanvasPath, sanitizeProjectDirectoryName } from './project-paths.js';");
    else if (text.includes(prettyImport)) text = text.replace(prettyImport, prettyImport + '\nimport { safeCanvasPath, sanitizeProjectDirectoryName } from "./project-paths.js";');
  }
  text = text
    .replace('const out = transformLicenseFields(data, decryptTokenIfPossible);', 'const out = prepareSettingsForRead(data, decryptTokenIfPossible);')
    .replace('const encrypted = transformLicenseFields(src, encryptTokenIfPossible);\n        await writeJsonAtomic(p, encrypted);', 'await writeJsonAtomic(p, prepareSettingsForWrite(src));')
    .replace('const encrypted = transformLicenseFields(src, encryptTokenIfPossible);\n    await writeJsonAtomic(p, encrypted);', 'await writeJsonAtomic(p, prepareSettingsForWrite(src));');
  text = text
    .replace("return path.join(rootPath, 'canvases', `${canvasId}.json`);", 'return safeCanvasPath(rootPath, canvasId);')
    .replace('return path.join(rootPath, "canvases", `${canvasId}.json`);', 'return safeCanvasPath(rootPath, canvasId);');
  fs.writeFileSync(file, text, 'utf8');
  console.log(`Patched ${path.relative(root, file)}`);
}

const htmlFiles = [
  path.join(root, 'dist/index.html'),
  path.join(root, 'src-recovered/renderer/index.html')
];
for (const file of htmlFiles) {
  let text = fs.readFileSync(file, 'utf8');
  text = text.split('梵子画布').join('无限画布');
  fs.writeFileSync(file, text, 'utf8');
  console.log(`Patched ${path.relative(root, file)}`);
}
