import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const renderer = fs.readFileSync(path.join(root, "src-0811/dist/assets/index-DIOpOktg.js"), "utf8");
const main = fs.readFileSync(path.join(root, "src-0811/electron/main.cjs"), "utf8");
const preload = fs.readFileSync(path.join(root, "src-0811/electron/preload.cjs"), "utf8");

test("Moving renderer uses customer language and removes legacy login and fixed recharge UI", () => {
  for (const expected of [
    "媒措Moving",
    "额度中心",
    "由软件自动配置，无需手动设置",
    "渠道可用文字模型",
    "默认模型",
    "客户端不估算充值比例",
    "渠道中心",
  ]) assert.match(renderer, new RegExp(expected));

  for (const forbidden of [
    "小梵梦工厂",
    "请输入用户名",
    "请输入密码",
    "¥1 ≈",
    "选择套餐",
    "自定义金额",
    "Activity 授权",
    "Growth 额度中心",
    "OmniHi 密钥",
    "API Key",
    "签名下发",
    "受管模型",
    "期限以 Activity 为准",
  ]) assert.equal(renderer.includes(forbidden), false, forbidden);
});

test("Moving main process does not import OS safeStorage or expose internal credential language", () => {
  assert.doesNotMatch(main, /\bsafeStorage\b/);
  assert.doesNotMatch(main, /无需输入 API Key|受管模型配置尚未就绪/);
  assert.match(main, /const \{ genToken: _memoryOnlyToken, \.\.\.persistable \} = authState/);
  assert.match(main, /allowDevelopmentFallback: !app\.isPackaged/);
  assert.match(main, /PACKAGE_SMOKE_MODE\s*\? path\.join\(app\.getPath\("temp"\), `meicuo-moving-package-smoke-\$\{process\.pid\}`\)/);
});

test("Moving activation gate has no purchase-site jump", () => {
  assert.doesNotMatch(renderer, /购买软件|openLicensePurchase/);
  assert.doesNotMatch(preload, /openLicensePurchase|license:purchase/);
  assert.doesNotMatch(main, /ipcMain\.handle\("license:purchase"|\/app\/store\/\$\{encodeURIComponent\(PRODUCT_IDENTITY\.storeSlug\)\}/);
});

test("Moving main process opens one-time Growth credit portal and managed account projection", () => {
  assert.match(main, /createAiCreditLink/);
  assert.match(main, /moving-credit-link:/);
  assert.match(main, /\["\/credits\/connect", "\/credits\/launch"\]/);
  assert.match(main, /displayName: "媒措Moving 用户"/);
  assert.match(main, /models: Array\.isArray\(entitlement\?\.bundle\?\.models\)/);
  assert.match(main, /channelCenterVisible: response\?\.partnerAccess\?\.channelCenterVisible === true/);
  assert.match(main, /entitlementService\.bootstrap\(\{ force: true \}\)/);
  assert.match(main, /ipcMain\.handle\("auth:channelCenter"/);
  assert.match(main, /new URL\("\/app\/purchase", PRODUCT_IDENTITY\.growthOrigin\)/);
  assert.doesNotMatch(main, /ipcMain\.handle\("auth:rechargeUrl"[\s\S]{0,3000}\/api\/user\/pay/);
});

test("AI credit modal renders its message state instead of the React setter", () => {
  assert.match(renderer, /p&&s\.jsx\(rp,\{tone:p\.startsWith\("已在"\)/);
  assert.doesNotMatch(renderer, /h&&s\.jsx\(rp,\{tone:h\.startsWith\("已在"\)/);
  assert.match(renderer, /Number\.isSafeInteger\(o\?\.creditUnits\)/);
  assert.doesNotMatch(renderer, /Number\.isFinite\(Number\(o\?\.creditUnits\)\)/);
});
