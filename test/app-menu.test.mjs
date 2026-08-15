import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildApplicationMenuTemplate, installApplicationMenu } = require("../src-0811/electron/app-menu.cjs");

function rolesOf(template) {
  return template.flatMap((item) => item.submenu || []).map((item) => item.role).filter(Boolean);
}

test("macOS menu restores native edit roles without reload or DevTools", () => {
  const template = buildApplicationMenuTemplate({ platform: "darwin", appName: "媒措Moving" });
  const roles = rolesOf(template);

  assert.ok(roles.includes("paste"));
  assert.ok(roles.includes("copy"));
  assert.ok(roles.includes("cut"));
  assert.ok(roles.includes("selectAll"));
  assert.equal(roles.includes("reload"), false);
  assert.equal(roles.includes("forceReload"), false);
  assert.equal(roles.includes("toggleDevTools"), false);
});

test("non-macOS keeps the application menu hidden", () => {
  const calls = [];
  const Menu = {
    buildFromTemplate() { throw new Error("must not build a menu"); },
    setApplicationMenu(value) { calls.push(value); },
  };

  assert.equal(installApplicationMenu({ Menu, platform: "win32" }), null);
  assert.deepEqual(calls, [null]);
});

test("macOS installs the exact safe template", () => {
  const calls = [];
  const Menu = {
    buildFromTemplate(template) {
      calls.push(["build", template]);
      return { template };
    },
    setApplicationMenu(menu) { calls.push(["set", menu]); },
  };

  const menu = installApplicationMenu({ Menu, platform: "darwin", appName: "媒措Moving" });
  assert.equal(calls[0][0], "build");
  assert.equal(calls[1][0], "set");
  assert.equal(calls[1][1], menu);
});
