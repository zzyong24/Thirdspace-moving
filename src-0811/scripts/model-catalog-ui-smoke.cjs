const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

app.on("window-all-closed", () => {});
app.setPath("userData", path.join(app.getPath("temp"), `moving-model-catalog-smoke-${process.pid}`));

app.whenReady().then(async () => {
  const outputDir = path.join(app.getPath("temp"), `moving-model-catalog-ui-${process.pid}`);
  fs.mkdirSync(outputDir, { recursive: true });
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, "model-catalog-ui-smoke-preload.cjs"),
    },
  });
  const rendererLogs = [];
  win.webContents.on("console-message", (_event, level, message) => rendererLogs.push({ level, message }));
  win.webContents.on("render-process-gone", (_event, details) => rendererLogs.push({ gone: details }));
  await win.loadFile(path.resolve(__dirname, "../dist/index.html"));
  await new Promise((resolve) => setTimeout(resolve, 500));
  const opened = await win.webContents.executeJavaScript(`(() => {
    const settings = [...document.querySelectorAll('button')].find((button) => /设置/.test(button.title || button.getAttribute('aria-label') || button.innerText));
    if (!settings) return { ok: false, text: document.body.innerText, html: document.body.innerHTML.slice(0, 1200), buttons: [...document.querySelectorAll('button')].map((button) => ({ text: button.innerText, title: button.title })).slice(-30) };
    settings.click();
    return { ok: true };
  })()`, true);
  if (!opened.ok) throw new Error(`settings button missing: ${JSON.stringify({ opened, rendererLogs })}`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const modelTabOpened = await win.webContents.executeJavaScript(`(() => {
    const tab = [...document.querySelectorAll('button')].find((button) => button.innerText.trim() === '模型配置');
    if (!tab) return false;
    tab.click();
    return true;
  })()`, true);
  if (!modelTabOpened) throw new Error("model settings tab missing");
  await new Promise((resolve) => setTimeout(resolve, 400));
  const text = await win.webContents.executeJavaScript("document.body.innerText", true);
  for (const expected of ["渠道可用文字模型", "GPT 5.6 Terra", "MiniMax M3 · 默认模型", "GPT Image 2", "Seedance 2.0 Fast"]) {
    if (!text.includes(expected)) throw new Error(`model catalog copy missing: ${expected}`);
  }
  if (text.includes("provider-secret-model")) throw new Error("unsigned provider model leaked into settings");
  const screenshots = [];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 700 }]) {
    win.setSize(viewport.width, viewport.height);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const overflow = await win.webContents.executeJavaScript(`(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return {
        body: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        dialog: dialog ? dialog.scrollWidth > dialog.clientWidth : true,
      };
    })()`, true);
    if (overflow.body || overflow.dialog) throw new Error(`horizontal overflow at ${viewport.width}x${viewport.height}: ${JSON.stringify(overflow)}`);
    const screenshot = path.join(outputDir, `model-catalog-${viewport.width}x${viewport.height}.png`);
    fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
    screenshots.push({ viewport, screenshot });
  }
  process.stdout.write(`${JSON.stringify({ marker: "MOVING_MODEL_CATALOG_UI", ok: true, screenshots, text })}\n`);
  win.destroy();
  app.exit(0);
}).catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  app.exit(1);
});
