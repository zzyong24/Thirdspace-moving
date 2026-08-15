const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const outputFlag = process.argv.indexOf("--output-dir");
const outputDir = outputFlag >= 0 && process.argv[outputFlag + 1]
  ? path.resolve(process.argv[outputFlag + 1])
  : path.join(app.getPath("temp"), `moving-x17-ui-${process.pid}`);
const renderer = path.resolve(__dirname, "../dist/index.html");
const viewports = [{ width: 1440, height: 900 }, { width: 1024, height: 700 }];
const forbidden = [
  "Activity 授权",
  "Growth 额度中心",
  "OmniHi 密钥",
  "API Key",
  "签名下发",
  "受管模型",
  "期限以 Activity 为准",
];

app.on("window-all-closed", () => {});
app.setPath(
  "userData",
  path.join(app.getPath("temp"), `moving-x17-ui-profile-${process.pid}`),
);

app.whenReady().then(async () => {
  fs.mkdirSync(outputDir, { recursive: true });
  const captures = [];
  for (const viewport of viewports) {
    const win = new BrowserWindow({
      show: false,
      width: viewport.width,
      height: viewport.height,
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    await win.loadFile(renderer, { query: { license: "gate" } });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const text = await win.webContents.executeJavaScript("document.body.innerText", true);
    if (!text.includes("激活码") || !text.includes("请输入已有的媒措Moving激活码")) {
      throw new Error(`activation customer copy missing at ${viewport.width}x${viewport.height}: ${JSON.stringify(text.slice(0, 500))}`);
    }
    for (const term of forbidden) {
      if (text.includes(term)) throw new Error(`internal customer term remains: ${term}`);
    }
    const image = await win.webContents.capturePage();
    const screenshot = path.join(outputDir, `activation-${viewport.width}x${viewport.height}.png`);
    fs.writeFileSync(screenshot, image.toPNG());
    captures.push({ viewport, screenshot, text });
    win.destroy();
  }
  process.stdout.write(`${JSON.stringify({ marker: "MOVING_X17_UI_SMOKE", ok: true, captures })}\n`);
  app.exit(0);
}).catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  app.exit(1);
});
