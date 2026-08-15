import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("Electron shell and renderer expose the 媒措Moving brand", async () => {
  const [html, renderer, main, pkg] = await Promise.all([
    source("src-0811/dist/index.html"),
    source("src-0811/dist/assets/index-DIOpOktg.js"),
    source("src-0811/electron/main.cjs"),
    source("src-0811/package.json"),
  ]);

  assert.match(html, /<title>媒措Moving<\/title>/);
  assert.match(html, /moving-mark\.svg/);
  assert.doesNotMatch(`${html}\n${renderer}\n${main}`, /小梵梦工厂/);
  assert.match(renderer, /媒措Moving/);
  assert.match(pkg, /"name": "meicuo-moving"/);
  assert.match(pkg, /"productName": "媒措Moving"/);
});

test("first Moving launch migrates the inherited renderer preference to light", async () => {
  const [html, bootstrap, renderer, css] = await Promise.all([
    source("src-0811/dist/index.html"),
    source("src-0811/dist/brand-bootstrap.js"),
    source("src-0811/dist/assets/index-DIOpOktg.js"),
    source("src-0811/dist/assets/index-BTgfcmBQ.css"),
  ]);

  assert.match(html, /brand-bootstrap\.js/);
  assert.match(bootstrap, /moving\.brand\.v2/);
  assert.match(bootstrap, /localStorage\.setItem\("shotfun\.theme", "light"\)/);
  assert.match(bootstrap, /localStorage\.setItem\("shotfun\.settings\.themeMode", "light"\)/);
  assert.match(renderer, /function \$z\(\)\{let e="light"/);
  assert.match(css, /:root\[data-theme=light\][^{]*\{[^}]*--brand: #6d4aff;/);
  assert.match(css, /--brand-dark: #5738dc;/);
  assert.match(css, /--brand-soft: #eee9ff;/);
});

test("activation gate uses customer-facing Moving copy", async () => {
  const renderer = await source("src-0811/dist/assets/index-DIOpOktg.js");

  assert.match(renderer, /激活媒措Moving/);
  assert.match(renderer, /请输入激活码/);
  assert.match(renderer, /验证激活码/);
  assert.doesNotMatch(renderer, /旧激活码|请输入旧激活码|使用旧激活码/);
  assert.doesNotMatch(renderer, /购买软件|openLicensePurchase/);
  assert.doesNotMatch(renderer, /卡密|获取卡密/);
});
