import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

async function collectCustomerText(directory, result = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectCustomerText(absolute, result);
    else if (/\.(?:cjs|js|json|md|mjs|html|txt)$/.test(entry.name)) result.push(absolute);
  }
  return result;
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

test("all shipped customer text is free of the inherited Chinese brand", async () => {
  const sourceRoot = fileURLToPath(new URL("src-0811/", root));
  const files = [];
  for (const directory of ["electron", "engine", "skills", "dist"]) {
    files.push(...await collectCustomerText(path.join(sourceRoot, directory)));
  }
  for (const file of files) {
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, /小梵梦工厂|小梵|梦工厂/, path.relative(fileURLToPath(root), file));
  }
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
