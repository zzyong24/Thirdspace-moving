#!/usr/bin/env node
import process from 'node:process';

import {
  createCustomVisualStyle,
  getProjectConfigOptions,
  normalizeProjectConfig,
  writeVisualStyleGallery,
} from '../services/project-config-service.js';

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  if (options.normalize) {
    writeJson({
      ok: true,
      projectConfig: normalizeProjectConfig({
        aspectRatio: options.aspectRatio,
        scriptLanguage: options.scriptLanguage,
        visualStyle: options.visualStyle
          ? { name: options.visualStyle, description: options.visualStyleDescription, sourceType: 'USER' }
          : undefined,
      }),
    });
    return;
  }

  if (options.gallery) {
    const result = await writeVisualStyleGallery({
      region: options.region,
      baseUrl: options.baseUrl,
      token: options.token,
      appConfigDir: options.appConfigDir,
      outputDir: options.outputDir,
      forceReloadEnv: true,
    });
    writeJson(result);
    return;
  }

  if (options.createStyle) {
    const result = await createCustomVisualStyle({
      name: options.name,
      description: options.description,
      imageUrl: options.imageUrl,
      imageFile: options.imageFile,
      bgColor: options.bgColor,
      uploadPath: options.uploadPath,
      region: options.region,
      baseUrl: options.baseUrl,
      token: options.token,
      appConfigDir: options.appConfigDir,
      dryRun: options.dryRun,
      forceReloadEnv: true,
    });
    const gallery = options.noGallery || options.dryRun ? undefined : await writeVisualStyleGallery({
      region: options.region,
      baseUrl: options.baseUrl,
      token: options.token,
      appConfigDir: options.appConfigDir,
      outputDir: options.outputDir,
      forceReloadEnv: true,
    });
    writeJson({ ...result, ...(gallery ? { gallery } : {}) });
    return;
  }

  const result = await getProjectConfigOptions({
    region: options.region,
    baseUrl: options.baseUrl,
    token: options.token,
    appConfigDir: options.appConfigDir,
    forceReloadEnv: true,
  });
  writeJson(result);
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--normalize') options.normalize = true;
    else if (arg === '--region') options.region = takeOption(args, ++index, arg);
    else if (arg === '--base-url') options.baseUrl = takeOption(args, ++index, arg);
    else if (arg === '--token') options.token = takeOption(args, ++index, arg);
    else if (arg === '--app-config-dir') options.appConfigDir = takeOption(args, ++index, arg);
    else if (arg === '--gallery') options.gallery = true;
    else if (arg === '--output-dir') options.outputDir = takeOption(args, ++index, arg);
    else if (arg === '--create-style') options.createStyle = true;
    else if (arg === '--name') options.name = takeOption(args, ++index, arg);
    else if (arg === '--description') options.description = takeOption(args, ++index, arg);
    else if (arg === '--image-url') options.imageUrl = takeOption(args, ++index, arg);
    else if (arg === '--image-file') options.imageFile = takeOption(args, ++index, arg);
    else if (arg === '--bg-color') options.bgColor = takeOption(args, ++index, arg);
    else if (arg === '--upload-path') options.uploadPath = takeOption(args, ++index, arg);
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--no-gallery') options.noGallery = true;
    else if (arg === '--aspect-ratio') options.aspectRatio = takeOption(args, ++index, arg);
    else if (arg === '--script-language') options.scriptLanguage = takeOption(args, ++index, arg);
    else if (arg === '--visual-style') options.visualStyle = takeOption(args, ++index, arg);
    else if (arg === '--visual-style-description') options.visualStyleDescription = takeOption(args, ++index, arg);
    else throw new Error(`未知参数：${arg}`);
  }
  return options;
}

function takeOption(args, index, label) {
  const value = args[index];
  if (!value || value.startsWith('--')) {
    throw new Error(`${label} 需要一个值`);
  }
  return value;
}

function printHelp() {
  console.log(`Usage:
  node scripts/cli/project-config.js
  node scripts/cli/project-config.js --region CN
  node scripts/cli/project-config.js --gallery --region CN
  node scripts/cli/project-config.js --create-style --name "Simpsons style" --description "..." --image-url https://.../preview.png --bg-color "#F3E5F5"
  node scripts/cli/project-config.js --normalize --aspect-ratio 9:16 --script-language 中文 --visual-style 现实写实（真人）

Options:
  --region <CN|EN>                 读取视觉风格时传给后端的区域；未传时使用 Tauri 登录用户区域，最后回退 CN
  --base-url <url>                 会员配置 API 地址，默认 https://api.shotfun.cn
  --token <token>                  会员登录 token；默认读取环境变量或 Tauri 本地登录态
  --app-config-dir <path>          Tauri ShotFun 配置目录，用于读取本地登录态和自定义风格
  --gallery                        按当前 region 生成视觉风格 HTML gallery（visual-style-gallery.html）
  --output-dir <path>              gallery 输出目录，默认 shotfun-output/drama-gen/visual-style-gallery
  --create-style                   创建/保存会员个人视觉风格，并默认刷新 gallery
  --name <text>                    个人风格名称
  --description <text>             个人风格描述，应包含画风、材质、光影、色彩和禁忌约束
  --image-url <url>                个人风格预览图 URL，与 --image-file 二选一
  --image-file <path>              本地预览图文件；会先用 ShotFun OpenAPI 上传后再保存风格
  --bg-color <#RRGGBB>             风格卡片背景色，默认 #F3E5F5
  --upload-path <path>             上传本地预览图时使用的 OpenAPI path，默认 style-preview
  --dry-run                        只展示将提交的创建风格请求，不调用后端
  --no-gallery                     创建风格后不刷新本地 gallery
  --normalize                      将输入规格归一化为 projectConfig
  --aspect-ratio <16:9|4:3|9:16|3:4>
  --script-language <中文|英文>
  --visual-style <name>
  --visual-style-description <text>
`);
}

function writeJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exit(1);
});
